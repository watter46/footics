import { describe, expect, it } from 'vitest';
import type {
  DomainArrowAnnotation,
  EllipseZone,
  RectZone,
} from '@/lib/types/tactical/domain-entities';
import type { DomainSlide } from '@/lib/types/tactical/domain-hierarchy';
import {
  isManMarkArrow,
  resolveZonesAndMarks,
} from '../resolve-zones-and-marks';
import type { SlideSpan } from '../timeline-types';

function createBaseSlide(overrides: Partial<DomainSlide> = {}): DomainSlide {
  return {
    id: 'slide-1',
    name: 'Slide 1',
    players: [],
    arrows: [],
    zones: [],
    callouts: [],
    ball: { x: 0.5, y: 0.5, visible: false, trajectory: 'ground' },
    durationMs: 2000,
    ...overrides,
  } as DomainSlide;
}

function createSpan(
  slide: DomainSlide,
  startSec: number,
  endSec: number,
): SlideSpan {
  return {
    slideIndex: 0,
    slide,
    startSec,
    endSec,
    preMoveSec: 0,
    transitionSec: 0,
  };
}

describe('resolve-zones-and-marks', () => {
  it('identifies man-mark arrows by arrowType or dot markers', () => {
    const defendArrow = {
      id: 'a1',
      arrowType: 'defend',
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.4, y: 0.4 },
      ],
    } as DomainArrowAnnotation;
    const dotArrow = {
      id: 'a2',
      arrowType: 'pass',
      startMarker: 'dot',
      endMarker: 'dot',
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.4, y: 0.4 },
      ],
    } as DomainArrowAnnotation;
    const passArrow = {
      id: 'a3',
      arrowType: 'pass',
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.4, y: 0.4 },
      ],
    } as DomainArrowAnnotation;

    expect(isManMarkArrow(defendArrow)).toBe(true);
    expect(isManMarkArrow(dotArrow)).toBe(true);
    expect(isManMarkArrow(passArrow)).toBe(false);
  });

  it('includes active man-mark player ids and excludes them outside the time range', () => {
    const manMarkArrow = {
      id: 'mm-1',
      arrowType: 'defend',
      sourcePlayerId: 'p-home-1',
      targetPlayerId: 'p-away-1',
      points: [
        { x: 0.3, y: 0.5 },
        { x: 0.5, y: 0.5 },
      ],
    } as DomainArrowAnnotation;
    const spans = [
      createSpan(createBaseSlide({ arrows: [manMarkArrow] }), 1, 3),
    ];
    const players = new Map([
      ['p-home-1', { x: 30, y: 50 }],
      ['p-away-1', { x: 50, y: 50 }],
    ]);

    const active = resolveZonesAndMarks({
      spans,
      timeSec: 2,
      aspectRatio: '16:9',
      pitchPlayersById: players,
      overlayOverrides: null,
    });
    expect(active.manMarks).toHaveLength(1);
    expect(active.manMarkPlayerIds.has('p-home-1')).toBe(true);
    expect(active.manMarkPlayerIds.has('p-away-1')).toBe(true);

    const outside = resolveZonesAndMarks({
      spans,
      timeSec: 0.5,
      aspectRatio: '16:9',
      pitchPlayersById: players,
      overlayOverrides: null,
    });
    expect(outside.manMarks).toHaveLength(0);
    expect(outside.manMarkPlayerIds.size).toBe(0);
  });

  it('computes fade opacity for rect block boxes and ellipse area zones', () => {
    const block: RectZone = {
      id: 'rect-1',
      shapeType: 'rect',
      zoneType: 'buildup',
      x: 0.25,
      y: 0.35,
      width: 0.2,
      height: 0.15,
      label: 'Block A',
    } as RectZone;
    const area: EllipseZone = {
      id: 'ellipse-1',
      shapeType: 'ellipse',
      zoneType: 'danger',
      x: 0.6,
      y: 0.5,
      width: 0.18,
      height: 0.12,
    } as EllipseZone;
    const spans = [createSpan(createBaseSlide({ zones: [block, area] }), 0, 2)];

    const fadeIn = resolveZonesAndMarks({
      spans,
      timeSec: 0.1,
      aspectRatio: '16:9',
      pitchPlayersById: new Map(),
      overlayOverrides: null,
    });
    expect(fadeIn.blockBoxes).toHaveLength(1);
    expect(fadeIn.blockBoxes[0].opacity).toBeGreaterThan(0);
    expect(fadeIn.blockBoxes[0].opacity).toBeLessThanOrEqual(1);
    expect(fadeIn.areaZones).toHaveLength(1);
    expect(fadeIn.areaZones[0].variant).toBe('danger');
    expect(fadeIn.areaZones[0].opacity).toBeGreaterThan(0);
    expect(fadeIn.areaZones[0].opacity).toBeLessThanOrEqual(1);

    const peak = resolveZonesAndMarks({
      spans,
      timeSec: 1,
      aspectRatio: '16:9',
      pitchPlayersById: new Map(),
      overlayOverrides: null,
    });
    expect(peak.blockBoxes[0].opacity).toBe(1);
    expect(peak.areaZones[0].opacity).toBe(1);
  });
});
