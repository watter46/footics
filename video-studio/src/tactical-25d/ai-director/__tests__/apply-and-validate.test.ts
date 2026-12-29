import { describe, expect, it } from 'vitest';
import {
  sharePayloadToNormalizedProject,
  type TacticalExportSharePayload,
} from '@/lib/tactical/export/share-payload';
import type { ConnectLine } from '@/lib/types/tactical/effect-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import {
  pitchLocalToScreenNorm,
  screenNormToPitchLocal,
} from '../../projection';
import { evaluate25DFrame } from '../../timeline-25d';
import { applyAndValidateAi25DPatch } from '../apply-and-validate';

function createBasePayload(
  aspectRatio: AspectRatio = '4:5',
  overrides?: Partial<TacticalExportSharePayload>,
): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    title: 'Test Match Analysis',
    orientation: aspectRatio === '16:9' ? 'horizontal' : 'vertical',
    teamVisibility: 'both',
    photos: { p1: 'data:image/png;base64,AAAA' },
    resolution: '1080p',
    exportFps: 60,
    aspectRatio,
    boundaryBox: { x: 10, y: 10, width: 80, height: 80, enabled: true },
    scenes: [
      {
        id: 'slide-1',
        index: 0,
        label: 'Build-up',
        transitionDurationMs: 1000,
        pauseMs: 500,
        ball: { x: 50, y: 50, visible: true },
        players: [
          {
            id: 'p1',
            team: 'home',
            area: 'pitch',
            x: 35,
            y: 60,
            name: 'Palmer',
            shirtNo: '20',
          },
          {
            id: 'p2',
            team: 'home',
            area: 'pitch',
            x: 65,
            y: 55,
            name: 'Jackson',
            shirtNo: '15',
          },
          {
            id: 'a1',
            team: 'away',
            area: 'pitch',
            x: 37,
            y: 58,
            name: 'Opp',
            shirtNo: '6',
          },
        ],
        arrows: [],
        zones: [],
        texts: [],
      },
    ],
    ...overrides,
  };
}

describe('pitchLocalToScreenNorm round-trip', () => {
  it('round-trips accurately across 4:5, 9:16, 16:9, and 1:1', () => {
    const ratios: AspectRatio[] = ['4:5', '9:16', '16:9', '1:1'];
    const samplePoints = [
      { x: 0, y: 0 },
      { x: 50, y: 50 },
      { x: 25.5, y: 78.2 },
      { x: 98, y: 12 },
    ];

    for (const ratio of ratios) {
      for (const pt of samplePoints) {
        const screen = pitchLocalToScreenNorm(pt, ratio);
        const back = screenNormToPitchLocal(screen, ratio);
        expect(Math.abs(back.x - pt.x)).toBeLessThan(1e-6);
        expect(Math.abs(back.y - pt.y)).toBeLessThan(1e-6);
      }
    }
  });
});

