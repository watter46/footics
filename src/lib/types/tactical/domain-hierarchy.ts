import { z } from 'zod';
import { FORMATION_LIST } from '@/lib/data/formations';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import {
  CameraTransitionModeSchema,
  DirectorCameraTrackSchema,
  EasingSchema,
  PitchTransformSchema,
} from '@/lib/types/tactical/camera-config';
import {
  DomainArrowAnnotationSchema,
  DomainBallStateSchema,
  DomainCalloutSchema,
  DomainPlayerSchema,
  DomainTextAnnotationSchema,
  DomainZoneAnnotationSchema,
} from '@/lib/types/tactical/domain-entities';
import {
  BoundaryBoxSchema,
  DEFAULT_PITCH_APPEARANCE,
  DEFAULT_SCREEN_BACKGROUND,
  PitchAppearanceConfigSchema,
  ScreenBackgroundConfigSchema,
} from '@/lib/types/tactical/pitch-config';
import { AspectRatioSchema } from '@/lib/types/tactical/primitives';
import { TeamColorSchema } from '@/lib/types/tactical/project-config';

export const VideoRenderModeSchema = z.enum(['classic_2d', 'tactical_25d']);
export type VideoRenderMode = z.infer<typeof VideoRenderModeSchema>;

export const VideoVisualThemeSchema = z.enum(['blue_charcoal_v2']);
export type VideoVisualTheme = z.infer<typeof VideoVisualThemeSchema>;

export const VideoCameraPresetSchema = z.enum([
  'auto_cinematic',
  'static_tilt',
  'director_track',
]);
export type VideoCameraPreset = z.infer<typeof VideoCameraPresetSchema>;

export const VideoBrandMarkSchema = z
  .object({
    prefix: z.string().max(24).default('wa'),
    rest: z.string().max(24).default('ta'),
    visible: z.boolean().default(true),
    showCornerLogo: z.boolean().optional(),
    showPitchWatermark: z.boolean().optional(),
  })
  .strict();
export type VideoBrandMark = Readonly<z.infer<typeof VideoBrandMarkSchema>>;

export const VideoRenderPresetConfigSchema = z
  .object({
    renderMode: VideoRenderModeSchema.default('classic_2d'),
    theme: VideoVisualThemeSchema.default('blue_charcoal_v2'),
    cameraPreset: VideoCameraPresetSchema.default('auto_cinematic'),
    brand: VideoBrandMarkSchema.optional(),
    autoSlideLabelCard: z.boolean().default(false),
  })
  .strict();
export type VideoRenderPresetConfig = Readonly<
  z.infer<typeof VideoRenderPresetConfigSchema>
>;

export const Tactical25DCameraKeyframeOverrideSchema = z
  .object({
    timeSec: z.number().min(0),
    rotateX: z.number().min(0).max(75),
    rotateZ: z.number().min(-180).max(180),
    scale: z.number().min(0.4).max(2.5),
    tx: z.number().default(0),
    ty: z.number().default(0),
    easing: z.enum(['ease-in-out', 'ease-out']).optional(),
  })
  .strict();
export type Tactical25DCameraKeyframeOverride = Readonly<
  z.infer<typeof Tactical25DCameraKeyframeOverrideSchema>
>;

export const Tactical25DTimingOverrideSchema = z
  .object({
    startSec: z.number().min(0),
    endSec: z.number().min(0),
    drawDurationSec: z.number().positive().optional(),
  })
  .strict();
export type Tactical25DTimingOverride = Readonly<
  z.infer<typeof Tactical25DTimingOverrideSchema>
>;

export const Tactical25DArrowTimingOverrideSchema = z
  .object({
    startSec: z.number().min(0),
    endSec: z.number().min(0),
    drawDurationSec: z.number().positive().optional(),
    flowDash: z.boolean().optional(),
    flowDashSpeedPxPerSec: z.number().finite().positive().max(400).optional(),
    hideOnMoveStart: z.boolean().optional(),
    fadeInSec: z.number().finite().min(0).optional(),
    fadeOutSec: z.number().finite().min(0).optional(),
  })
  .strict();
export type Tactical25DArrowTimingOverride = Readonly<
  z.infer<typeof Tactical25DArrowTimingOverrideSchema>
>;

export const MotionTrailModeSchema = z.enum(['none', 'focus', 'moving']);
export type MotionTrailMode = z.infer<typeof MotionTrailModeSchema>;

export const Tactical25DLineGroupOverrideSchema = z
  .object({
    id: z.string(),
    playerIds: z.array(z.string()).min(2),
    startSec: z.number().min(0),
    endSec: z.number().min(0),
  })
  .strict();
export type Tactical25DLineGroupOverride = Readonly<
  z.infer<typeof Tactical25DLineGroupOverrideSchema>
>;

export const FocusBadgeModeSchema = z.enum([
  'name',
  'shirtNo',
  'number_and_name',
]);
export type FocusBadgeMode = z.infer<typeof FocusBadgeModeSchema>;

export const FocusBadgeBehaviorSchema = z.enum([
  'always',
  'dim_during_move',
  'hide_during_move',
  'pre_move_only',
]);
export type FocusBadgeBehavior = z.infer<typeof FocusBadgeBehaviorSchema>;

