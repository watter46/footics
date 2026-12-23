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
      zoneType: 'pressing',
    });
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
      existingLine,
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
});
