import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECT, INITIAL_SLIDES } from './dummyData';
import {
  applyEffectPatch,
  hasActiveEffect,
  interpolateObjects,
  toggleSelection,
} from './effectUtils';

describe('hasActiveEffect', () => {
  it('returns false for default effect', () => {
    expect(hasActiveEffect(DEFAULT_EFFECT)).toBe(false);
  });

  it('returns true when highlight is enabled', () => {
    expect(hasActiveEffect({ ...DEFAULT_EFFECT, highlight: true })).toBe(true);
  });

  it('returns true when scale is changed', () => {
    expect(hasActiveEffect({ ...DEFAULT_EFFECT, scale: 1.5 })).toBe(true);
  });

  it('returns true when blink or opacity is changed', () => {
    expect(hasActiveEffect({ ...DEFAULT_EFFECT, blink: true })).toBe(true);
    expect(hasActiveEffect({ ...DEFAULT_EFFECT, opacity: 0.5 })).toBe(true);
  });
});

describe('toggleSelection', () => {
  it('replaces selection when multi is false', () => {
    expect(toggleSelection(['ally-1', 'ally-2'], 'ball-1', false)).toEqual([
      'ball-1',
    ]);
  });

  it('toggles target id when multi is true', () => {
    const added = toggleSelection(['ally-1'], 'ally-2', true);
    expect(added).toEqual(['ally-1', 'ally-2']);

    const removed = toggleSelection(added, 'ally-1', true);
    expect(removed).toEqual(['ally-2']);
  });
});

describe('applyEffectPatch', () => {
  it('updates effect properties for multiple target ids', () => {
    const objects = INITIAL_SLIDES[0].objects;
    const updated = applyEffectPatch(objects, ['ally-1', 'ball-1'], {
      color: '#ef4444',
      blink: true,
    });

    const ally1 = updated.find((o) => o.id === 'ally-1');
    const ball1 = updated.find((o) => o.id === 'ball-1');
    const ally2 = updated.find((o) => o.id === 'ally-2');

    expect(ally1?.effect.color).toBe('#ef4444');
    expect(ally1?.effect.blink).toBe(true);
    expect(ball1?.effect.color).toBe('#ef4444');
    expect(ball1?.effect.blink).toBe(true);
    expect(ally2?.effect.color).toBe(DEFAULT_EFFECT.color);
    expect(ally2?.effect.blink).toBe(false);
  });
});

describe('interpolateObjects', () => {
  it('returns correct slideIndex and interpolated coordinates across slide boundaries', () => {
    const midSlide0 = interpolateObjects(INITIAL_SLIDES, 1.5);
    expect(midSlide0.slideIndex).toBe(0);
    expect(midSlide0.slideProgress).toBeCloseTo(0.5);

    const s0Ally1 = INITIAL_SLIDES[0].objects.find((o) => o.id === 'ally-1');
    const s1Ally1 = INITIAL_SLIDES[1].objects.find((o) => o.id === 'ally-1');
    const interpAlly1 = midSlide0.objects.find((o) => o.id === 'ally-1');
    expect(s0Ally1).toBeDefined();
    expect(s1Ally1).toBeDefined();
    if (s0Ally1 && s1Ally1) {
      expect(interpAlly1?.x).toBeCloseTo((s0Ally1.x + s1Ally1.x) / 2);
      expect(interpAlly1?.y).toBeCloseTo((s0Ally1.y + s1Ally1.y) / 2);
    }

    const slide1Start = interpolateObjects(INITIAL_SLIDES, 3.0);
    expect(slide1Start.slideIndex).toBe(1);
    expect(slide1Start.slideProgress).toBeCloseTo(0);

    const slide2Mid = interpolateObjects(INITIAL_SLIDES, 7.5);
    expect(slide2Mid.slideIndex).toBe(2);
    expect(slide2Mid.slideProgress).toBeCloseTo(0.5);
  });
});
