import { describe, expect, it } from 'vitest';
import type { DomainSlide } from '@/lib/types/tactical/domain-hierarchy';
import { resolvePitchLayout25D, sampleCamera25D } from '../../projection';
import { computeLoftHeightPx, resolveArrows25D } from '../resolve-arrows';
import { buildSlideSpans } from '../timeline-spans';

describe('computeLoftHeightPx', () => {
  it('returns loftHeightPx=0 at progress 0 and 1, and maxLoftPx at progress 0.5', () => {
    const start = computeLoftHeightPx(0, 40, 1, 1);
    expect(start.loftHeightPx).toBeCloseTo(0, 6);

    const end = computeLoftHeightPx(1, 40, 1, 1);
    expect(end.loftHeightPx).toBeCloseTo(0, 6);

    const mid = computeLoftHeightPx(0.5, 40, 1, 1);
    expect(mid.loftHeightPx).toBeCloseTo(mid.maxLoftPx, 6);
    expect(mid.maxLoftPx).toBeGreaterThan(0);
  });
});

describe('resolveArrows25D', () => {
  it('places ground pass arrows in arrows only and not in loftedArrows', () => {
    const slide = {
      id: 'slide-1',
      players: [],
      ball: { x: 0.2, y: 0.5 },
      arrows: [
        {
          id: 'arrow-ground',
          arrowType: 'pass',
          points: [
            { x: 0.2, y: 0.5 },
            { x: 0.7, y: 0.5 },
          ],
          lofted: false,
        },
      ],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 2000,
    } as unknown as DomainSlide;

    const spans = buildSlideSpans([slide], 2);
    const layout = resolvePitchLayout25D(1280, 720, '16:9');
    const camera = sampleCamera25D({
      timeSec: 1.0,
      totalSec: 2,
      cameraPreset: 'static_tilt',
      layout,
      phase: { id: 'p1', aspectRatio: '16:9', slides: [slide] } as never,
      cameraOverrides: undefined,
    });

    const result = resolveArrows25D({
      spans,
      slides: [slide],
      aspectRatio: '16:9',
      timeSec: 1.0,
      isPaused: false,
      isPreMove: false,
      nextSlideIndex: 0,
      easedProgress: 0.5,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides: null,
    });

    expect(result.arrows).toHaveLength(1);
    expect(result.arrows[0].id).toBe('arrow-ground');
    expect(result.arrows[0].isLofted).toBe(false);
    expect(result.loftedArrows).toHaveLength(0);
  });
});
