'use client';

import {
  type DragEndEvent,
  type ResizeEndEvent,
  TimelineContext,
  useTimelineContext,
} from 'dnd-timeline';
import { useCallback, useMemo } from 'react';
import {
  clampEffectSpanToRange,
  snapTimeSec,
  type TimelineRangeMs,
} from './effectUtils';
import { EffectTrackRow } from './timeline-track-row';
import type { DemoEffectItem, DemoSlide } from './types';

const SNAP_THRESHOLD_SEC = 0.15;
const SNAP_STEP_SEC = 0.1;
const MIN_EFFECT_DURATION_SEC = 0.2;
const NOOP_PAN_STRATEGY = () => {};

export interface SlideBand {
  id: string;
  label: string;
  startMs: number;
  endMs: number;
  index: number;
}

export interface TimelineBoardProps {
  slides: DemoSlide[];
  effects: DemoEffectItem[];
  selectedEffectId: string | null;
  currentTimeSec: number;
  totalDurationSec: number;
  range: TimelineRangeMs;
  snapTargetsSec: number[];
  slideBands: SlideBand[];
  onRangeChanged: (
    updateFn: (prev: TimelineRangeMs) => TimelineRangeMs,
  ) => void;
  onSeek: (timeSec: number) => void;
  onSelectEffect: (effectId: string) => void;
  onUpdateEffectSpan: (
    effectId: string,
    startSec: number,
    endSec: number,
  ) => void;
  onDeleteEffect: (effectId: string) => void;
}

