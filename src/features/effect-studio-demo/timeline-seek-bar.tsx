'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clampRangeToTotal,
  panRangeByDelta,
  type TimelineRangeMs,
  zoomRangeAtPointer,
} from './effectUtils';
import { type SlideBand, TimelineBoard } from './timeline-board';
import type { DemoEffectItem, DemoSlide } from './types';

export interface TimelineSeekBarProps {
  slides: DemoSlide[];
  effects: DemoEffectItem[];
  selectedEffectId: string | null;
  currentSlideIndex: number;
  currentTimeSec: number;
  totalDurationSec: number;
  isPlaying: boolean;
  isLoopCurrentSlide: boolean;
  onSeek: (timeSec: number) => void;
  onSelectEffect: (effectId: string) => void;
  onUpdateEffectSpan: (
    effectId: string,
    startSec: number,
    endSec: number,
  ) => void;
  onDeleteEffect: (effectId: string) => void;
  onTogglePlay: () => void;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onToggleLoopCurrentSlide: () => void;
}

const MIN_VISIBLE_DURATION_MS = 1000;

export function TimelineSeekBar({
  slides,
  effects,
  selectedEffectId,
  currentSlideIndex,
  currentTimeSec,
  totalDurationSec,
  isPlaying,
  isLoopCurrentSlide,
  onSeek,
  onSelectEffect,
  onUpdateEffectSpan,
  onDeleteEffect,
  onTogglePlay,
  onPrevSlide,
  onNextSlide,
  onToggleLoopCurrentSlide,
}: TimelineSeekBarProps) {
  const safeTotalSec = Math.max(totalDurationSec, 0.001);
  const totalMs = safeTotalSec * 1000;
  const [rawRange, setRawRange] = useState<TimelineRangeMs>({
    start: 0,
    end: totalMs,
  });
  const range = useMemo(
    () => clampRangeToTotal(rawRange, totalMs),
    [rawRange, totalMs],
  );
  const viewportRef = useRef<HTMLDivElement>(null);

  const handleRangeChanged = useCallback(
    (updateFn: (prev: TimelineRangeMs) => TimelineRangeMs) => {
      setRawRange((prev) =>
        clampRangeToTotal(updateFn(clampRangeToTotal(prev, totalMs)), totalMs),
      );
    },
    [totalMs],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const width = rect.width;

      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        const rawDelta =
          Math.abs(event.deltaX) > Math.abs(event.deltaY)
            ? event.deltaX
            : event.deltaY;
        setRawRange((prev) => {
          const current = clampRangeToTotal(prev, totalMs);
          const visibleSpan = Math.max(1, current.end - current.start);
          const deltaMs = (rawDelta / Math.max(1, width)) * visibleSpan;
          return panRangeByDelta(current, totalMs, deltaMs);
        });
        return;
      }

      const anchorRatio = width > 0 ? (event.clientX - rect.left) / width : 0.5;
      const zoomFactor = event.deltaY < 0 ? 0.8 : 1.25;
      setRawRange((prev) => {
        const current = clampRangeToTotal(prev, totalMs);
        return zoomRangeAtPointer(
          current,
          totalMs,
          MIN_VISIBLE_DURATION_MS,
          anchorRatio,
          zoomFactor,
        );
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [totalMs]);

  const { slideBands, snapTargetsSec } = useMemo(() => {
    const bands: SlideBand[] = [];
    const boundaries = new Set<number>([0]);
    let elapsedSec = 0;
    slides.forEach((slide, idx) => {
      const startMs = elapsedSec * 1000;
      elapsedSec += slide.durationSec;
      const endMs = elapsedSec * 1000;
      bands.push({
        id: slide.id,
        label: `Scene ${idx + 1}`,
        startMs,
        endMs,
        index: idx,
      });
      boundaries.add(Math.round(elapsedSec * 1000) / 1000);
    });
    boundaries.add(Math.round(currentTimeSec * 1000) / 1000);
    return { slideBands: bands, snapTargetsSec: Array.from(boundaries) };
  }, [slides, currentTimeSec]);

  return (
    <section
      aria-label="タイムライン＆シークバー"
      className="flex w-full shrink-0 flex-col gap-2.5 border-t border-slate-800 bg-slate-900 px-4 py-3 text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            タイムライン
          </span>
          <button
            type="button"
            onClick={() => setRawRange({ start: 0, end: totalMs })}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
          >
            全体
          </button>
          <span
            data-testid="timeline-visible-range"
            className="font-mono text-[11px] text-slate-400"
          >
            {(range.start / 1000).toFixed(1)}s..{(range.end / 1000).toFixed(1)}s
          </span>
        </div>
        <div className="flex flex-1 items-center gap-2">
          <input
            type="range"
            aria-label="シークバー"
            min={0}
            max={safeTotalSec}
            step={0.05}
            value={Math.min(currentTimeSec, safeTotalSec)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-full cursor-pointer accent-sky-400"
          />
        </div>
      </div>

      <div
        ref={viewportRef}
        data-testid="timeline-viewport"
        className="overflow-hidden rounded-md border border-slate-800 bg-slate-950/70"
      >
        <TimelineBoard
          slides={slides}
          effects={effects}
          selectedEffectId={selectedEffectId}
          currentTimeSec={currentTimeSec}
          totalDurationSec={safeTotalSec}
          range={range}
          snapTargetsSec={snapTargetsSec}
          slideBands={slideBands}
          onRangeChanged={handleRangeChanged}
          onSeek={onSeek}
          onSelectEffect={onSelectEffect}
          onUpdateEffectSpan={onUpdateEffectSpan}
          onDeleteEffect={onDeleteEffect}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrevSlide}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            前シーン (d)
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="rounded bg-sky-500 px-4 py-1.5 font-semibold text-slate-950 hover:bg-sky-400"
          >
            {isPlaying ? '停止 (Space)' : '再生 (Space)'}
          </button>
          <button
            type="button"
            onClick={onNextSlide}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            次シーン (f)
          </button>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={isLoopCurrentSlide}
              onChange={onToggleLoopCurrentSlide}
              className="h-3.5 w-3.5 accent-sky-400"
            />
            <span>現スライドループ再生</span>
          </label>
          <span className="font-mono text-slate-300">
            Scene {currentSlideIndex + 1}/{slides.length} ·{' '}
            {currentTimeSec.toFixed(1)}s / {totalDurationSec.toFixed(1)}s
          </span>
        </div>
      </div>
    </section>
  );
}
