/**
 * Zod schemas for AI-generated 2.5D tactical direction patches.
 * All coordinates in AI patches are pitch-local (0..100) except callout screenX/screenY.
 */

import { z } from 'zod';
import {
  FocusBadgeBehaviorSchema,
  FocusBadgeModeSchema,
  MotionTrailModeSchema,
  Tactical25DOverlayOverridesSchema,
  VideoBrandMarkSchema,
  VideoCameraPresetSchema,
} from '@/lib/types/tactical/domain-hierarchy';

export const PitchLocalPointSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict();

export const Ai25DArrowKindSchema = z.enum([
  'pass',
  'move',
  'dribble',
  'man_mark',
]);
export type Ai25DArrowKind = z.infer<typeof Ai25DArrowKindSchema>;

export const Ai25DZoneKindSchema = z.enum(['block', 'danger', 'space']);
export type Ai25DZoneKind = z.infer<typeof Ai25DZoneKindSchema>;

export const Ai25DBeatModeSchema = z.enum(['hold', 'move']);
export type Ai25DBeatMode = z.infer<typeof Ai25DBeatModeSchema>;

export const Ai25DCalloutPatchSchema = z
  .object({
    id: z.string().min(1),
    lines: z.array(z.string().min(1).max(60)).min(1).max(3),
    phase: z.enum(['structure', 'trigger']),
    screenX: z.number().min(0.05).max(0.95).optional(),
    screenY: z.number().min(0.08).max(0.85).optional(),
    targetPlayerId: z.string().min(1).optional(),
    targetManMarkArrowId: z.string().min(1).optional(),
    targetPitch: PitchLocalPointSchema.optional(),
    targetRing: z.boolean().optional(),
  })
  .strict()
  .refine((data) => !(data.targetManMarkArrowId && data.targetPlayerId), {
    message:
      'Callout cannot specify both "targetPlayerId" and "targetManMarkArrowId".',
  });
export type Ai25DCalloutPatch = Readonly<
  z.infer<typeof Ai25DCalloutPatchSchema>
>;

export const Ai25DBeatCameraDriftSchema = z.enum([
  'none',
  'subtle_orbit',
  'slow_push',
]);
export type Ai25DBeatCameraDrift = z.infer<typeof Ai25DBeatCameraDriftSchema>;

export const Ai25DBeatCameraIntroFromSchema = z
  .object({
    zoom: z.number().finite().min(0.6).max(2.0).optional(),
    focusPitch: PitchLocalPointSchema.optional(),
    tilt: z.number().finite().min(0).max(65).optional(),
    yaw: z.number().finite().min(-35).max(35).optional(),
  })
  .strict();
export type Ai25DBeatCameraIntroFrom = Readonly<
  z.infer<typeof Ai25DBeatCameraIntroFromSchema>
>;

export const Ai25DBeatCameraSchema = z
  .object({
    zoom: z.number().finite().min(0.6).max(2.0).optional(),
    focusPitch: PitchLocalPointSchema.optional(),
    tilt: z.number().finite().min(0).max(65).optional(),
    yaw: z.number().finite().min(-35).max(35).optional(),
    drift: Ai25DBeatCameraDriftSchema.optional(),
    introFrom: Ai25DBeatCameraIntroFromSchema.optional(),
    introDurationMs: z.number().finite().min(100).max(5000).optional(),
  })
  .strict();
export type Ai25DBeatCamera = Readonly<z.infer<typeof Ai25DBeatCameraSchema>>;

export const Ai25DArrowPatchSchema = z
  .object({
    id: z.string().min(1),
    kind: Ai25DArrowKindSchema,
    curveType: z.enum(['straight', 'curved', 'arc']).optional(),
    sourcePlayerId: z.string().min(1).optional(),
    targetPlayerId: z.string().min(1).optional(),
    points: z.array(PitchLocalPointSchema).min(2).optional(),
    controlPoint: PitchLocalPointSchema.optional(),
    inheritTrajectory: z.boolean().optional(),
    lofted: z.boolean().optional(),
    drawWithMotion: z.boolean().optional(),
    hideAfterMove: z.boolean().optional(),
    flowDash: z.boolean().optional(),
    flowDashSpeedPxPerSec: z.number().finite().positive().max(400).optional(),
    hideOnMoveStart: z.boolean().optional(),
    drawInPreMove: z.boolean().optional(),
    drawDurationMs: z.number().finite().positive().max(10000).optional(),
  })
  .strict();
export type Ai25DArrowPatch = Readonly<z.infer<typeof Ai25DArrowPatchSchema>>;

