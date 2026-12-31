import { describe, expect, it } from 'vitest';
import type {
  TacticalExportSharePayload,
  TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import { sharePayloadToNormalizedProject } from '@/lib/tactical/export/share-payload';
import { estimateCalloutCardBox } from '../../callout-metrics';
import { resolvePitchLayout25D } from '../../projection';
import {
  computeBeatPreviewFrames,
  expandBeatsToScenes,
  resolveArrowPitchPoints,
  resolveCalloutScreenPosition,
} from '../deterministic-layout';
import {
  type Ai25DBeatPatch,
  type Ai25DCalloutPatch,
  Ai25DPatchSchema,
} from '../patch-schema';

function makeSlide(
  id: string,
  xShift = 0,
  transitionDurationMs = 1000,
  pauseMs = 500,
): TacticalSceneLike {
  return {
    id,
    transitionDurationMs,
    pauseMs,
    players: [
      { id: 'p1', team: 'home', x: 30 + xShift, y: 40, number: 6 },
      { id: 'p2', team: 'home', x: 60 + xShift, y: 55, number: 10 },
    ],
    ball: { x: 32 + xShift, y: 40 },
    arrows: [
      {
        id: 'manual-arrow-1',
        points: [
          { x: 10, y: 10 },
          { x: 20, y: 20 },
        ],
      },
    ],
    zones: [{ id: 'manual-zone-1', x: 20, y: 20, width: 10, height: 10 }],
    callouts: [{ id: 'manual-callout-1', lines: ['manual'] }],
  };
}

function makePayload(scenes: TacticalSceneLike[]): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    title: 'Beat Layout Test',
    scenes,
    orientation: 'horizontal',
    teamVisibility: 'both',
    photos: {},
    resolution: '1080p',
    exportFps: 30,
    aspectRatio: '16:9',
    videoPreset: {
      renderMode: 'tactical_25d',
      theme: 'blue_charcoal_v2',
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
    },
  };
}

