import { describe, expect, it } from 'vitest';
import { normalizeTacticalProject } from '@/lib/tactical/acl/legacy-project-translator';
import {
  sharePayloadToNormalizedProject,
  TacticalExportSharePayloadSchema,
} from '@/lib/tactical/export/share-payload';
import { DomainCalloutSchema } from '@/lib/types/tactical/domain-entities';
import {
  Tactical25DOverlayOverridesSchema,
  VideoBrandMarkSchema,
  VideoRenderPresetConfigSchema,
} from '@/lib/types/tactical/domain-hierarchy';

describe('video preset ACL passthrough', () => {
  it('preserves project/phase videoPreset, slide callouts, and ellipseZone targetPlayerId via normalizeTacticalProject', () => {
    const projectPreset = {
      renderMode: 'classic_2d' as const,
      theme: 'blue_charcoal_v2' as const,
      cameraPreset: 'static_tilt' as const,
      brand: { prefix: 'fo', rest: 'ot', visible: true },
      autoSlideLabelCard: false,
    };
    const phasePreset = {
      renderMode: 'tactical_25d' as const,
      theme: 'blue_charcoal_v2' as const,
      cameraPreset: 'auto_cinematic' as const,
      brand: { prefix: 'wa', rest: 'ta', visible: false },
      autoSlideLabelCard: true,
    };

    const { project } = normalizeTacticalProject({
      id: 'proj-1',
      version: '3.0.0',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      videoPreset: projectPreset,
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          aspectRatio: '4:5',
          videoPreset: phasePreset,
          slides: [
            {
              id: 'slide-1',
              index: 0,
              players: [
                {
                  id: 'p-1',
                  name: 'Player 1',
                  number: 10,
                  team: 'home',
                  x: 50,
                  y: 50,
                },
              ],
              zones: [
                {
                  id: 'z-1',
                  shapeType: 'ellipse',
                  x: 40,
                  y: 50,
                  width: 12,
                  height: 8,
                  targetPlayerId: 'p-1',
                },
              ],
              callouts: [
                {
                  id: 'c-1',
                  lines: ['High press', 'triggers wide'],
                  phase: 'trigger',
                  screenX: 0.45,
                  screenY: 0.28,
                  targetPlayerId: 'p-1',
                  targetPitch: { x: 50, y: 50 },
                  targetRing: true,
                },
              ],
              arrows: [],
              texts: [],
            },
          ],
        },
      ],
    });

    expect(project.videoPreset).toEqual(projectPreset);
    expect(project.phases[0]?.videoPreset).toEqual(phasePreset);
    expect(project.phases[0]?.slides[0]?.callouts).toEqual([
      {
        id: 'c-1',
        lines: ['High press', 'triggers wide'],
        phase: 'trigger',
        screenX: 0.45,
        screenY: 0.28,
        targetPlayerId: 'p-1',
        targetPitch: { x: 50, y: 50 },
        targetRing: true,
      },
    ]);
    const zone = project.phases[0]?.slides[0]?.zones[0];
    expect(zone?.shapeType).toBe('ellipse');
    if (zone?.shapeType === 'ellipse') {
      expect(zone.targetPlayerId).toBe('p-1');
    }
  });

  it('passes videoPreset, overlayOverrides, callouts, and ellipse zone targetPlayerId through share payload', () => {
    const videoPreset = {
      renderMode: 'tactical_25d' as const,
      theme: 'blue_charcoal_v2' as const,
      cameraPreset: 'director_track' as const,
      brand: { prefix: 'wa', rest: 'ta', visible: true },
      autoSlideLabelCard: true,
    };
    const overlayOverrides = {
      camera: [{ timeSec: 0, rotateX: 35, rotateZ: 0, scale: 1, tx: 0, ty: 0 }],
      lineGroups: [
        { id: 'lg-1', playerIds: ['p-1', 'p-2'], startSec: 0, endSec: 2 },
      ],
      calloutTimings: {
        'c-1': { startSec: 0.5, endSec: 2.5, drawDurationSec: 0.4 },
      },
      arrowTimings: { 'a-1': { startSec: 0.2, endSec: 1.8 } },
      zoneTimings: { 'z-1': { startSec: 0.1, endSec: 2.0 } },
    };

    const parsed = TacticalExportSharePayloadSchema.parse({
      version: 1,
      createdAt: 1700000000000,
      orientation: 'horizontal',
      aspectRatio: '4:5',
      videoPreset,
      overlayOverrides,
      scenes: [
        {
          id: 's-1',
          players: [
            { id: 'p-1', name: 'A', number: 1, team: 'home', x: 30, y: 40 },
            { id: 'p-2', name: 'B', number: 2, team: 'home', x: 60, y: 40 },
          ],
          zones: [
            {
              id: 'z-1',
              shapeType: 'ellipse',
              x: 30,
              y: 40,
              width: 10,
              height: 10,
              targetPlayerId: 'p-1',
            },
          ],
          callouts: [
            {
              id: 'c-1',
              lines: ['Line compact'],
              phase: 'structure',
              screenX: 0.5,
              screenY: 0.3,
              targetPlayerId: 'p-2',
              targetRing: false,
            },
          ],
        },
      ],
    });

    expect(parsed.videoPreset).toEqual(videoPreset);
    expect(parsed.overlayOverrides).toEqual(overlayOverrides);

    const { project } = sharePayloadToNormalizedProject(parsed);
    expect(project.videoPreset).toEqual(videoPreset);
    expect(project.phases[0]?.videoPreset).toEqual(videoPreset);
    expect(project.phases[0]?.slides[0]?.callouts?.[0]?.targetPlayerId).toBe(
      'p-2',
    );
    const zone = project.phases[0]?.slides[0]?.zones[0];
    expect(zone?.shapeType).toBe('ellipse');
    if (zone?.shapeType === 'ellipse') {
      expect(zone.targetPlayerId).toBe('p-1');
    }
  });

  it('rejects unknown keys under .strict() schemas', () => {
    expect(
      DomainCalloutSchema.safeParse({
        id: 'c-1',
        lines: ['ok'],
        unknownKey: true,
      }).success,
    ).toBe(false);

    expect(
      VideoRenderPresetConfigSchema.safeParse({
        renderMode: 'tactical_25d',
        unknownKey: true,
      }).success,
    ).toBe(false);

    expect(
      Tactical25DOverlayOverridesSchema.safeParse({
        unknownKey: [],
      }).success,
    ).toBe(false);

    expect(
      Tactical25DOverlayOverridesSchema.safeParse({
        slideOverrides: {
          s1__beat_0a: {
            showFocusBadge: false,
            unknownKey: true,
          },
        },
      }).success,
    ).toBe(false);
  });

  it('accepts focusBadgeMode and slideOverrides on Tactical25DOverlayOverridesSchema', () => {
    const input = {
      focusBadgeMode: 'number_and_name' as const,
      slideOverrides: {
        s1__beat_0a: {
          showFocusBadge: false,
          focusBadgeMode: 'shirtNo' as const,
        },
      },
    };
    const parsed = Tactical25DOverlayOverridesSchema.parse(input);
    expect(parsed).toEqual(input);
  });

  it('accepts focusBadgeBehavior on Tactical25DOverlayOverridesSchema and slideOverrides', () => {
    const input = {
      focusBadgeBehavior: 'dim_during_move' as const,
      slideOverrides: {
        s1: {
          focusBadgeBehavior: 'hide_during_move' as const,
        },
      },
    };
    const parsed = Tactical25DOverlayOverridesSchema.parse(input);
    expect(parsed).toEqual(input);
  });

  it('rejects invalid focusBadgeBehavior values and stays backward-compatible when omitted', () => {
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({
        focusBadgeBehavior: 'invalid_mode',
      }).success,
    ).toBe(false);
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({
        slideOverrides: {
          s1: {
            focusBadgeBehavior: 'invalid_mode',
          },
        },
      }).success,
    ).toBe(false);

    const omitted = Tactical25DOverlayOverridesSchema.safeParse({});
    expect(omitted.success).toBe(true);
    if (omitted.success) {
      expect(omitted.data.focusBadgeBehavior).toBeUndefined();
    }
  });

  it('supports optional brand watermark flags without injecting keys when omitted', () => {
    const minimal = VideoBrandMarkSchema.parse({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
    });
    expect(minimal).toEqual({ prefix: 'wa', rest: 'ta', visible: true });
    expect('showCornerLogo' in minimal).toBe(false);
    expect('showPitchWatermark' in minimal).toBe(false);

    const explicit = VideoBrandMarkSchema.parse({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: true,
      showPitchWatermark: false,
    });
    expect(explicit).toEqual({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: true,
      showPitchWatermark: false,
    });
  });

  it('validates dimOthersOpacity bounds on overlay and slide overrides', () => {
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({ dimOthersOpacity: 0.15 })
        .success,
    ).toBe(true);
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({ dimOthersOpacity: 1.0 })
        .success,
    ).toBe(true);
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({ dimOthersOpacity: 0.14 })
        .success,
    ).toBe(false);
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({ dimOthersOpacity: 1.1 })
        .success,
    ).toBe(false);
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({
        slideOverrides: { s1: { dimOthersOpacity: 0.14 } },
      }).success,
    ).toBe(false);
    expect(
      Tactical25DOverlayOverridesSchema.safeParse({
        slideOverrides: { s1: { dimOthersOpacity: 1.0 } },
      }).success,
    ).toBe(true);
  });

  it('keeps legacy JSON and share payloads without new fields valid with undefined values', () => {
    const { project: legacyProject } = normalizeTacticalProject({
      id: 'legacy-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      phases: [
        {
          id: 'p-1',
          name: 'Legacy Phase',
          slides: [
            {
              id: 's-1',
              index: 0,
              zones: [
                {
                  id: 'z-1',
                  shapeType: 'ellipse',
                  x: 50,
                  y: 50,
                  width: 10,
                  height: 10,
                },
              ],
            },
          ],
        },
      ],
    });

    expect(legacyProject.videoPreset).toBeUndefined();
    expect(legacyProject.phases[0]?.videoPreset).toBeUndefined();
    expect(legacyProject.phases[0]?.slides[0]?.callouts).toBeUndefined();
    const legacyZone = legacyProject.phases[0]?.slides[0]?.zones[0];
    if (legacyZone?.shapeType === 'ellipse') {
      expect(legacyZone.targetPlayerId).toBeUndefined();
    }

    const legacyPayload = TacticalExportSharePayloadSchema.parse({
      version: 1,
      createdAt: 1700000000000,
      orientation: 'horizontal',
      scenes: [{ id: 's-1', players: [] }],
    });
    expect(legacyPayload.videoPreset).toBeUndefined();
    expect(legacyPayload.overlayOverrides).toBeUndefined();

    const { project: fromShare } =
      sharePayloadToNormalizedProject(legacyPayload);
    expect(fromShare.videoPreset).toBeUndefined();
    expect(fromShare.phases[0]?.videoPreset).toBeUndefined();
    expect(fromShare.phases[0]?.slides[0]?.callouts).toBeUndefined();
  });
});