export const Ai25DZonePatchSchema = z
  .object({
    id: z.string().min(1),
    kind: Ai25DZoneKindSchema,
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().positive(),
    height: z.number().positive(),
    rotation: z.number().finite().optional(),
    label: z.string().max(200).optional(),
    targetPlayerId: z.string().min(1).optional(),
  })
  .strict();
export type Ai25DZonePatch = Readonly<z.infer<typeof Ai25DZonePatchSchema>>;

export const Ai25DConnectLinePatchSchema = z
  .object({
    fromPlayerId: z.string().min(1),
    toPlayerId: z.string().min(1),
  })
  .strict();
export type Ai25DConnectLinePatch = Readonly<
  z.infer<typeof Ai25DConnectLinePatchSchema>
>;

export const Ai25DSlidePatchSchema = z
  .object({
    slideIndex: z.number().int().min(0),
    callouts: z.array(Ai25DCalloutPatchSchema).max(1).optional(),
    arrows: z.array(Ai25DArrowPatchSchema).max(3).optional(),
    zones: z.array(Ai25DZonePatchSchema).max(2).optional(),
    focusPlayerIds: z.array(z.string().min(1)).optional(),
    connectLines: z.array(Ai25DConnectLinePatchSchema).optional(),
    showFocusBadge: z.boolean().optional(),
    focusBadgeMode: FocusBadgeModeSchema.optional(),
    focusBadgeBehavior: FocusBadgeBehaviorSchema.optional(),
    focusBadgeEndWithArrows: z.boolean().optional(),
    dimOthersOpacity: z.number().finite().min(0.15).max(1.0).optional(),
    motionTrail: MotionTrailModeSchema.optional(),
    motionTrailFadeAfterMove: z.boolean().optional(),
    labeledPlayerIds: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type Ai25DSlidePatch = Readonly<z.infer<typeof Ai25DSlidePatchSchema>>;

export const Ai25DBeatPatchSchema = z
  .object({
    beatId: z.string().min(1),
    sourceSlideIndex: z.number().int().min(0),
    mode: Ai25DBeatModeSchema,
    pauseMs: z.number().finite().min(0).max(10000).optional(),
    transitionDurationMs: z.number().finite().min(0).max(30000).optional(),
    preMoveMs: z.number().finite().min(0).max(10000).optional(),
    callouts: z.array(Ai25DCalloutPatchSchema).max(1).optional(),
    arrows: z.array(Ai25DArrowPatchSchema).max(3).optional(),
    zones: z.array(Ai25DZonePatchSchema).max(2).optional(),
    focusPlayerIds: z.array(z.string().min(1)).optional(),
    connectLines: z.array(Ai25DConnectLinePatchSchema).optional(),
    camera: Ai25DBeatCameraSchema.optional(),
    showFocusBadge: z.boolean().optional(),
    focusBadgeMode: FocusBadgeModeSchema.optional(),
    focusBadgeBehavior: FocusBadgeBehaviorSchema.optional(),
    focusBadgeEndWithArrows: z.boolean().optional(),
    dimOthersOpacity: z.number().finite().min(0.15).max(1.0).optional(),
    motionTrail: MotionTrailModeSchema.optional(),
    motionTrailFadeAfterMove: z.boolean().optional(),
    cameraTransitionMs: z.number().finite().min(0).max(5000).optional(),
    cameraTransitionEasing: z.enum(['ease-out', 'ease-in-out']).optional(),
    labeledPlayerIds: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type Ai25DBeatPatch = Readonly<z.infer<typeof Ai25DBeatPatchSchema>>;

export const Ai25DPatchSchema = z
  .object({
    cameraPreset: VideoCameraPresetSchema.optional(),
    autoSlideLabelCard: z.boolean().optional(),
    brand: VideoBrandMarkSchema.optional(),
    focusBadgeMode: FocusBadgeModeSchema.optional(),
    focusBadgeBehavior: FocusBadgeBehaviorSchema.optional(),
    focusBadgeEndWithArrows: z.boolean().optional(),
    dimOthersOpacity: z.number().finite().min(0.15).max(1.0).optional(),
    motionTrail: MotionTrailModeSchema.optional(),
    motionTrailFadeAfterMove: z.boolean().optional(),
    showProgressBar: z.boolean().optional(),
    beats: z.array(Ai25DBeatPatchSchema).min(1).optional(),
    slides: z.array(Ai25DSlidePatchSchema).optional(),
    overlayOverrides: Tactical25DOverlayOverridesSchema.optional(),
  })
  .strict()
  .refine(
    (data) => (data.beats !== undefined) !== (data.slides !== undefined),
    {
      message: 'Patch must specify either "beats" or "slides" (not both).',
    },
  );
export type Ai25DPatch = Readonly<z.infer<typeof Ai25DPatchSchema>>;
