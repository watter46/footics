import type { DemoObject, DemoSlide, EffectConfig } from './types';

export function hasActiveEffect(effect: EffectConfig): boolean {
  return (
    effect.highlight ||
    effect.blink ||
    effect.scale !== 1 ||
    effect.opacity !== 1
  );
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

export function applyEffectPatch(
  objects: DemoObject[],
  targetIds: string[],
  patch: Partial<EffectConfig>,
): DemoObject[] {
  const targetSet = new Set(targetIds);
  return objects.map((obj) => {
    if (!targetSet.has(obj.id)) {
      return obj;
    }
    return {
      ...obj,
      effect: {
        ...obj.effect,
        ...patch,
      },
    };
  });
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