export const Tactical25DBeatDisplayOverrideSchema = z
  .object({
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
export type Tactical25DBeatDisplayOverride = Readonly<
  z.infer<typeof Tactical25DBeatDisplayOverrideSchema>
>;

export const Tactical25DOverlayOverridesSchema = z
  .object({
    camera: z.array(Tactical25DCameraKeyframeOverrideSchema).min(1).optional(),
    lineGroups: z.array(Tactical25DLineGroupOverrideSchema).optional(),
    calloutTimings: z
      .record(z.string(), Tactical25DTimingOverrideSchema)
      .optional(),
    arrowTimings: z
      .record(z.string(), Tactical25DArrowTimingOverrideSchema)
      .optional(),
    zoneTimings: z
      .record(z.string(), Tactical25DTimingOverrideSchema)
      .optional(),
    focusBadgeMode: FocusBadgeModeSchema.optional(),
    focusBadgeBehavior: FocusBadgeBehaviorSchema.optional(),
    focusBadgeEndWithArrows: z.boolean().optional(),
    dimOthersOpacity: z.number().finite().min(0.15).max(1.0).optional(),
    showProgressBar: z.boolean().optional(),
    motionTrail: MotionTrailModeSchema.optional(),
    motionTrailFadeAfterMove: z.boolean().optional(),
    slideOverrides: z
      .record(z.string(), Tactical25DBeatDisplayOverrideSchema)
      .optional(),
  })
  .strict();
export type Tactical25DOverlayOverrides = Readonly<
  z.infer<typeof Tactical25DOverlayOverridesSchema>
>;

export const DomainSlideSchema = z
  .object({
    id: z.string(),
    index: z.number().int().min(0),
    label: z.string().max(200).optional(),
    players: z.array(DomainPlayerSchema).default([]),
    arrows: z.array(DomainArrowAnnotationSchema).default([]),
    zones: z.array(DomainZoneAnnotationSchema).default([]),
    texts: z.array(DomainTextAnnotationSchema).default([]),
    callouts: z.array(DomainCalloutSchema).optional(),
    ball: DomainBallStateSchema.default({
      x: clampToScreenNorm(50),
      y: clampToScreenNorm(50),
      visible: true,
    }),
    transitionDurationMs: z.number().min(0).max(30000).default(1000),
    pauseMs: z.number().min(0).max(10000).default(500),
    preMoveMs: z.number().min(0).max(10000).optional(),
    easing: EasingSchema.default('ease-in-out'),
    cameraTransitionMode: CameraTransitionModeSchema.default('sync').optional(),
    cameraDurationMs: z.number().min(500).max(60000).default(10000).optional(),
    pitchTransform: PitchTransformSchema.optional(),
    isSidesSwapped: z.boolean().optional(),
  })
  .strict();
export type DomainSlide = Readonly<z.infer<typeof DomainSlideSchema>>;

export const DomainTacticalPhaseSchema = z
  .object({
    id: z.string(),
    name: z.string().min(1).max(200),
    aspectRatio: AspectRatioSchema.default('4:5'),
    boundaryBox: BoundaryBoxSchema,
    backgroundType: z.enum(['pitch', 'image', 'blank']).default('pitch'),
    backgroundImageUrl: z.string().optional(),
    directorCamera: DirectorCameraTrackSchema.optional(),
    videoPreset: VideoRenderPresetConfigSchema.optional(),
    aiDirection: z.string().max(4000).optional(),
    slides: z.array(DomainSlideSchema).min(1),
  })
  .strict();
export type DomainTacticalPhase = Readonly<
  z.infer<typeof DomainTacticalPhaseSchema>
>;

export const AttackingDirectionSchema = z.enum(['up', 'down', 'left', 'right']);
export const TacticalMatchTeamMetaSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(1),
    color: z.string().min(1),
    attackingDirection: AttackingDirectionSchema,
  })
  .strict();
export const TacticalMatchMetaSchema = z
  .object({
    matchId: z.string().optional(),
    competition: z.string().optional(),
    matchDate: z.string().optional(),
    minute: z.number().finite().min(0).optional(),
    score: z.string().optional(),
    teams: z
      .object({
        home: TacticalMatchTeamMetaSchema,
        away: TacticalMatchTeamMetaSchema,
      })
      .strict(),
  })
  .strict();
export type TacticalMatchMeta = Readonly<
  z.infer<typeof TacticalMatchMetaSchema>
>;

export const DomainTacticalProjectSchema = z
  .object({
    id: z.string(),
    version: z.literal('3.0.0').default('3.0.0'),
    title: z.string().max(500).optional(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    homeColor: TeamColorSchema.default({ primary: '#034694' }),
    awayColor: TeamColorSchema.default({ primary: '#ef4444' }),
    pitchAppearance: PitchAppearanceConfigSchema.default(
      DEFAULT_PITCH_APPEARANCE,
    ),
    screenBackground: ScreenBackgroundConfigSchema.default(
      DEFAULT_SCREEN_BACKGROUND,
    ),
    phases: z.array(DomainTacticalPhaseSchema).min(1),
    matchId: z.string().optional(),
    matchMeta: TacticalMatchMetaSchema.optional(),
    matchFormations: z
      .object({
        home: z.enum(FORMATION_LIST),
        away: z.enum(FORMATION_LIST),
      })
      .optional(),
    tags: z.array(z.string()).default([]),
    thumbnail: z.string().optional(),
    screenshotSourceUrl: z.string().optional(),
    videoPreset: VideoRenderPresetConfigSchema.optional(),
  })
  .strict();
export type DomainTacticalProject = Readonly<
  z.infer<typeof DomainTacticalProjectSchema>
>;
