'use client';

import { type Range, TimelineContext } from 'dnd-timeline';
import { useCallback, useMemo, useState } from 'react';
import { TIMELINE_SIDEBAR_WIDTH_PX, TimelineBoard } from './timeline-board';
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

function clampRangeToTotal(range: Range, totalMs: number): Range {
  const safeTotal = Math.max(totalMs, 1);
  const span = Math.min(safeTotal, Math.max(1, range.end - range.start));
  const start = Math.max(0, Math.min(safeTotal - span, range.start));
  return { start, end: start + span };
}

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
  const [rawRange, setRawRange] = useState<Range>({ start: 0, end: totalMs });
  const range = useMemo(
    () => clampRangeToTotal(rawRange, totalMs),
    [rawRange, totalMs],
  );

  const handleRangeChanged = useCallback(
    (updateFn: (prev: Range) => Range) => {
      setRawRange((prev) =>
        clampRangeToTotal(updateFn(clampRangeToTotal(prev, totalMs)), totalMs),
      );
    },
    [totalMs],
  );

  const zoomBy = (factor: number) => {
    setRawRange((prev) => {
      const current = clampRangeToTotal(prev, totalMs);
      const minSpan = Math.min(totalMs, MIN_VISIBLE_DURATION_MS);
      const nextSpan = Math.min(
        totalMs,
        Math.max(minSpan, (current.end - current.start) * factor),
      );
      const center = (current.start + current.end) / 2;
      return clampRangeToTotal(
        { start: center - nextSpan / 2, end: center + nextSpan / 2 },
        totalMs,
      );
    });
  };

  const { slideMarkers, snapTargetsSec } = useMemo(() => {
    const markers: { id: string; startMs: number; label: string }[] = [];
    const boundaries = new Set<number>([0]);
    let elapsedSec = 0;
    slides.forEach((slide, idx) => {
      markers.push({
        id: slide.id,
        startMs: elapsedSec * 1000,
        label: `Scene ${idx + 1}`,
      });
      elapsedSec += slide.durationSec;
      boundaries.add(Math.round(elapsedSec * 1000) / 1000);
    });
    boundaries.add(Math.round(currentTimeSec * 1000) / 1000);
    return { slideMarkers: markers, snapTargetsSec: Array.from(boundaries) };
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
            onClick={() => zoomBy(0.5)}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
          >
            拡大
          </button>
          <button
            type="button"
            onClick={() => zoomBy(2)}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
          >
            縮小
          </button>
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

      <div className="overflow-hidden rounded-md border border-slate-800 bg-slate-950/70">
        <TimelineContext
          range={range}
          onRangeChanged={handleRangeChanged}
          onResizeEnd={() => {}}
          sidebarWidth={TIMELINE_SIDEBAR_WIDTH_PX}
        >
          <TimelineBoard
            slides={slides}
            effects={effects}
            selectedEffectId={selectedEffectId}
            currentTimeSec={currentTimeSec}
            totalDurationSec={safeTotalSec}
            snapTargetsSec={snapTargetsSec}
            slideMarkers={slideMarkers}
            onSeek={onSeek}
            onSelectEffect={onSelectEffect}
            onUpdateEffectSpan={onUpdateEffectSpan}
            onDeleteEffect={onDeleteEffect}
          />
        </TimelineContext>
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