function TimelineBoardInner({
  effects,
  selectedEffectId,
  currentTimeSec,
  totalDurationSec,
  slideBands,
  onSeek,
  onSelectEffect,
  onDeleteEffect,
}: {
  effects: DemoEffectItem[];
  selectedEffectId: string | null;
  currentTimeSec: number;
  totalDurationSec: number;
  slideBands: SlideBand[];
  onSeek: (timeSec: number) => void;
  onSelectEffect: (effectId: string) => void;
  onDeleteEffect: (effectId: string) => void;
}) {
  const {
    setTimelineRef,
    style: timelineStyle,
    range,
    getValueFromScreenX,
  } = useTimelineContext();

  const visibleSpan = Math.max(1, range.end - range.start);
  const currentTimeMs = currentTimeSec * 1000;
  const slideMarkersMs = useMemo(
    () => slideBands.map((b) => b.startMs),
    [slideBands],
  );

  return (
    <div ref={setTimelineRef} style={timelineStyle} className="relative w-full">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {slideBands.map((band) => {
          const bandStart = Math.max(range.start, band.startMs);
          const bandEnd = Math.min(range.end, band.endMs);
          if (bandEnd <= bandStart) return null;
          const leftPct = ((bandStart - range.start) / visibleSpan) * 100;
          const widthPct = ((bandEnd - bandStart) / visibleSpan) * 100;
          return (
            <div
              key={band.id}
              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
              className={`absolute inset-y-0 ${
                band.index % 2 === 0 ? 'bg-slate-900/40' : 'bg-slate-800/30'
              }`}
            />
          );
        })}
      </div>

      <div
        role="presentation"
        onClick={(e) => {
          const sec = getValueFromScreenX(e.clientX) / 1000;
          onSeek(
            Math.round(Math.max(0, Math.min(totalDurationSec, sec)) * 100) /
              100,
          );
        }}
        className="relative h-6 w-full cursor-pointer overflow-hidden border-b border-slate-800 bg-slate-950/60"
      >
        {slideBands.map((band) => {
          const leftPct = ((band.startMs - range.start) / visibleSpan) * 100;
          if (leftPct < 0 || leftPct > 100) return null;
          return (
            <div
              key={band.id}
              style={{ left: `${leftPct}%` }}
              className="pointer-events-none absolute top-0 flex h-full items-center gap-1"
            >
              <span className="h-full w-px bg-amber-400/80" />
              <span className="text-[10px] font-medium whitespace-nowrap text-slate-300">
                {band.label}
              </span>
            </div>
          );
        })}
        {currentTimeMs >= range.start && currentTimeMs <= range.end && (
          <div
            style={{
              left: `${((currentTimeMs - range.start) / visibleSpan) * 100}%`,
            }}
            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-rose-500"
          />
        )}
      </div>

      <div className="relative max-h-40 overflow-y-auto">
        {effects.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-400">
            中央プレビューでオブジェクトを選択し、右パネルからエフェクトを追加してください
          </div>
        ) : (
          effects.map((effect) => (
            <EffectTrackRow
              key={effect.id}
              effect={effect}
              isSelected={effect.id === selectedEffectId}
              slideMarkersMs={slideMarkersMs}
              currentTimeMs={currentTimeMs}
              onSelect={onSelectEffect}
              onDelete={onDeleteEffect}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function TimelineBoard({
  slides: _slides,
  effects,
  selectedEffectId,
  currentTimeSec,
  totalDurationSec,
  range,
  snapTargetsSec,
  slideBands,
  onRangeChanged,
  onSeek,
  onSelectEffect,
  onUpdateEffectSpan,
  onDeleteEffect,
}: TimelineBoardProps) {
  const effectsById = useMemo(
    () => new Map(effects.map((e) => [e.id, e])),
    [effects],
  );

  const commitSpan = useCallback(
    (
      effectId: string,
      rawStartSec: number,
      rawEndSec: number,
      mode: 'move' | 'resize-start' | 'resize-end',
    ) => {
      const effect = effectsById.get(effectId);
      if (!effect) return;
      const durationSec = Math.max(
        MIN_EFFECT_DURATION_SEC,
        rawEndSec - rawStartSec,
      );
      const snap = (t: number) =>
        snapTimeSec(t, snapTargetsSec, SNAP_THRESHOLD_SEC, SNAP_STEP_SEC);
      const span =
        mode === 'move'
          ? {
              startSec: snap(rawStartSec),
              endSec: snap(rawStartSec) + durationSec,
            }
          : mode === 'resize-start'
            ? { startSec: snap(rawStartSec), endSec: rawEndSec }
            : { startSec: rawStartSec, endSec: snap(rawEndSec) };
      const clamped = clampEffectSpanToRange(
        span,
        totalDurationSec,
        MIN_EFFECT_DURATION_SEC,
        mode,
      );
      onUpdateEffectSpan(effect.id, clamped.startSec, clamped.endSec);
    },
    [effectsById, onUpdateEffectSpan, snapTargetsSec, totalDurationSec],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const updated =
        event.active.data.current?.getSpanFromDragEvent?.(event) ?? null;
      if (updated) {
        commitSpan(
          String(event.active.id),
          updated.start / 1000,
          updated.end / 1000,
          'move',
        );
      }
    },
    [commitSpan],
  );

  const handleResizeEnd = useCallback(
    (event: ResizeEndEvent) => {
      const updated =
        event.active.data.current?.getSpanFromResizeEvent?.(event) ?? null;
      if (updated) {
        commitSpan(
          String(event.active.id),
          updated.start / 1000,
          updated.end / 1000,
          event.direction === 'start' ? 'resize-start' : 'resize-end',
        );
      }
    },
    [commitSpan],
  );

  return (
    <TimelineContext
      range={range}
      onRangeChanged={onRangeChanged}
      onDragEnd={handleDragEnd}
      onResizeEnd={handleResizeEnd}
      sidebarWidth={0}
      resizeHandleWidth={12}
      usePanStrategy={NOOP_PAN_STRATEGY}
    >
      <TimelineBoardInner
        effects={effects}
        selectedEffectId={selectedEffectId}
        currentTimeSec={currentTimeSec}
        totalDurationSec={totalDurationSec}
        slideBands={slideBands}
        onSeek={onSeek}
        onSelectEffect={onSelectEffect}
        onDeleteEffect={onDeleteEffect}
      />
    </TimelineContext>
  );
}
