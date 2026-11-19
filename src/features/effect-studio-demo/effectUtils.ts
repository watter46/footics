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

export function clampEffectSpanToSlide(
  span: TimeSpanSec,
  slideRange: TimeSpanSec,
  minDurationSec = 0.2,
  mode: 'move' | 'resize-start' | 'resize-end' = 'move',
): TimeSpanSec {
  const slideWidth = Math.max(0, slideRange.endSec - slideRange.startSec);
  const effectiveMin = Math.min(minDurationSec, slideWidth);

  if (mode === 'move') {
    const rawDuration = Math.max(effectiveMin, span.endSec - span.startSec);
    const duration = Math.min(rawDuration, slideWidth);
    const maxStart = slideRange.endSec - duration;
    const startSec = Math.min(
      Math.max(span.startSec, slideRange.startSec),
      maxStart,
    );
    const endSec = startSec + duration;
    return {
      startSec: roundToMillis(startSec),
      endSec: roundToMillis(endSec),
    };
  }

  if (mode === 'resize-start') {
    const endSec = Math.min(
      Math.max(span.endSec, slideRange.startSec + effectiveMin),
      slideRange.endSec,
    );
    const maxStart = endSec - effectiveMin;
    const startSec = Math.min(
      Math.max(span.startSec, slideRange.startSec),
      maxStart,
    );
    return {
      startSec: roundToMillis(startSec),
      endSec: roundToMillis(endSec),
    };
  }

  const startSec = Math.max(
    Math.min(span.startSec, slideRange.endSec - effectiveMin),
    slideRange.startSec,
  );
  const minEnd = startSec + effectiveMin;
  const endSec = Math.max(Math.min(span.endSec, slideRange.endSec), minEnd);
  return {
    startSec: roundToMillis(startSec),
    endSec: roundToMillis(endSec),
  };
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
