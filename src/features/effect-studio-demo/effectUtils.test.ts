import { describe, expect, it } from 'vitest';
import { INITIAL_EFFECTS, INITIAL_SLIDES } from './dummyData';
import {
  clampEffectSpanToRange,
  clampRangeToTotal,
  createDemoEffectItem,
  getSlideTimeRange,
  interpolateObjects,
  panRangeByDelta,
  resolveActiveEffectsAtTime,
  snapTimeSec,
  toggleSelection,
  zoomRangeAtPointer,
} from './effectUtils';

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

describe('getSlideTimeRange', () => {
  it('returns cumulative startSec and endSec for each slide', () => {
    expect(getSlideTimeRange(INITIAL_SLIDES, 'slide-1')).toEqual({
      startSec: 0,
      endSec: 3,
    });
    expect(getSlideTimeRange(INITIAL_SLIDES, 'slide-2')).toEqual({
      startSec: 3,
      endSec: 6,
    });
    expect(getSlideTimeRange(INITIAL_SLIDES, 'slide-3')).toEqual({
      startSec: 6,
      endSec: 9,
    });
  });

  it('returns 0..0 when slideId does not exist', () => {
    expect(getSlideTimeRange(INITIAL_SLIDES, 'missing-slide')).toEqual({
      startSec: 0,
      endSec: 0,
    });
  });
});

describe('clampEffectSpanToRange', () => {
  const totalDurationSec = 9;

  it('allows spans crossing slide boundaries within totalDurationSec', () => {
    expect(
      clampEffectSpanToRange(
        { startSec: 1.5, endSec: 4.5 },
        totalDurationSec,
        0.2,
        'move',
      ),
    ).toEqual({ startSec: 1.5, endSec: 4.5 });
  });

  it('keeps duration when moving past 0 or totalDurationSec boundaries', () => {
    expect(
      clampEffectSpanToRange(
        { startSec: -1.0, endSec: 0.5 },
        totalDurationSec,
        0.2,
        'move',
      ),
    ).toEqual({ startSec: 0, endSec: 1.5 });

    expect(
      clampEffectSpanToRange(
        { startSec: 8.0, endSec: 10.5 },
        totalDurationSec,
        0.2,
        'move',
      ),
    ).toEqual({ startSec: 6.5, endSec: 9 });
  });

  it('clamps resize-start and resize-end to [0, totalDurationSec] and minDurationSec', () => {
    expect(
      clampEffectSpanToRange(
        { startSec: -1.0, endSec: 4.5 },
        totalDurationSec,
        0.2,
        'resize-start',
      ),
    ).toEqual({ startSec: 0, endSec: 4.5 });

    expect(
      clampEffectSpanToRange(
        { startSec: 4.45, endSec: 4.5 },
        totalDurationSec,
        0.2,
        'resize-start',
      ),
    ).toEqual({ startSec: 4.3, endSec: 4.5 });

    expect(
      clampEffectSpanToRange(
        { startSec: 4.5, endSec: 10.2 },
        totalDurationSec,
        0.2,
        'resize-end',
      ),
    ).toEqual({ startSec: 4.5, endSec: 9 });

    expect(
      clampEffectSpanToRange(
        { startSec: 4.5, endSec: 4.55 },
        totalDurationSec,
        0.2,
        'resize-end',
      ),
    ).toEqual({ startSec: 4.5, endSec: 4.7 });
  });
});

describe('clampRangeToTotal', () => {
  it('clamps range to [0, totalMs] and falls back to full range when collapsed', () => {
    expect(clampRangeToTotal({ start: -500, end: 5000 }, 9000)).toEqual({
      start: 0,
      end: 5000,
    });
    expect(clampRangeToTotal({ start: 5000, end: 3000 }, 9000)).toEqual({
      start: 0,
      end: 9000,
    });
    expect(clampRangeToTotal({ start: 0, end: 1000 }, 0)).toEqual({
      start: 0,
      end: 0,
    });
  });
});

describe('zoomRangeAtPointer', () => {
  it('preserves anchor time at anchorRatio when zooming in', () => {
    const next = zoomRangeAtPointer(
      { start: 0, end: 9000 },
      9000,
      500,
      0.25,
      0.5,
    );
    expect(next.start + (next.end - next.start) * 0.25).toBeCloseTo(2250);
    expect(next.end - next.start).toBeCloseTo(4500);
  });

  it('respects minVisibleMs and totalMs bounds', () => {
    const zoomedInMin = zoomRangeAtPointer(
      { start: 1000, end: 1600 },
      9000,
      500,
      0.5,
      0.1,
    );
    expect(zoomedInMin.end - zoomedInMin.start).toBe(500);

    const zoomedOutMax = zoomRangeAtPointer(
      { start: 1000, end: 8000 },
      9000,
      500,
      0.5,
      2.0,
    );
    expect(zoomedOutMax).toEqual({ start: 0, end: 9000 });
  });
});

describe('panRangeByDelta', () => {
  it('shifts range while preserving visible width and clamping to [0, totalMs]', () => {
    expect(panRangeByDelta({ start: 1000, end: 4000 }, 9000, -2000)).toEqual({
      start: 0,
      end: 3000,
    });
    expect(panRangeByDelta({ start: 5000, end: 8000 }, 9000, 2000)).toEqual({
      start: 6000,
      end: 9000,
    });
  });
});

describe('snapTimeSec', () => {
  const targets = [0, 3, 4.25, 6, 9];

  it('snaps to closest target within thresholdSec', () => {
    expect(snapTimeSec(2.9, targets, 0.15, 0.1)).toBe(3);
    expect(snapTimeSec(4.35, targets, 0.15, 0.1)).toBe(4.25);
  });

  it('rounds to stepSec when outside thresholdSec', () => {
    expect(snapTimeSec(1.24, targets, 0.15, 0.1)).toBe(1.2);
    expect(snapTimeSec(1.26, targets, 0.15, 0.1)).toBe(1.3);
  });
});

describe('resolveActiveEffectsAtTime', () => {
  it('includes effects at startSec, inside span, and at endSec, and excludes outside', () => {
    expect(resolveActiveEffectsAtTime(INITIAL_EFFECTS, 0)).toHaveLength(2);
    expect(resolveActiveEffectsAtTime(INITIAL_EFFECTS, 1.5)).toHaveLength(2);
    expect(resolveActiveEffectsAtTime(INITIAL_EFFECTS, 3)).toHaveLength(2);
    expect(resolveActiveEffectsAtTime(INITIAL_EFFECTS, -0.1)).toHaveLength(0);
    expect(resolveActiveEffectsAtTime(INITIAL_EFFECTS, 3.01)).toHaveLength(0);
  });
});

describe('createDemoEffectItem', () => {
  it('creates an effect item spanning the slide range with merged config', () => {
    const slide = INITIAL_SLIDES[1];
    const targetObject = slide.objects[0];
    const item = createDemoEffectItem({
      id: 'effect-test',
      targetObject,
      slide,
      slideRange: { startSec: 3, endSec: 6 },
      type: 'highlight',
      config: { color: '#ef4444' },
    });

    expect(item).toEqual({
      id: 'effect-test',
      targetObjectId: targetObject.id,
      targetLabel: targetObject.label,
      slideId: slide.id,
      type: 'highlight',
      startSec: 3,
      endSec: 6,
      config: {
        color: '#ef4444',
        scale: 1,
        blink: false,
        opacity: 1,
      },
    });
  });
});
