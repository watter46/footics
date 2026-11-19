'use client';

import {
  type ResizeEndEvent,
  useTimelineContext,
  useTimelineMonitor,
} from 'dnd-timeline';
import { useCallback, useMemo } from 'react';
import {
  clampEffectSpanToSlide,
  getSlideTimeRange,
  snapTimeSec,
} from './effectUtils';
import { EffectTrackRow } from './timeline-track-row';
import type { DemoEffectItem, DemoSlide } from './types';

export const TIMELINE_SIDEBAR_WIDTH_PX = 192;
const SNAP_THRESHOLD_SEC = 0.15;
const SNAP_STEP_SEC = 0.1;
const MIN_EFFECT_DURATION_SEC = 0.2;

export interface TimelineBoardProps {
  slides: DemoSlide[];
  effects: DemoEffectItem[];
  selectedEffectId: string | null;
  currentTimeSec: number;
  totalDurationSec: number;
  snapTargetsSec: number[];
  slideMarkers: { id: string; startMs: number; label: string }[];
  onSeek: (timeSec: number) => void;
  onSelectEffect: (effectId: string) => void;
  onUpdateEffectSpan: (
    effectId: string,
    startSec: number,
    endSec: number,
  ) => void;
  onDeleteEffect: (effectId: string) => void;
}

export function TimelineBoard({
  slides,
  effects,
  selectedEffectId,
  currentTimeSec,
  totalDurationSec,
  snapTargetsSec,
  slideMarkers,
  onSeek,
  onSelectEffect,
  onUpdateEffectSpan,
  onDeleteEffect,
}: TimelineBoardProps) {
  const {
    setTimelineRef,
    style: timelineStyle,
    range,
    getSpanFromDragEvent,
    getSpanFromResizeEvent,
    getValueFromScreenX,
  } = useTimelineContext();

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
      const slideRange = getSlideTimeRange(slides, effect.slideId);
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
      const clamped = clampEffectSpanToSlide(
        span,
        slideRange,
        MIN_EFFECT_DURATION_SEC,
        mode,
      );
      onUpdateEffectSpan(effect.id, clamped.startSec, clamped.endSec);
    },
    [effectsById, onUpdateEffectSpan, slides, snapTargetsSec],
  );

  const onDragEnd = useCallback(
    (
      event:
        | Parameters<typeof getSpanFromDragEvent>[0]
        | { active: { id: string | number }; delta: { x: number; y: number } },
    ) => {
      const updated = getSpanFromDragEvent(
        event as Parameters<typeof getSpanFromDragEvent>[0],
      );
      if (updated) {
        commitSpan(
          String(event.active.id),
          updated.start / 1000,
          updated.end / 1000,
          'move',
        );
      }
    },
    [commitSpan, getSpanFromDragEvent],
  );

  const onResizeEnd = useCallback(
    (event: ResizeEndEvent) => {
      const updated = getSpanFromResizeEvent(event);
      if (updated) {
        commitSpan(
          String(event.active.id),
          updated.start / 1000,
          updated.end / 1000,
          event.direction === 'start' ? 'resize-start' : 'resize-end',
        );
      }
    },
    [commitSpan, getSpanFromResizeEvent],
  );

  useTimelineMonitor({ onDragEnd, onResizeEnd });

  const visibleSpan = Math.max(1, range.end - range.start);
  const currentTimeMs = currentTimeSec * 1000;
  const slideMarkersMs = useMemo(
    () => slideMarkers.map((m) => m.startMs),
    [slideMarkers],
  );

  return (
    <div ref={setTimelineRef} style={timelineStyle} className="w-full">
      <div className="flex items-center border-b border-slate-800 bg-slate-950/80">
        <div
          style={{ width: TIMELINE_SIDEBAR_WIDTH_PX }}
          className="shrink-0 px-2 py-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
        >
          エフェクトトラック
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
          className="relative h-6 flex-1 cursor-pointer overflow-hidden"
        >
          {slideMarkers.map((m) => {
            const leftPct = ((m.startMs - range.start) / visibleSpan) * 100;
            if (leftPct < 0 || leftPct > 100) return null;
            return (
              <div
                key={m.id}
                style={{ left: `${leftPct}%` }}
                className="pointer-events-none absolute top-0 flex h-full items-center gap-1"
              >
                <span className="h-full w-px bg-amber-400/80" />
                <span className="text-[10px] whitespace-nowrap text-slate-400">
                  {m.label}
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
      </div>

      <div className="max-h-40 overflow-y-auto">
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