describe('Ai25DPatchSchema (beats / slides XOR & density guards)', () => {
  it('rejects both beats and slides, neither, and density limit violations', () => {
    const validBeat: Ai25DBeatPatch = {
      beatId: 'b1',
      sourceSlideIndex: 0,
      mode: 'hold',
    };

    expect(
      Ai25DPatchSchema.safeParse({
        beats: [validBeat],
        slides: [{ slideIndex: 0 }],
      }).success,
    ).toBe(false);

    expect(Ai25DPatchSchema.safeParse({}).success).toBe(false);

    expect(
      Ai25DPatchSchema.safeParse({
        beats: [
          {
            ...validBeat,
            callouts: [
              { id: 'c1', lines: ['a'], phase: 'structure' },
              { id: 'c2', lines: ['b'], phase: 'trigger' },
            ],
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      Ai25DPatchSchema.safeParse({
        beats: [
          {
            ...validBeat,
            arrows: [
              {
                id: 'a1',
                kind: 'pass',
                sourcePlayerId: 'p1',
                targetPlayerId: 'p2',
              },
              {
                id: 'a2',
                kind: 'pass',
                sourcePlayerId: 'p1',
                targetPlayerId: 'p2',
              },
              {
                id: 'a3',
                kind: 'pass',
                sourcePlayerId: 'p1',
                targetPlayerId: 'p2',
              },
              {
                id: 'a4',
                kind: 'pass',
                sourcePlayerId: 'p1',
                targetPlayerId: 'p2',
              },
            ],
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      Ai25DPatchSchema.safeParse({
        beats: [
          {
            ...validBeat,
            zones: [
              { id: 'z1', kind: 'space', x: 10, y: 10, width: 10, height: 10 },
              { id: 'z2', kind: 'space', x: 20, y: 20, width: 10, height: 10 },
              { id: 'z3', kind: 'space', x: 30, y: 30, width: 10, height: 10 },
            ],
          },
        ],
      }).success,
    ).toBe(false);

    expect(Ai25DPatchSchema.safeParse({ beats: [validBeat] }).success).toBe(
      true,
    );
  });
});

describe('resolveArrowPitchPoints', () => {
  const positions = new Map([
    ['p1', { x: 20, y: 50 }],
    ['p2', { x: 70, y: 50 }],
  ]);

  it('generates straight 2-point and curved/arc 3-point paths clamped in [2, 98]', () => {
    const straight = resolveArrowPitchPoints(
      { id: 'a-s', kind: 'pass', sourcePlayerId: 'p1', targetPlayerId: 'p2' },
      positions,
    );
    expect(straight.ok).toBe(true);
    if (straight.ok) {
      expect(straight.points).toHaveLength(2);
      expect(straight.points[0]).toEqual({ x: 20, y: 50 });
      expect(straight.points[1]).toEqual({ x: 70, y: 50 });
    }

    const curved = resolveArrowPitchPoints(
      {
        id: 'a-c',
        kind: 'pass',
        curveType: 'curved',
        sourcePlayerId: 'p1',
        targetPlayerId: 'p2',
      },
      positions,
    );
    expect(curved.ok).toBe(true);
    if (curved.ok) {
      expect(curved.points).toHaveLength(3);
      expect(curved.points[1].x).toBeGreaterThanOrEqual(2);
      expect(curved.points[1].x).toBeLessThanOrEqual(98);
      expect(curved.points[1].y).toBeGreaterThanOrEqual(2);
      expect(curved.points[1].y).toBeLessThanOrEqual(98);
      expect(curved.points[1].y).not.toBe(50);
    }

    const missing = resolveArrowPitchPoints(
      { id: 'a-m', kind: 'pass', sourcePlayerId: 'p1' },
      positions,
    );
    expect(missing.ok).toBe(false);
  });
});

describe('resolveCalloutScreenPosition', () => {
  it('places callouts safely away from target and moves to bottom band for upper targets', () => {
    const baseScenes = [makeSlide('s0')];
    const payload = makePayload(baseScenes);
    const phase = sharePayloadToNormalizedProject(payload).project.phases[0];
    const positions = new Map([['pTop', { x: 50, y: 0 }]]);

    const callout: Ai25DCalloutPatch = {
      id: 'c1',
      lines: ['High press'],
      phase: 'structure',
      targetPlayerId: 'pTop',
    };

    const pos = resolveCalloutScreenPosition({
      callout,
      playerPositions: positions,
      aspectRatio: '16:9',
      phase,
      timeSec: 0,
      totalSec: 2,
      width: 1920,
      height: 1080,
      cameraPreset: 'static_tilt',
    });

    expect(pos.screenY).toBe(0.78);
    expect(pos.screenX).toBeGreaterThanOrEqual(0.05);
    expect(pos.screenX).toBeLessThanOrEqual(0.95);
    expect(
      Math.hypot(pos.screenX - 0.5, pos.screenY - 0.25),
    ).toBeGreaterThanOrEqual(0.16);
  });

  it('clamps 16-char Japanese callout box within [0.03, 0.97] horizontally on 4:5 (1080x1350)', () => {
    const baseScenes = [makeSlide('s0')];
    const payload = makePayload(baseScenes);
    const phase = sharePayloadToNormalizedProject(payload).project.phases[0];
    const positions = new Map([['pLeft', { x: 10, y: 60 }]]);
    const text16 = '中盤の圧縮で縦パスを完全に遮断す';

    const callout: Ai25DCalloutPatch = {
      id: 'c-ja-16',
      lines: [text16],
      phase: 'structure',
      targetPlayerId: 'pLeft',
    };

    const width = 1080;
    const height = 1350;
    const layout = resolvePitchLayout25D(width, height, '4:5');
    const box = estimateCalloutCardBox([text16], layout.uiScale, width);
    const halfWRatio = box.halfWidthPx / width;

    const pos = resolveCalloutScreenPosition({
      callout,
      playerPositions: positions,
      aspectRatio: '4:5',
      phase,
      timeSec: 0,
      totalSec: 2,
      width,
      height,
      cameraPreset: 'static_tilt',
    });

    expect(pos.screenX - halfWRatio).toBeGreaterThanOrEqual(0.03);
    expect(pos.screenX + halfWRatio).toBeLessThanOrEqual(0.97);
  });

  it('centers callouts horizontally (screenX === 0.5) regardless of left or right target', () => {
    const baseScenes = [makeSlide('s0')];
    const payload = makePayload(baseScenes);
    const phase = sharePayloadToNormalizedProject(payload).project.phases[0];
    const positions = new Map([
      ['pLeft', { x: 15, y: 60 }],
      ['pRight', { x: 85, y: 60 }],
    ]);

    for (const targetPlayerId of ['pLeft', 'pRight']) {
      const pos = resolveCalloutScreenPosition({
        callout: {
          id: `c-${targetPlayerId}`,
          lines: ['Centered label'],
          phase: 'structure',
          targetPlayerId,
        },
        playerPositions: positions,
        aspectRatio: '16:9',
        phase,
        timeSec: 0,
        totalSec: 2,
        width: 1920,
        height: 1080,
        cameraPreset: 'static_tilt',
      });
      expect(pos.screenX).toBe(0.5);
      expect(pos.screenY).toBe(0.18);
    }
  });
});

describe('expandBeatsToScenes & computeBeatPreviewFrames', () => {
  it('expands 3 slides into 6 beats with no sentinel and produces monotonic hold-center frames', () => {
    const baseScenes = [
      makeSlide('s0', 0, 1000, 500),
      makeSlide('s1', 8, 1200, 600),
      makeSlide('s2', 16, 1000, 700),
    ];
    const originalSnapshot = structuredClone(baseScenes);

    const beats: readonly Ai25DBeatPatch[] = [
      { beatId: '0a', sourceSlideIndex: 0, mode: 'hold' },
      { beatId: '0b', sourceSlideIndex: 0, mode: 'hold' },
      { beatId: '1a', sourceSlideIndex: 1, mode: 'move' },
      { beatId: '1b', sourceSlideIndex: 1, mode: 'hold' },
      { beatId: '2a', sourceSlideIndex: 2, mode: 'move' },
      { beatId: '2b', sourceSlideIndex: 2, mode: 'hold' },
    ];

    const { scenes, beatMeta } = expandBeatsToScenes(baseScenes, beats);

    expect(baseScenes).toEqual(originalSnapshot);
    expect(scenes).toHaveLength(6);
    expect(beatMeta).toHaveLength(6);

    const ids = new Set(scenes.map((s) => s.id));
    expect(ids.size).toBe(6);

    for (const s of scenes) {
      expect(s.arrows).toEqual([]);
      expect(s.zones).toEqual([]);
      expect(s.callouts).toEqual([]);
      expect(s.id).not.toContain('end_hold');
    }

    expect(scenes[0].transitionDurationMs).toBe(0);
    expect(scenes[0].pauseMs).toBe(1800);
    expect(scenes[2].transitionDurationMs).toBe(1200);

    const manifest = computeBeatPreviewFrames(makePayload(scenes), beatMeta);
    expect(manifest.beats).toHaveLength(6);
    expect(manifest.beats[0].frame).toBeGreaterThan(0);
    expect(manifest.beats[0].timeSec).toBeCloseTo(0.9, 1);

    for (let i = 0; i < manifest.beats.length; i++) {
      const entry = manifest.beats[i];
      expect(entry.frame).toBeGreaterThanOrEqual(0);
      expect(entry.frame).toBeLessThan(manifest.durationInFrames);
      if (i > 0) {
        expect(entry.timeSec).toBeGreaterThan(manifest.beats[i - 1].timeSec);
      }
    }
  });

  it('propagates preMoveMs only for move beats and samples preview frames at post-move pause center', () => {
    const baseScenes = [
      makeSlide('s0', 0, 0, 500),
      makeSlide('s1', 10, 1000, 800),
    ];
    const beats: readonly Ai25DBeatPatch[] = [
      {
        beatId: 'b0',
        sourceSlideIndex: 0,
        mode: 'hold',
        preMoveMs: 550,
        pauseMs: 500,
      },
      {
        beatId: 'b1',
        sourceSlideIndex: 1,
        mode: 'move',
        preMoveMs: 600,
        transitionDurationMs: 1000,
        pauseMs: 800,
      },
      { beatId: 'b2', sourceSlideIndex: 1, mode: 'move', preMoveMs: 0 },
      { beatId: 'b3', sourceSlideIndex: 1, mode: 'move' },
    ];

    const { scenes, beatMeta } = expandBeatsToScenes(baseScenes, beats);

    expect(scenes[0].preMoveMs).toBeUndefined();
    expect(scenes[1].preMoveMs).toBe(600);
    expect(scenes[2].preMoveMs).toBeUndefined();
    expect(scenes[3].preMoveMs).toBeUndefined();

    const manifest = computeBeatPreviewFrames(makePayload(scenes), beatMeta);
    // b0: start=0, pause=500 -> b1: start=500, preMove=600, move=1000, pause=800 -> center = 500 + 600 + 1000 + 400 = 2500ms
    expect(manifest.beats[1].timeSec).toBeCloseTo(2.5, 1);
  });
});
