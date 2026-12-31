/**
 * Slide span construction, consecutive item merging, fade/flow-dash math,
 * badge opacity, and polyline resampling utilities for 2.5D timelines.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import { resolveEffectiveSlideSegments } from '@/lib/tactical/engine/slide-timing';
import type { DomainSlide } from '@/lib/types/tactical/domain-hierarchy';
import type { PitchLocalPoint } from '../projection';
import type {
  FocusBadgeOpacityParams,
  MergedItem,
  ResolvedBeatProgress25D,
  SlideSpan,
} from './timeline-types';

export const FLOW_DASH_LEN_PITCH = 1.6;
export const FLOW_DASH_GAP_PITCH = 1.1;
export const DEFAULT_FLOW_DASH_SPEED_PX = 48;

export function computeFlowDashOffset(
  elapsedSec: number,
  speedPxPerSec: number,
  pitchW: number,
  uiScale: number,
): number {
  const cycle = FLOW_DASH_LEN_PITCH + FLOW_DASH_GAP_PITCH;
  const speedPitchUnitsPerSec =
    (speedPxPerSec * uiScale) / Math.max(1, pitchW / 100);
  const shift = (Math.max(0, elapsedSec) * speedPitchUnitsPerSec) % cycle;
  return shift === 0 ? 0 : -shift;
}

export function computeFocusBadgeOpacity(
  params: FocusBadgeOpacityParams,
): number {
  const { behavior, isMoveBeat, isPaused, elapsedMoveSec, elapsedPauseSec } =
    params;
  if (behavior === 'always' || !isMoveBeat) {
    return 1;
  }
  if (behavior === 'dim_during_move') {
    if (!isPaused) {
      return Math.max(0.3, 1 - 0.7 * Math.min(1, elapsedMoveSec / 0.15));
    }
    return Math.min(1, 0.3 + 0.7 * Math.min(1, elapsedPauseSec / 0.2));
  }
  if (behavior === 'pre_move_only') {
    if (!isPaused) {
      return Math.max(0, 1 - Math.min(1, elapsedMoveSec / 0.15));
    }
    return 0;
  }
  // hide_during_move
  if (!isPaused) {
    return Math.max(0, 1 - Math.min(1, elapsedMoveSec / 0.15));
  }
  return Math.min(1, elapsedPauseSec / 0.2);
}

export function resolveBeatProgress25D(
  spans: readonly SlideSpan[],
  timeSec: number,
): ResolvedBeatProgress25D {
  if (spans.length === 0) {
    return {
      totalBeats: 0,
      activeBeatIndex: 0,
      activeBeatProgress: 0,
    };
  }
  const first = spans[0];
  if (timeSec < first.startSec) {
    return {
      totalBeats: spans.length,
      activeBeatIndex: 0,
      activeBeatProgress: 0,
    };
  }
  const lastIndex = spans.length - 1;
  const last = spans[lastIndex];
  if (timeSec >= last.endSec) {
    return {
      totalBeats: spans.length,
      activeBeatIndex: lastIndex,
      activeBeatProgress: 1,
    };
  }
  const activeIdx = spans.findIndex(
    (s) => timeSec >= s.startSec && timeSec < s.endSec,
  );
  const idx = activeIdx >= 0 ? activeIdx : lastIndex;
  const span = spans[idx];
  const duration = Math.max(0.001, span.endSec - span.startSec);
  const progress = Math.max(
    0,
    Math.min(1, (timeSec - span.startSec) / duration),
  );
  return {
    totalBeats: spans.length,
    activeBeatIndex: idx,
    activeBeatProgress: progress,
  };
}

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

export function parseSvgPolyline(d: string): PitchLocalPoint[] {
  const pts: PitchLocalPoint[] = [];
  const regex = /[ML]\s*([-\d.eE+]+)\s+([-\d.eE+]+)/g;
  for (let match = regex.exec(d); match !== null; match = regex.exec(d)) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pts.push({ x, y });
    }
  }
  return pts;
}

export function computeCumulativeU(
  points: readonly PitchLocalPoint[],
): number[] {
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y,
    );
    cumLen.push(total);
  }
  if (total <= 1e-6) {
    return points.map((_, i) =>
      points.length <= 1 ? 0 : i / (points.length - 1),
    );
  }
  return cumLen.map((l) => l / total);
}

export function resamplePolyline24(
  points: readonly PitchLocalPoint[],
): PitchLocalPoint[] {
  if (points.length < 2) return [...points];
  const segments = 24;
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y,
    );
    cumLen.push(total);
  }
  if (total <= 1e-6) return [points[0], points[points.length - 1]];

  const result: PitchLocalPoint[] = [];
  let segIdx = 0;
  for (let i = 0; i <= segments; i++) {
    const target = (total * i) / segments;
    while (segIdx < points.length - 2 && cumLen[segIdx + 1] < target) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segLen = segEnd - segStart;
    const ratio = segLen > 1e-6 ? (target - segStart) / segLen : 0;
    const a = points[segIdx];
    const b = points[segIdx + 1];
    result.push({
      x: a.x + (b.x - a.x) * ratio,
      y: a.y + (b.y - a.y) * ratio,
    });
  }
  return result;
}

export function computeFadeAlpha(
  timeSec: number,
  startSec: number,
  endSec: number,
  fadeInSec: number,
  fadeOutSec: number = fadeInSec,
): number {
  if (timeSec < startSec || timeSec > endSec) return 0;
  const half = (endSec - startSec) / 2;
  const safeFadeIn = Math.max(0.001, Math.min(fadeInSec, half));
  const safeFadeOut = Math.max(0.001, Math.min(fadeOutSec, half));
  const fadeIn = Math.min(1, (timeSec - startSec) / safeFadeIn);
  const fadeOut = Math.min(1, (endSec - timeSec) / safeFadeOut);
  return Math.max(0, Math.min(fadeIn, fadeOut));
}

export function buildSlideSpans(
  slides: readonly DomainSlide[],
  totalSec: number,
): SlideSpan[] {
  if (slides.length === 0) return [];

  const segs = resolveEffectiveSlideSegments(slides);
  const spans: SlideSpan[] = segs.map((seg) => ({
    slideIndex: seg.slideIndex,
    slide: slides[seg.slideIndex],
    startSec: seg.startTimeMs / 1000,
    endSec: Math.min(
      totalSec,
      (seg.startTimeMs + seg.effectiveDurationMs) / 1000,
    ),
    preMoveSec: seg.playerPreMoveMs / 1000,
    transitionSec: seg.playerMoveMs / 1000,
  }));

  if (spans.length > 0 && spans[spans.length - 1].endSec < totalSec) {
    const last = spans[spans.length - 1];
    spans[spans.length - 1] = {
      ...last,
      endSec: totalSec,
    };
  }

  return spans;
}

export function mergeAcrossConsecutiveSlides<T extends { readonly id: string }>(
  spans: readonly SlideSpan[],
  extract: (slide: DomainSlide) => readonly T[],
): MergedItem<T>[] {
  const result: MergedItem<T>[] = [];
  const activeById = new Map<string, MergedItem<T>>();

  for (const span of spans) {
    const items = extract(span.slide);
    const seenThisSlide = new Set<string>();

    for (const item of items) {
      seenThisSlide.add(item.id);
      const existing = activeById.get(item.id);
      if (existing && existing.lastSlideIndex === span.slideIndex - 1) {
        activeById.set(item.id, {
          ...existing,
          endSec: span.endSec,
          lastSlideIndex: span.slideIndex,
        });
        const idx = result.findIndex(
          (r) => r.id === item.id && r.lastSlideIndex === span.slideIndex - 1,
        );
        if (idx >= 0) {
          result[idx] = {
            ...existing,
            endSec: span.endSec,
            lastSlideIndex: span.slideIndex,
          };
        }
      } else {
        const entry: MergedItem<T> = {
          id: item.id,
          item,
          startSec: span.startSec,
          endSec: span.endSec,
          preMoveSec: span.preMoveSec,
          transitionSec: span.transitionSec,
          ballLofted:
            span.slide.ball.trajectory?.lofted === true ? true : undefined,
          firstSlideIndex: span.slideIndex,
          lastSlideIndex: span.slideIndex,
        };
        activeById.set(item.id, entry);
        result.push(entry);
      }
    }

    for (const key of activeById.keys()) {
      if (!seenThisSlide.has(key)) {
        activeById.delete(key);
      }
    }
  }

  return result;
}
