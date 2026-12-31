import { describe, expect, it } from 'vitest';
import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import { sharePayloadToNormalizedProject } from '@/lib/tactical/export/share-payload';
import { evaluate25DFrame } from '../../timeline-25d';
import { applyAndValidateAi25DPatch } from '../apply-and-validate';

function makeBasePayload(): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    title: 'v2.5 Camera & Callout Test',
    scenes: [
      {
        id: 'slide-1',
        index: 0,
        label: 'Shape',
        transitionDurationMs: 0,
        pauseMs: 1200,
        players: [
          {
            id: 'p1',
            team: 'home',
            name: 'Home 6',
            number: 6,
            position: { x: 30, y: 40 },
          },
          {
            id: 'p2',
            team: 'away',
            name: 'Away 10',
            number: 10,
            position: { x: 50, y: 60 },
          },
        ],
        ball: { position: { x: 30, y: 40 } },
        arrows: [],
        zones: [],
        callouts: [],
      },
    ],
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

describe('v2.5 camera transitions, callout man_mark leaders, and overlay overrides', () => {
  it('applies adaptive hold camera durations (780ms large, 480ms small) and explicit easing', () => {
    const base = makeBasePayload();

    const large = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: '2a',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1000,
          camera: { zoom: 1.44, tilt: 46, yaw: 0 },
        },
        {
          beatId: '2b',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1500,
          camera: { zoom: 0.98, tilt: 0, yaw: 0 },
        },
      ],
    });
    expect(large.ok).toBe(true);
    const largeCam = large.payload?.overlayOverrides?.camera ?? [];
    const largeTrans = largeCam.find(
      (kf) => Math.abs(kf.timeSec - 1.78) < 1e-6,
    );
    expect(largeTrans).toBeDefined();
    expect(largeTrans?.easing).toBe('ease-in-out');

    const small = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: '1a',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1000,
          camera: { zoom: 1.0, tilt: 40, yaw: 0 },
        },
        {
          beatId: '1b',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1500,
          camera: { zoom: 1.1, tilt: 50, yaw: 0 },
        },
      ],
    });
    expect(small.ok).toBe(true);
    const smallCam = small.payload?.overlayOverrides?.camera ?? [];
    const smallTrans = smallCam.find(
      (kf) => Math.abs(kf.timeSec - 1.48) < 1e-6,
    );
    expect(smallTrans).toBeDefined();
    expect(smallTrans?.easing).toBe('ease-in-out');

    const explicitEaseOut = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: '3a',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1000,
          camera: { zoom: 1.44, tilt: 46, yaw: 0 },
        },
        {
          beatId: '3b',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1500,
          cameraTransitionEasing: 'ease-out',
          camera: { zoom: 0.98, tilt: 0, yaw: 0 },
        },
      ],
    });
    expect(explicitEaseOut.ok).toBe(true);
    const easeOutCam = explicitEaseOut.payload?.overlayOverrides?.camera ?? [];
    const easeOutTrans = easeOutCam.find(
      (kf) => Math.abs(kf.timeSec - 1.78) < 1e-6,
    );
    expect(easeOutTrans).toBeDefined();
    expect(easeOutTrans?.easing).toBe('ease-out');
  });

  it('connects targetManMarkArrowId to the midpoint of the two players and renders leader endpoint', () => {
    const base = makeBasePayload();
    const result = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b1',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 1500,
          arrows: [
            {
              id: 'mm1',
              kind: 'man_mark',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
            },
          ],
          callouts: [
            {
              id: 'c1',
              lines: ['Man mark lock'],
              phase: 'structure',
              targetManMarkArrowId: 'mm1',
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    const scene = result.payload?.scenes[0];
    const callouts = Array.isArray(scene?.callouts) ? scene.callouts : [];
    const callout = callouts[0] as
      | { targetPitch?: { x: number; y: number } }
      | undefined;
    expect(callout?.targetPitch).toBeDefined();

    expect(callout?.targetPitch?.x).toBeCloseTo(40, 4);
    expect(callout?.targetPitch?.y).toBeCloseTo(50, 4);

    if (!result.payload) return;
    const normalized = sharePayloadToNormalizedProject(result.payload);
    const phase = normalized.project.phases[0];
    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.5,
      totalSec: 1.5,
      width: 1920,
      height: 1080,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: result.payload.overlayOverrides ?? null,
    });
    expect(frame.callouts.length).toBeGreaterThanOrEqual(1);
    const firstCallout = frame.callouts[0];
    expect(firstCallout?.targetScreenX).toBeDefined();
    expect(firstCallout?.targetScreenY).toBeDefined();
    expect(Number.isFinite(firstCallout?.targetScreenX)).toBe(true);
    expect(Number.isFinite(firstCallout?.targetScreenY)).toBe(true);
  });

  it('rejects unknown targetManMarkArrowId, non-man_mark arrow, and co-specified targetPlayerId', () => {
    const base = makeBasePayload();

    const missing = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b1',
          sourceSlideIndex: 0,
          mode: 'hold',
          callouts: [
            {
              id: 'c1',
              lines: ['Bad ref'],
              phase: 'structure',
              targetManMarkArrowId: 'nonexistent',
            },
          ],
        },
      ],
    });
    expect(missing.ok).toBe(false);

    const wrongKind = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b1',
          sourceSlideIndex: 0,
          mode: 'hold',
          arrows: [
            {
              id: 'pass1',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
            },
          ],
          callouts: [
            {
              id: 'c1',
              lines: ['Wrong kind'],
              phase: 'structure',
              targetManMarkArrowId: 'pass1',
            },
          ],
        },
      ],
    });
    expect(wrongKind.ok).toBe(false);

    const bothTargets = applyAndValidateAi25DPatch(base, {
      beats: [
        {
          beatId: 'b1',
          sourceSlideIndex: 0,
          mode: 'hold',
          arrows: [
            {
              id: 'mm1',
              kind: 'man_mark',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
            },
          ],
          callouts: [
            {
              id: 'c1',
              lines: ['Both targets'],
              phase: 'structure',
              targetPlayerId: 'p1',
              targetManMarkArrowId: 'mm1',
            },
          ],
        },
      ],
    });
    expect(bothTargets.ok).toBe(false);
  });

  it('wires focusBadgeBehavior pre_move_only and focusBadgeEndWithArrows at top-level and beat-level', () => {
    const base = makeBasePayload();
    const result = applyAndValidateAi25DPatch(base, {
      focusBadgeBehavior: 'pre_move_only',
      focusBadgeEndWithArrows: true,
      beats: [
        {
          beatId: 'b1',
          sourceSlideIndex: 0,
          mode: 'hold',
          focusBadgeBehavior: 'pre_move_only',
          focusBadgeEndWithArrows: true,
        },
      ],
    });

    expect(result.ok).toBe(true);
    const overrides = result.payload?.overlayOverrides;
    expect(overrides?.focusBadgeBehavior).toBe('pre_move_only');
    expect(overrides?.focusBadgeEndWithArrows).toBe(true);

    const sceneId = String(result.payload?.scenes[0]?.id ?? '');
    const slideOverride = overrides?.slideOverrides?.[sceneId];
    expect(slideOverride?.focusBadgeBehavior).toBe('pre_move_only');
    expect(slideOverride?.focusBadgeEndWithArrows).toBe(true);
  });
});
