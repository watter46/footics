import { DEFAULT_EFFECT_CONFIG } from './dummyData';
import type {
  DemoEffectItem,
  DemoEffectType,
  DemoObject,
  DemoSlide,
  EffectConfig,
} from './types';

export interface TimeSpanSec {
  startSec: number;
  endSec: number;
}

function roundToMillis(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function toggleSelection(
  selectedIds: string[],
  targetId: string,
  multi: boolean,
): string[] {
  if (!multi) {
    return [targetId];
  }
  if (selectedIds.includes(targetId)) {
    return selectedIds.filter((id) => id !== targetId);
  }
  return [...selectedIds, targetId];
}

function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

export function interpolateObjects(
  slides: DemoSlide[],
  currentTimeSec: number,
): { slideIndex: number; slideProgress: number; objects: DemoObject[] } {
  if (slides.length === 0) {
    return { slideIndex: 0, slideProgress: 0, objects: [] };
  }

  const clampedTime = Math.max(0, currentTimeSec);
  let elapsed = 0;

  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const duration = Math.max(slide.durationSec, 0.001);
    const slideEnd = elapsed + duration;

    if (clampedTime < slideEnd || i === slides.length - 1) {
      const slideProgress = Math.min(
        1,
        Math.max(0, (clampedTime - elapsed) / duration),
      );
      const nextSlide = slides[i + 1];

      if (!nextSlide) {
        return {
          slideIndex: i,
          slideProgress,
          objects: slide.objects,
        };
      }

      const nextMap = new Map(nextSlide.objects.map((o) => [o.id, o]));
      const objects = slide.objects.map((obj) => {
        const nextObj = nextMap.get(obj.id);
        if (!nextObj) {
          return obj;
        }
        return {
          ...obj,
          x: lerp(obj.x, nextObj.x, slideProgress),
          y: lerp(obj.y, nextObj.y, slideProgress),
          endX:
            obj.endX !== undefined && nextObj.endX !== undefined
              ? lerp(obj.endX, nextObj.endX, slideProgress)
              : obj.endX,
          endY:
            obj.endY !== undefined && nextObj.endY !== undefined
              ? lerp(obj.endY, nextObj.endY, slideProgress)
              : obj.endY,
        };
      });

      return {
        slideIndex: i,
        slideProgress,
        objects,
      };
    }

    elapsed = slideEnd;
  }

  const lastIndex = slides.length - 1;
  return {
    slideIndex: lastIndex,
    slideProgress: 1,
    objects: slides[lastIndex].objects,
  };
}

export function getSlideTimeRange(
  slides: DemoSlide[],
  slideId: string,
): TimeSpanSec {
  let elapsed = 0;
  for (const slide of slides) {
    const startSec = roundToMillis(elapsed);
    const endSec = roundToMillis(elapsed + slide.durationSec);
    if (slide.id === slideId) {
      return { startSec, endSec };
    }
    elapsed = endSec;
  }
  return { startSec: 0, endSec: 0 };
}

export interface TimelineRangeMs {
  start: number;
  end: number;
}

export function clampEffectSpanToRange(
  span: TimeSpanSec,
  totalDurationSec: number,
  minDurationSec = 0.2,
  mode: 'move' | 'resize-start' | 'resize-end' = 'move',
): TimeSpanSec {
  if (totalDurationSec <= 0) {
    return { startSec: 0, endSec: 0 };
  }

  const effectiveMin = Math.min(minDurationSec, totalDurationSec);

  if (mode === 'move') {
    const rawDuration = Math.max(effectiveMin, span.endSec - span.startSec);
    const duration = Math.min(rawDuration, totalDurationSec);
    const maxStart = totalDurationSec - duration;
    const startSec = Math.min(Math.max(span.startSec, 0), maxStart);
    const endSec = startSec + duration;
    return {
      startSec: roundToMillis(startSec),
      endSec: roundToMillis(endSec),
    };
  }

  if (mode === 'resize-start') {
    const endSec = Math.min(
      Math.max(span.endSec, effectiveMin),
      totalDurationSec,
    );
    const maxStart = endSec - effectiveMin;
    const startSec = Math.min(Math.max(span.startSec, 0), maxStart);
    return {
      startSec: roundToMillis(startSec),
      endSec: roundToMillis(endSec),
    };
  }

  const startSec = Math.max(
    Math.min(span.startSec, totalDurationSec - effectiveMin),
    0,
  );
  const minEnd = startSec + effectiveMin;
  const endSec = Math.max(Math.min(span.endSec, totalDurationSec), minEnd);
  return {
    startSec: roundToMillis(startSec),
    endSec: roundToMillis(endSec),
  };
}

