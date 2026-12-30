import { describe, expect, it } from 'vitest';
import type { EvaluatedTimelineFrame } from '@/lib/tactical/engine/timeline-evaluator';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type {
  DomainSlide,
  DomainTacticalPhase,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  resolvePitchLayout25D,
  sampleCamera25D,
  screenNormToPitchLocal,
} from '../../projection';
import {
  resolveFocusBadgeLabel,
  resolvePlayersAndBall25D,
} from '../resolve-players-and-callouts';
import { buildSlideSpans } from '../timeline-spans';

function makePlayer(overrides: Partial<PitchPlayer> = {}): PitchPlayer {
  return {
    id: overrides.id ?? 'p1',
    team: overrides.team ?? 'home',
    area: 'pitch',
    x: overrides.x ?? clampToScreenNorm(0.5),
    y: overrides.y ?? clampToScreenNorm(0.5),
    shirtNo: overrides.shirtNo ?? '8',
    name: overrides.name ?? 'Martin Odegaard',
    position: overrides.position ?? 'CM',
    connectLines: overrides.connectLines ?? [],
    ...overrides,
  } as PitchPlayer;
}

describe('resolveFocusBadgeLabel', () => {
  it('returns shirtNo, last name, or combined label according to mode', () => {
    const player = makePlayer({ shirtNo: '8', name: 'Martin Odegaard' });
    expect(resolveFocusBadgeLabel(player, 'shirtNo')).toBe('8');
    expect(resolveFocusBadgeLabel(player, 'name')).toBe('Odegaard');
    expect(resolveFocusBadgeLabel(player, 'number_and_name')).toBe(
      '#8 Odegaard',
    );
  });

  it('falls back gracefully when name or shirtNo is missing', () => {
    const noName = makePlayer({ shirtNo: '10', name: undefined });
    expect(resolveFocusBadgeLabel(noName, 'name')).toBe('10');
    expect(resolveFocusBadgeLabel(noName, 'number_and_name')).toBe('10');

    const noShirt = makePlayer({ shirtNo: '', name: 'Bukayo Saka' });
    expect(resolveFocusBadgeLabel(noShirt, 'shirtNo')).toBe('Saka');
    expect(resolveFocusBadgeLabel(noShirt, 'number_and_name')).toBe('Saka');
  });
});

describe('resolvePlayersAndBall25D', () => {
  it('filters only focusBadgeLabel with labeledPlayerIdSet without changing highlightRing or opacity', () => {
    const p1 = makePlayer({
      id: 'p1',
      shirtNo: '8',
      name: 'Martin Odegaard',
      x: clampToScreenNorm(0.4),
      y: clampToScreenNorm(0.4),
      focus: {
        enabled: true,
        color: '#facc15',
        radius: 1,
        opacity: 1,
        style: 'ring',
      },
    });
    const p2 = makePlayer({
      id: 'p2',
      shirtNo: '7',
      name: 'Bukayo Saka',
      x: clampToScreenNorm(0.6),
      y: clampToScreenNorm(0.6),
      focus: {
        enabled: true,
        color: '#facc15',
        radius: 1,
        opacity: 1,
        style: 'ring',
      },
    });
    const slide = {
      id: 's1',
      order: 0,
      players: [p1, p2],
      ball: { x: 0.5, y: 0.5, visible: true },
      annotations: [],
      zones: [],
      durationMs: 2000,
    } as unknown as DomainSlide;
    const phase: DomainTacticalPhase = {
      id: 'ph1',
      aspectRatio: '16:9',
      slides: [slide],
    } as DomainTacticalPhase;
    const layout = resolvePitchLayout25D(1280, 720, '16:9');
    const camera = sampleCamera25D({
      timeSec: 0.5,
      totalSec: 2,
      cameraPreset: 'static_tilt',
      layout,
      phase,
      cameraOverrides: undefined,
    });
    const spans = buildSlideSpans(phase.slides, 2);
    const pitchPlayersById = new Map(
      [p1, p2].map((p) => [p.id, screenNormToPitchLocal(p, phase.aspectRatio)]),
    );
    const timelineFrame = {
      slide,
      isPaused: true,
      easedProgress: 1,
      playerOpacityMap: {},
    } as unknown as EvaluatedTimelineFrame;
    const baseParams = {
      phase,
      activeSpan: spans[0],
      timelineFrame,
      pitchPlayers: [p1, p2],
      pitchPlayersById,
      aspectRatio: phase.aspectRatio,
      camera,
      layout,
      timeSec: 0.5,
      overlayOverrides: null,
      highlightedIds: new Set(['p1', 'p2']),
      manMarkPlayerIds: new Set<string>(),
      showFocusBadge: true,
      focusBadgeMode: 'name' as const,
    };

    const unfiltered = resolvePlayersAndBall25D({
      ...baseParams,
      labeledPlayerIdSet: null,
    });
    const filtered = resolvePlayersAndBall25D({
      ...baseParams,
      labeledPlayerIdSet: new Set(['p1']),
    });

    const p1Filtered = filtered.players.find((p) => p.id === 'p1');
    const p2Filtered = filtered.players.find((p) => p.id === 'p2');
    const p2Unfiltered = unfiltered.players.find((p) => p.id === 'p2');

    expect(p1Filtered?.focusBadgeLabel).toBe('Odegaard');
    expect(p2Filtered?.focusBadgeLabel).toBeUndefined();
    expect(p2Filtered?.highlightRing).toBe(p2Unfiltered?.highlightRing);
    expect(p2Filtered?.opacity).toBe(p2Unfiltered?.opacity);
  });
});