describe('applyAndValidateAi25DPatch', () => {
  it('applies a valid patch, clears boundaryBox, preserves base data, and converts man_mark', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: false,
      brand: { prefix: 'wa', rest: 'ta', visible: true },
      slides: [
        {
          slideIndex: 0,
          focusPlayerIds: ['p1'],
          connectLines: [{ fromPlayerId: 'p1', toPlayerId: 'p2' }],
          callouts: [
            {
              id: 'c1',
              lines: ['High press trap'],
              phase: 'trigger',
              screenX: 0.5,
              screenY: 0.25,
              targetPlayerId: 'p1',
              targetRing: true,
            },
          ],
          arrows: [
            {
              id: 'arr-mm',
              kind: 'man_mark',
              sourcePlayerId: 'a1',
              targetPlayerId: 'p1',
              points: [
                { x: 30, y: 40 },
                { x: 45, y: 55 },
              ],
            },
            {
              id: 'arr-pass',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              points: [
                { x: 35, y: 60 },
                { x: 65, y: 55 },
              ],
            },
          ],
          zones: [
            {
              id: 'z-block',
              kind: 'block',
              x: 50,
              y: 45,
              width: 30,
              height: 20,
              label: 'Mid block',
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.payload).toBeDefined();
    if (!result.payload) return;

    const payload = result.payload;
    expect(payload.videoPreset?.renderMode).toBe('tactical_25d');
    expect(payload.boundaryBox).toBeNull();
    expect(payload.photos).toEqual(base.photos);
    expect(() => sharePayloadToNormalizedProject(payload)).not.toThrow();

    const outScene = payload.scenes[0] as {
      players: Array<{
        id: string;
        x: number;
        y: number;
        focus?: { enabled: boolean };
        connectLines?: ConnectLine[];
      }>;
      ball: { x: number; y: number; visible: boolean };
      arrows: Array<{
        id: string;
        arrowType: string;
        startMarker: string;
        endMarker: string;
      }>;
      zones: Array<{ id: string; shapeType: string; zoneType: string }>;
    };
    expect(outScene.ball).toEqual({ x: 50, y: 50, visible: true });
    expect(outScene.players[0].x).toBe(35);
    expect(outScene.players[0].y).toBe(60);
    expect(outScene.players[0].focus).toEqual({ enabled: true });
    expect(outScene.players[0].connectLines).toEqual([
      {
        id: 'ai-cl-p1-p2',
        toPlayerId: 'p2',
        lineStyle: 'solid',
        color: '#ffffff',
        strokeWidth: 3.5,
        visible: true,
      },
    ]);

    const mmArrow = outScene.arrows.find((a) => a.id === 'arr-mm');
    expect(mmArrow).toMatchObject({
      arrowType: 'defend',
      startMarker: 'dot',
      endMarker: 'dot',
    });

    const passArrow = outScene.arrows.find((a) => a.id === 'arr-pass');
    expect(passArrow).toMatchObject({
      arrowType: 'pass',
      endMarker: 'arrow',
    });

    expect(outScene.zones[0]).toMatchObject({
      id: 'z-block',
      shapeType: 'rect',
      zoneType: 'buildup',
    });

    const bundle = sharePayloadToNormalizedProject(payload);
    const phase = bundle.project.phases[0];
    const frameState = evaluate25DFrame({
      phase,
      timeSec: 0.5,
      totalSec: 1.5,
      cameraPreset: 'auto_cinematic',
      width: 1080,
      height: 1350,
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(frameState.blockBoxes.length).toBeGreaterThanOrEqual(1);
  });

  it('rejects unknown playerId and out-of-bounds pitch coordinates', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      slides: [
        {
          slideIndex: 0,
          callouts: [
            {
              id: 'c-bad',
              lines: ['Invalid'],
              phase: 'structure',
              screenX: 0.5,
              screenY: 0.25,
              targetPlayerId: 'non-existent',
              targetPitch: { x: 105, y: 50 },
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('non-existent'))).toBe(true);
    expect(result.errors.some((e) => e.includes('105'))).toBe(true);
  });

  it('succeeds and returns pinWarnings array when players are close together', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-close',
          index: 0,
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 50, y: 50, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 50, y: 50 },
            { id: 'p2', team: 'away', area: 'pitch', x: 50.2, y: 50.2 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      slides: [{ slideIndex: 0 }],
    });

    expect(result.ok).toBe(true);
    expect(Array.isArray(result.pinWarnings)).toBe(true);
    expect(result.pinWarnings.length).toBeGreaterThan(0);
  });

  it('preserves existing ConnectLine objects and deduplicates by toPlayerId', () => {
    const existingLine: ConnectLine = {
      id: 'existing-cl-1',
      toPlayerId: 'p2',
      lineStyle: 'dashed',
      color: '#00ff00',
      strokeWidth: 4,
      visible: true,
    };
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-existing-cl',
          index: 0,
          label: 'Build-up',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 50, y: 50, visible: true },
          players: [
            {
              id: 'p1',
              team: 'home',
              area: 'pitch',
              x: 35,
              y: 60,
              name: 'Palmer',
              shirtNo: '20',
              connectLines: [existingLine],
            },
            {
              id: 'p2',
              team: 'home',
              area: 'pitch',
              x: 65,
              y: 55,
              name: 'Jackson',
              shirtNo: '15',
            },
            {
              id: 'a1',
              team: 'away',
              area: 'pitch',
              x: 50,
              y: 45,
              name: 'Opp',
              shirtNo: '6',
            },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      slides: [
        {
          slideIndex: 0,
          connectLines: [
            { fromPlayerId: 'p1', toPlayerId: 'p2' },
            { fromPlayerId: 'p1', toPlayerId: 'a1' },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.payload).toBeDefined();
    if (!result.payload) return;

    const payload = result.payload;
    expect(() => sharePayloadToNormalizedProject(payload)).not.toThrow();

    const outScene = payload.scenes[0] as {
      players: Array<{
        id: string;
        connectLines?: ConnectLine[];
      }>;
    };
    expect(outScene.players[0].connectLines).toEqual([
      {
        ...existingLine,
        glowBlur: 50,
        glowOpacity: 1,
      },
      {
        id: 'ai-cl-p1-a1',
        toPlayerId: 'a1',
        lineStyle: 'solid',
        color: '#ffffff',
        strokeWidth: 3.5,
        visible: true,
      },
    ]);
  });

  it('expands 3 slides into 5 beats with end sentinel, preserving coordinates and clearing manual arrows', () => {
    const makeScene = (id: string, index: number, p1x: number) => ({
      id,
      index,
      label: `Slide ${index}`,
      transitionDurationMs: 1000,
      pauseMs: 600,
      ball: { x: 50 + index, y: 50, visible: true },
      players: [
        { id: 'p1', team: 'home', area: 'pitch', x: p1x, y: 60, name: 'P1' },
        { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 55, name: 'P2' },
      ],
      arrows: [
        {
          id: `manual-arr-${index}`,
          annotationType: 'arrow',
          arrowType: 'pass',
          curveType: 'straight',
          points: [
            { x: p1x, y: 60 },
            { x: 65, y: 55 },
          ],
          color: '#FFFFFF',
          strokeWidth: 3,
          dashArray: [],
          startMarker: 'none',
          endMarker: 'arrow',
        },
      ],
      zones: [],
      texts: [],
    });

    const base = createBasePayload('4:5', {
      scenes: [
        makeScene('s0', 0, 35),
        makeScene('s1', 1, 42),
        makeScene('s2', 2, 50),
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      beats: [
        { beatId: '0a', sourceSlideIndex: 0, mode: 'hold' },
        { beatId: '0b', sourceSlideIndex: 0, mode: 'hold' },
        { beatId: '1a', sourceSlideIndex: 1, mode: 'move' },
        { beatId: '2a', sourceSlideIndex: 2, mode: 'move' },
        { beatId: '2b', sourceSlideIndex: 2, mode: 'hold' },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.beatMeta).toHaveLength(5);
    expect(result.payload?.scenes).toHaveLength(6);

    const s0a = result.payload?.scenes[0] as {
      transitionDurationMs?: number;
      pauseMs?: number;
      arrows?: unknown[];
      players: Array<{ id: string; x: number; y: number }>;
      ball: { x: number; y: number };
    };
    expect(s0a.transitionDurationMs).toBe(0);
    expect(s0a.pauseMs).toBe(1800);
    expect(s0a.arrows).toEqual([]);
    expect(s0a.players[0]).toMatchObject({ id: 'p1', x: 35, y: 60 });
    expect(s0a.ball).toMatchObject({ x: 50, y: 50 });

    const s1a = result.payload?.scenes[2] as {
      players: Array<{ id: string; x: number; y: number }>;
    };
    expect(s1a.players[0]).toMatchObject({ id: 'p1', x: 42, y: 60 });

    const sentinel = result.payload?.scenes[5] as { id?: string };
    expect(sentinel.id).toContain('end_hold');
  });

  it('rejects non-monotonic sourceSlideIndex and duplicate beatId', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 's0',
          index: 0,
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 50, y: 50, visible: true },
          players: [{ id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60 }],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 's1',
          index: 1,
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 55, y: 50, visible: true },
          players: [{ id: 'p1', team: 'home', area: 'pitch', x: 40, y: 60 }],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 's2',
          index: 2,
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 60, y: 50, visible: true },
          players: [{ id: 'p1', team: 'home', area: 'pitch', x: 45, y: 60 }],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const regressive = applyAndValidateAi25DPatch(base, {
      beats: [
        { beatId: 'b0', sourceSlideIndex: 0, mode: 'hold' },
        { beatId: 'b2', sourceSlideIndex: 2, mode: 'move' },
        { beatId: 'b1', sourceSlideIndex: 1, mode: 'move' },
      ],
    });
    expect(regressive.ok).toBe(false);
    expect(regressive.errors.some((e) => e.includes('monotonic'))).toBe(true);

    const duplicated = applyAndValidateAi25DPatch(base, {
      beats: [
        { beatId: 'dup', sourceSlideIndex: 0, mode: 'hold' },
        { beatId: 'dup', sourceSlideIndex: 1, mode: 'move' },
      ],
    });
    expect(duplicated.ok).toBe(false);
    expect(duplicated.errors.some((e) => e.includes('duplicate'))).toBe(true);
  });

  it('auto-resolves omitted arrow points and callout coordinates and enforces density caps', () => {
    const base = createBasePayload('4:5');

    const okResult = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          arrows: [
            {
              id: 'arr-auto',
              kind: 'pass',
              curveType: 'curved',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
            },
          ],
          callouts: [
            {
              id: 'cal-auto',
              lines: ['Switch play'],
              phase: 'structure',
              targetPlayerId: 'p1',
            },
          ],
        },
      ],
    });

    expect(okResult.ok).toBe(true);
    const outScene = okResult.payload?.scenes[0] as {
      arrows: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
      callouts: Array<{ id: string; screenX: number; screenY: number }>;
    };
    expect(outScene.arrows[0].id).toBe('arr-auto');
    expect(outScene.arrows[0].points).toHaveLength(3);
    expect(outScene.callouts[0].id).toBe('cal-auto');
    expect(outScene.callouts[0].screenX).toBeGreaterThanOrEqual(0.05);
    expect(outScene.callouts[0].screenY).toBeGreaterThanOrEqual(0.08);

    const tooManyArrows = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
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
    });
    expect(tooManyArrows.ok).toBe(false);

    const tooManyCallouts = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          callouts: [
            { id: 'c1', lines: ['One'], phase: 'structure' },
            { id: 'c2', lines: ['Two'], phase: 'trigger' },
          ],
        },
      ],
    });
    expect(tooManyCallouts.ok).toBe(false);

    const tooManyZones = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          zones: [
            { id: 'z1', kind: 'block', x: 50, y: 50, width: 20, height: 15 },
            { id: 'z2', kind: 'space', x: 30, y: 30, width: 15, height: 15 },
            { id: 'z3', kind: 'danger', x: 70, y: 70, width: 15, height: 15 },
          ],
        },
      ],
    });
    expect(tooManyZones.ok).toBe(false);
  });

  it('inherits ball trajectory controlPoint and sets curveType to arc when inheritTrajectory is true', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-traj',
          index: 0,
          label: 'Lofted pass',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: {
            x: 35,
            y: 60,
            visible: true,
            trajectory: {
              type: 'custom',
              controlPoint: { x: 55, y: 35 },
              lofted: true,
            },
          },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60, name: 'P1' },
            { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 55, name: 'P2' },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      slides: [
        {
          slideIndex: 0,
          arrows: [
            {
              id: 'arr-inherit',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              inheritTrajectory: true,
              points: [
                { x: 35, y: 60 },
                { x: 65, y: 55 },
              ],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const outScene = result.payload?.scenes[0] as {
      arrows: Array<{
        id: string;
        curveType: string;
        controlPoint?: { x: number; y: number };
      }>;
    };
    const arrow = outScene.arrows.find((a) => a.id === 'arr-inherit');
    expect(arrow).toBeDefined();
    expect(arrow?.curveType).toBe('arc');
    expect(arrow?.controlPoint).toEqual({ x: 55, y: 35 });
  });

  it('auto-expands beat camera specs into monotonically increasing overlayOverrides.camera keyframes', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 's0',
          index: 0,
          label: 'Opening',
          transitionDurationMs: 1000,
          pauseMs: 600,
          ball: { x: 50, y: 50, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 30, y: 60, name: 'P1' },
            { id: 'p2', team: 'home', area: 'pitch', x: 70, y: 40, name: 'P2' },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 's1',
          index: 1,
          label: 'Left attack',
          transitionDurationMs: 1000,
          pauseMs: 600,
          ball: { x: 25, y: 40, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 22, y: 40, name: 'P1' },
            { id: 'p2', team: 'home', area: 'pitch', x: 80, y: 35, name: 'P2' },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 600,
          camera: { zoom: 0.95 },
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          transitionDurationMs: 1000,
          pauseMs: 500,
          camera: { zoom: 1.35, focusPitch: { x: 22, y: 40 } },
        },
        {
          beatId: 'b2',
          sourceSlideIndex: 1,
          mode: 'hold',
          pauseMs: 500,
          camera: { zoom: 1.25, focusPitch: { x: 80, y: 35 } },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const cam = result.payload?.overlayOverrides?.camera;
    expect(cam).toBeDefined();
    expect(cam && cam.length).toBeGreaterThanOrEqual(4);
    if (!cam) return;

    for (let i = 1; i < cam.length; i++) {
      expect(cam[i].timeSec).toBeGreaterThan(cam[i - 1].timeSec);
    }

    // Beat 0 zoom 0.95 -> scale 0.98 * 0.95 = 0.931
    expect(cam[0].scale).toBeCloseTo(0.98 * 0.95, 4);
    expect(cam[0].tx).toBeCloseTo(0, 4);

    // Beat 1 zoom 1.35 left side -> positive tx shift
    const beat1Kf = cam.find((kf) => Math.abs(kf.scale - 0.98 * 1.35) < 1e-3);
    expect(beat1Kf).toBeDefined();
    expect(beat1Kf && beat1Kf.tx).toBeGreaterThan(0);

    // Beat 2 zoom 1.25 right side -> negative tx shift
    const beat2Kf = cam.find((kf) => Math.abs(kf.scale - 0.98 * 1.25) < 1e-3);
    expect(beat2Kf).toBeDefined();
    expect(beat2Kf && beat2Kf.tx).toBeLessThan(0);
  });

  it('wires top-level focusBadgeMode and per-beat showFocusBadge/focusBadgeMode into overlayOverrides', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-a',
          index: 0,
          label: 'Phase 1',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 50, y: 50, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60 },
            { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 55 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 'slide-b',
          index: 1,
          label: 'Phase 2',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 55, y: 45, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 40, y: 52 },
            { id: 'p2', team: 'home', area: 'pitch', x: 68, y: 48 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      focusBadgeMode: 'number_and_name',
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
          showFocusBadge: false,
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          transitionDurationMs: 1000,
          pauseMs: 500,
          focusBadgeMode: 'shirtNo',
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const payload = result.payload;
    expect(payload).toBeDefined();
    if (!payload) return;

    const beat0SceneId = String(payload.scenes[0].id);
    const beat1SceneId = String(payload.scenes[1].id);
    expect(payload.overlayOverrides?.focusBadgeMode).toBe('number_and_name');
    expect(
      payload.overlayOverrides?.slideOverrides?.[beat0SceneId]?.showFocusBadge,
    ).toBe(false);
    expect(
      payload.overlayOverrides?.slideOverrides?.[beat1SceneId]?.focusBadgeMode,
    ).toBe('shirtNo');
  });

  it('leaves slideOverrides undefined when patch does not specify showFocusBadge or focusBadgeMode', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      slides: [{ slideIndex: 0 }],
    });

    expect(result.ok).toBe(true);
    expect(result.payload?.overlayOverrides?.slideOverrides).toBeUndefined();
  });

  it('expands introFrom, introDurationMs, and subtle_orbit drift on beat 0', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1800,
          camera: {
            zoom: 1.0,
            tilt: 43,
            yaw: 0,
            introFrom: { zoom: 1.15, tilt: 54, yaw: -12 },
            introDurationMs: 700,
            drift: 'subtle_orbit',
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const cam = result.payload?.overlayOverrides?.camera;
    expect(cam).toBeDefined();
    expect(cam?.length).toBe(3);
    if (!cam) return;

    expect(cam[0].timeSec).toBeCloseTo(0, 4);
    expect(cam[0].rotateX).toBeCloseTo(54, 4);
    expect(cam[0].rotateZ).toBeCloseTo(-12, 4);

    expect(cam[1].timeSec).toBeCloseTo(0.7, 4);
    expect(cam[1].rotateX).toBeCloseTo(43, 4);
    expect(cam[1].rotateZ).toBeCloseTo(0, 4);

    expect(cam[2].timeSec).toBeCloseTo(1.8, 4);
    expect(cam[2].rotateX).toBeCloseTo(43, 4);
    expect(cam[2].rotateZ).toBeCloseTo(2.5, 4);
  });

  it('clamps introEndSec to beat endSec when pauseMs < introDurationMs', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
          camera: {
            zoom: 1.0,
            tilt: 43,
            yaw: 0,
            introFrom: { zoom: 1.15, tilt: 54, yaw: -12 },
            introDurationMs: 700,
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    const cam = result.payload?.overlayOverrides?.camera;
    expect(cam).toBeDefined();
    expect(cam?.length).toBe(2);
    if (!cam) return;

    expect(cam[0].timeSec).toBeCloseTo(0, 4);
    expect(cam[1].timeSec).toBeCloseTo(0.5, 4);
    expect(cam[1].timeSec).toBeGreaterThan(cam[0].timeSec);
  });

  it('supports tilt: 0 and slow_push drift on beat 1', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-a',
          index: 0,
          label: 'Phase 1',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 50, y: 50, visible: true },
          players: [{ id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60 }],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 'slide-b',
          index: 1,
          label: 'Phase 2',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 55, y: 45, visible: true },
          players: [{ id: 'p1', team: 'home', area: 'pitch', x: 40, y: 52 }],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
          camera: { zoom: 1.0, tilt: 43, yaw: 0 },
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          transitionDurationMs: 1000,
          pauseMs: 1000,
          camera: { tilt: 0, drift: 'slow_push', zoom: 1.0 },
        },
      ],
    });

    expect(result.ok).toBe(true);
    const cam = result.payload?.overlayOverrides?.camera;
    expect(cam).toBeDefined();
    if (!cam) return;

    const beat1End = cam[cam.length - 1];
    expect(beat1End.rotateX).toBe(0);
    expect(beat1End.scale).toBeCloseTo(0.98 * 1.03, 4);
  });

  it('preserves explicit overlayOverrides.camera over beat camera introFrom', () => {
    const base = createBasePayload('4:5');
    const explicitCamera = [
      { timeSec: 0, scale: 1.2, tx: 10, ty: -5, rotateX: 30, rotateZ: 4 },
      { timeSec: 1.5, scale: 1.0, tx: 0, ty: 0, rotateX: 43, rotateZ: 0 },
    ];
    const result = applyAndValidateAi25DPatch(base, {
      overlayOverrides: { camera: explicitCamera },
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1500,
          camera: {
            zoom: 1.0,
            tilt: 43,
            yaw: 0,
            introFrom: { zoom: 1.15, tilt: 54, yaw: -12 },
            introDurationMs: 700,
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.payload?.overlayOverrides?.camera).toEqual(explicitCamera);
  });

  it('wires top-level and per-beat dimOthersOpacity into overlayOverrides', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      dimOthersOpacity: 0.35,
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
          dimOthersOpacity: 0.5,
        },
      ],
    });

    expect(result.ok).toBe(true);
    const beat0SceneId = String(result.payload?.scenes[0].id);
    expect(result.payload?.overlayOverrides?.dimOthersOpacity).toBe(0.35);
    expect(
      result.payload?.overlayOverrides?.slideOverrides?.[beat0SceneId]
        ?.dimOthersOpacity,
    ).toBe(0.5);
  });

  it('auto-inherits lofted: true for pass arrows when ball trajectory is lofted and respects explicit lofted: false', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-lofted',
          index: 0,
          label: 'Lofted Pass',
          transitionDurationMs: 1200,
          pauseMs: 600,
          ball: {
            x: 50,
            y: 50,
            visible: true,
            trajectory: {
              curveHeight: 40,
              lofted: true,
            },
          },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60 },
            { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 55 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      slides: [
        {
          slideIndex: 0,
          arrows: [
            {
              id: 'arr-pass-auto',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              points: [
                { x: 35, y: 60 },
                { x: 65, y: 55 },
              ],
            },
            {
              id: 'arr-pass-flat',
              kind: 'pass',
              lofted: false,
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              points: [
                { x: 35, y: 60 },
                { x: 65, y: 55 },
              ],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    const outScene = result.payload?.scenes[0] as {
      arrows: Array<{ id: string; color?: string; lofted?: boolean }>;
    };
    const autoArrow = outScene.arrows.find((a) => a.id === 'arr-pass-auto');
    const flatArrow = outScene.arrows.find((a) => a.id === 'arr-pass-flat');
    expect(autoArrow?.lofted).toBe(true);
    expect(autoArrow?.color).toBe('#F8FAFC');
    expect(flatArrow?.lofted).toBe(false);
  });

  it('expands drawWithMotion and hideAfterMove into arrowTimings and preserves explicit overrides', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-a',
          index: 0,
          label: 'Hold',
          transitionDurationMs: 1000,
          pauseMs: 1800,
          ball: { x: 40, y: 60, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60 },
            { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 55 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 'slide-b',
          index: 1,
          label: 'Move',
          transitionDurationMs: 1200,
          pauseMs: 1400,
          ball: { x: 65, y: 55, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60 },
            { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 55 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const explicitTiming = { startSec: 2.0, endSec: 4.0, drawDurationSec: 0.5 };
    const result = applyAndValidateAi25DPatch(base, {
      overlayOverrides: {
        arrowTimings: {
          'arr-explicit': explicitTiming,
        },
      },
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1800,
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          transitionDurationMs: 1200,
          pauseMs: 1400,
          arrows: [
            {
              id: 'arr-auto',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              drawWithMotion: true,
              hideAfterMove: true,
              points: [
                { x: 35, y: 60 },
                { x: 65, y: 55 },
              ],
            },
            {
              id: 'arr-explicit',
              kind: 'move',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              drawWithMotion: true,
              hideAfterMove: true,
              points: [
                { x: 35, y: 60 },
                { x: 65, y: 55 },
              ],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    const arrowTimings = result.payload?.overlayOverrides?.arrowTimings;
    expect(arrowTimings?.['arr-auto']).toEqual({
      startSec: 1.8,
      endSec: 3.3,
      drawDurationSec: 1.2,
    });
    expect(arrowTimings?.['arr-explicit']).toEqual(explicitTiming);
  });

  it('wires patch.showProgressBar into overlayOverrides and preserves existing value when omitted', () => {
    const base = createBasePayload('4:5', {
      overlayOverrides: { showProgressBar: false },
    });

    const explicitFalse = applyAndValidateAi25DPatch(createBasePayload('4:5'), {
      showProgressBar: false,
      slides: [{ slideIndex: 0 }],
    });
    expect(explicitFalse.ok).toBe(true);
    expect(explicitFalse.payload?.overlayOverrides?.showProgressBar).toBe(
      false,
    );

    const preserved = applyAndValidateAi25DPatch(base, {
      slides: [{ slideIndex: 0 }],
    });
    expect(preserved.ok).toBe(true);
    expect(preserved.payload?.overlayOverrides?.showProgressBar).toBe(false);
  });

  it('wires top-level and per-beat focusBadgeBehavior into overlayOverrides and slideOverrides', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-a',
          index: 0,
          label: 'Phase 1',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 50, y: 50, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 35, y: 60 },
            { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 55 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 'slide-b',
          index: 1,
          label: 'Phase 2',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 55, y: 45, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 40, y: 52 },
            { id: 'p2', team: 'home', area: 'pitch', x: 68, y: 48 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      focusBadgeBehavior: 'dim_during_move',
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
          focusBadgeBehavior: 'hide_during_move',
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          transitionDurationMs: 1000,
          pauseMs: 500,
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const payload = result.payload;
    expect(payload).toBeDefined();
    if (!payload) return;

    const beat0SceneId = String(payload.scenes[0].id);
    const beat1SceneId = String(payload.scenes[1].id);
    expect(payload.overlayOverrides?.focusBadgeBehavior).toBe(
      'dim_during_move',
    );
    expect(
      payload.overlayOverrides?.slideOverrides?.[beat0SceneId]
        ?.focusBadgeBehavior,
    ).toBe('hide_during_move');
    expect(
      payload.overlayOverrides?.slideOverrides?.[beat1SceneId],
    ).toBeUndefined();
  });

  it('keeps backward compatibility when focusBadgeBehavior is omitted and rejects invalid enum', () => {
    const base = createBasePayload('4:5');

    const omitted = applyAndValidateAi25DPatch(base, {
      slides: [{ slideIndex: 0 }],
    });
    expect(omitted.ok).toBe(true);
    expect(
      omitted.payload?.overlayOverrides?.focusBadgeBehavior,
    ).toBeUndefined();

    const invalid = applyAndValidateAi25DPatch(base, {
      focusBadgeBehavior: 'blink' as never,
      slides: [{ slideIndex: 0 }],
    });
    expect(invalid.ok).toBe(false);
  });

  it('expands preMoveMs arrow timings with flowDash/hideOnMoveStart and leads camera transition', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        {
          id: 'slide-0',
          index: 0,
          label: 'Start',
          transitionDurationMs: 0,
          pauseMs: 500,
          ball: { x: 50, y: 50, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 30, y: 60 },
            { id: 'p2', team: 'home', area: 'pitch', x: 60, y: 55 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 'slide-1',
          index: 1,
          label: 'Move',
          transitionDurationMs: 1000,
          pauseMs: 500,
          ball: { x: 55, y: 45, visible: true },
          players: [
            { id: 'p1', team: 'home', area: 'pitch', x: 35, y: 50 },
            { id: 'p2', team: 'home', area: 'pitch', x: 65, y: 45 },
          ],
          arrows: [],
          zones: [],
          texts: [],
        },
      ],
    });

    const result = applyAndValidateAi25DPatch(base, {
      motionTrail: 'moving',
      motionTrailFadeAfterMove: true,
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          transitionDurationMs: 0,
          pauseMs: 500,
          camera: { zoom: 1.0, yaw: 0, pitchDeg: 10 },
          arrows: [
            {
              id: 'arr-hold',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              points: [
                { x: 30, y: 60 },
                { x: 60, y: 55 },
              ],
              flowDash: true,
              hideOnMoveStart: true,
            },
          ],
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          preMoveMs: 600,
          transitionDurationMs: 1000,
          pauseMs: 500,
          motionTrail: 'focus',
          motionTrailFadeAfterMove: false,
          camera: { zoom: 1.3, yaw: 5, pitchDeg: 15 },
          arrows: [
            {
              id: 'arr-premove',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              points: [
                { x: 35, y: 50 },
                { x: 65, y: 45 },
              ],
              flowDash: true,
              flowDashSpeedPxPerSec: 60,
              hideOnMoveStart: true,
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const payload = result.payload;
    expect(payload).toBeDefined();
    if (!payload) return;

    // beat 0: 0..0.5s, beat 1: start=0.5s, preMove=0.6s (moveStart=1.1s), move=1.0s (moveEnd=2.1s), end=2.6s
    const arrPreMove = payload.overlayOverrides?.arrowTimings?.['arr-premove'];
    expect(arrPreMove).toMatchObject({
      startSec: 0.5,
      endSec: 1.25,
      fadeOutSec: 0.15,
      flowDash: true,
      flowDashSpeedPxPerSec: 60,
      hideOnMoveStart: true,
    });

    // hold beat with hideOnMoveStart falls back safely to segEndSec (0.5s)
    const arrHold = payload.overlayOverrides?.arrowTimings?.['arr-hold'];
    expect(arrHold?.startSec).toBe(0);
    expect(arrHold?.endSec).toBe(0.5);
    expect(arrHold?.flowDash).toBe(true);
    expect(arrHold?.hideOnMoveStart).toBeUndefined();

    // camera leads from beat 1 start (0.5s) to moveEndSec (2.1s)
    const camera = payload.overlayOverrides?.camera ?? [];
    expect(camera.some((kf) => Math.abs(kf.timeSec - 2.1) < 1e-6)).toBe(true);

    // motionTrail overrides reflected at top-level and slideOverrides
    expect(payload.overlayOverrides?.motionTrail).toBe('moving');
    expect(payload.overlayOverrides?.motionTrailFadeAfterMove).toBe(true);
    const beat1SceneId = String(payload.scenes[1].id);
    expect(
      payload.overlayOverrides?.slideOverrides?.[beat1SceneId]?.motionTrail,
    ).toBe('focus');
    expect(
      payload.overlayOverrides?.slideOverrides?.[beat1SceneId]
        ?.motionTrailFadeAfterMove,
    ).toBe(false);
  });

  it('auto-adds 400ms ease-out camera transition on hold beat with significant camera delta', () => {
    const base = createBasePayload('4:5', {
      scenes: [
        ...createBasePayload('4:5').scenes,
        {
          ...createBasePayload('4:5').scenes[0],
          id: 'slide-2',
          index: 1,
          label: 'Overview',
        },
      ],
    });
    const result = applyAndValidateAi25DPatch(base, {
      version: 1,
      beats: [
        {
          beatId: '2a',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 800,
          camera: { zoom: 1.44, tilt: 46, yaw: 12 },
        },
        {
          beatId: '2b',
          sourceSlideIndex: 1,
          mode: 'hold',
          pauseMs: 1800,
          camera: { zoom: 0.98, tilt: 0, yaw: 0 },
        },
      ],
    });

    expect(result.ok).toBe(true);
    const camera = result.payload?.overlayOverrides?.camera ?? [];
    // beat 2a: 0..0.8s, beat 2b: 0.8..2.6s, auto transition: 0.8 + 0.4 = 1.2s
    const transKf = camera.find((kf) => Math.abs(kf.timeSec - 1.2) < 1e-6);
    expect(transKf).toBeDefined();
    expect(transKf?.easing).toBe('ease-out');
    expect(transKf?.rotateX).toBe(0);

    const endKf = camera.find((kf) => Math.abs(kf.timeSec - 2.6) < 1e-6);
    expect(endKf).toBeDefined();
    expect(endKf?.rotateX).toBe(0);
    expect(endKf?.scale).toBe(transKf?.scale);
  });

  it('uses explicit cameraTransitionMs for hold beat ease-out transition', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      version: 1,
      beats: [
        {
          beatId: '2a',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 800,
          camera: { zoom: 1.44, tilt: 46, yaw: 12 },
        },
        {
          beatId: '2b',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1800,
          cameraTransitionMs: 250,
          camera: { zoom: 0.98, tilt: 0, yaw: 0 },
        },
      ],
    });

    expect(result.ok).toBe(true);
    const camera = result.payload?.overlayOverrides?.camera ?? [];
    const transKf = camera.find((kf) => Math.abs(kf.timeSec - 1.05) < 1e-6);
    expect(transKf).toBeDefined();
    expect(transKf?.easing).toBe('ease-out');
  });

  it('suppresses auto hold camera transition when cameraTransitionMs is 0', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      version: 1,
      beats: [
        {
          beatId: '2a',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 800,
          camera: { zoom: 1.44, tilt: 46, yaw: 12 },
        },
        {
          beatId: '2b',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1800,
          cameraTransitionMs: 0,
          camera: { zoom: 0.98, tilt: 0, yaw: 0 },
        },
      ],
    });

    expect(result.ok).toBe(true);
    const camera = result.payload?.overlayOverrides?.camera ?? [];
    expect(camera.some((kf) => Math.abs(kf.timeSec - 1.2) < 1e-6)).toBe(false);
  });

  it('skips auto hold camera transition when camera delta is below threshold', () => {
    const base = createBasePayload('4:5');
    const result = applyAndValidateAi25DPatch(base, {
      version: 1,
      beats: [
        {
          beatId: '2a',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 800,
          camera: { zoom: 1.0, tilt: 43, yaw: 0 },
        },
        {
          beatId: '2b',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1800,
          camera: { zoom: 1.02, tilt: 44, yaw: 1 },
        },
      ],
    });

    expect(result.ok).toBe(true);
    const camera = result.payload?.overlayOverrides?.camera ?? [];
    expect(camera.some((kf) => Math.abs(kf.timeSec - 1.2) < 1e-6)).toBe(false);
  });

  it('passes labeledPlayerIds through slideOverrides and rejects unknown playerIds', () => {
    const base = createBasePayload('4:5');
    const okResult = applyAndValidateAi25DPatch(base, {
      version: 1,
      beats: [
        {
          beatId: 'b1',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1000,
          focusPlayerIds: ['p1', 'p2'],
          labeledPlayerIds: ['p1'],
        },
      ],
    });

    expect(okResult.ok).toBe(true);
    const sceneId = String(okResult.payload?.scenes[0].id);
    expect(
      okResult.payload?.overlayOverrides?.slideOverrides?.[sceneId]
        ?.labeledPlayerIds,
    ).toEqual(['p1']);

    const errResult = applyAndValidateAi25DPatch(base, {
      version: 1,
      beats: [
        {
          beatId: 'b1',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1000,
          labeledPlayerIds: ['unknown-player'],
        },
      ],
    });

    expect(errResult.ok).toBe(false);
    expect(errResult.errors.some((e) => e.includes('labeledPlayerIds'))).toBe(
      true,
    );
  });
});