export function clampRangeToTotal(
  range: TimelineRangeMs,
  totalMs: number,
): TimelineRangeMs {
  if (totalMs <= 0) {
    return { start: 0, end: 0 };
  }
  const start = Math.max(0, Math.min(range.start, totalMs));
  const end = Math.max(start, Math.min(range.end, totalMs));
  if (end <= start) {
    return { start: 0, end: totalMs };
  }
  return { start, end };
}

export function zoomRangeAtPointer(
  range: TimelineRangeMs,
  totalMs: number,
  minVisibleMs: number,
  anchorRatio: number,
  zoomFactor: number,
): TimelineRangeMs {
  if (totalMs <= 0) {
    return { start: 0, end: 0 };
  }
  const clampedRatio = Math.max(0, Math.min(1, anchorRatio));
  const currentSpan = range.end - range.start;
  const anchorTime = range.start + currentSpan * clampedRatio;
  const nextSpan = Math.min(
    totalMs,
    Math.max(Math.min(totalMs, minVisibleMs), currentSpan * zoomFactor),
  );
  let nextStart = anchorTime - nextSpan * clampedRatio;
  let nextEnd = nextStart + nextSpan;

  if (nextStart < 0) {
    nextStart = 0;
    nextEnd = nextSpan;
  }
  if (nextEnd > totalMs) {
    nextEnd = totalMs;
    nextStart = totalMs - nextSpan;
  }

  return { start: nextStart, end: nextEnd };
}

export function panRangeByDelta(
  range: TimelineRangeMs,
  totalMs: number,
  deltaMs: number,
): TimelineRangeMs {
  if (totalMs <= 0) {
    return { start: 0, end: 0 };
  }
  const span = Math.min(totalMs, Math.max(0, range.end - range.start));
  const nextStart = Math.max(
    0,
    Math.min(totalMs - span, range.start + deltaMs),
  );
  const nextEnd = nextStart + span;
  return { start: nextStart, end: nextEnd };
}

export function snapTimeSec(
  timeSec: number,
  targets: number[],
  thresholdSec: number,
  stepSec = 0.1,
): number {
  let closestTarget: number | null = null;
  let closestDist = Number.POSITIVE_INFINITY;

  for (const target of targets) {
    const dist = Math.abs(target - timeSec);
    if (dist <= thresholdSec && dist < closestDist) {
      closestDist = dist;
      closestTarget = target;
    }
  }

  if (closestTarget !== null) {
    return roundToMillis(closestTarget);
  }

  const snapped = Math.round(timeSec / stepSec) * stepSec;
  return roundToMillis(snapped);
}

export function resolveActiveEffectsAtTime(
  effects: DemoEffectItem[],
  currentTimeSec: number,
): DemoEffectItem[] {
  return effects.filter(
    (effect) =>
      effect.startSec <= currentTimeSec && currentTimeSec <= effect.endSec,
  );
}

export function createDemoEffectItem(params: {
  id: string;
  targetObject: DemoObject;
  slide: DemoSlide;
  slideRange: TimeSpanSec;
  type: DemoEffectType;
  config?: Partial<EffectConfig>;
}): DemoEffectItem {
  return {
    id: params.id,
    targetObjectId: params.targetObject.id,
    targetLabel: params.targetObject.label,
    slideId: params.slide.id,
    type: params.type,
    startSec: params.slideRange.startSec,
    endSec: params.slideRange.endSec,
    config: {
      ...DEFAULT_EFFECT_CONFIG,
      ...params.config,
    },
  };
}
