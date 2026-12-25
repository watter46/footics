import { z } from 'zod';
import {
  type NormalizedProjectBundle,
  normalizeTacticalProject,
} from '@/lib/tactical/acl/legacy-project-translator';
import {
  type DirectorCameraTrack,
  DirectorCameraTrackSchema,
  type PitchTransform,
  PitchTransformSchema,
} from '@/lib/types/tactical/camera-config';
import {
  type Tactical25DOverlayOverrides,
  Tactical25DOverlayOverridesSchema,
  type VideoRenderPresetConfig,
  VideoRenderPresetConfigSchema,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  type BoundaryBox,
  BoundaryBoxSchema,
  type PitchAppearanceConfig,
  PitchAppearanceConfigSchema,
  type ScreenBackgroundConfig,
  ScreenBackgroundConfigSchema,
} from '@/lib/types/tactical/pitch-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';

export const AspectRatioSchema = z.enum(['16:9', '4:5', '1:1', '9:16']);
export type { AspectRatio };

export const VideoExportResolutionSchema = z.enum(['1080p', '2k']);
export type VideoExportResolution = z.infer<typeof VideoExportResolutionSchema>;

export type AnimationOrientation = 'vertical' | 'horizontal';

export interface TacticalPlayerLike {
  id?: string | number;
  playerId?: number | string;
  name?: string;
  photoUrl?: string;
  insideContent?: string;
  options?: {
    photoUrl?: string;
    insideContent?: string;
    [key: string]: unknown;
  };
  style?: {
    photoUrl?: string;
    insideContent?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface TacticalSceneLike {
  id?: string;
  players?: Record<string, TacticalPlayerLike> | TacticalPlayerLike[];
  [key: string]: unknown;
}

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

export const TacticalExportSharePayloadSchema = z
  .object({
    version: z.number().default(1),
    createdAt: z.number(),
    title: z.string().optional(),
    scenes: z.array(
      z.custom<TacticalSceneLike>(
        (val) => typeof val === 'object' && val !== null,
        { message: 'Scene must be an object' },
      ),
    ), // Slide[] or TacticalScene[]
    orientation: z.enum(['vertical', 'horizontal']),
    teamVisibility: z.enum(['both', 'home', 'away']).optional().default('both'),
    photos: z.record(z.string(), z.string()).optional().default({}), // playerId -> base64 DataURL or Image URL
    resolution: VideoExportResolutionSchema.optional().default('1080p'),
    exportFps: z
      .union([z.literal(30), z.literal(60)])
      .optional()
      .default(60),
    aspectRatio: AspectRatioSchema.optional(),
    boundaryBox: BoundaryBoxSchema.nullable().optional(),
    pitchTransform: PitchTransformSchema.nullable().optional(),
    directorCamera: DirectorCameraTrackSchema.nullable().optional(),
    screenBackground: ScreenBackgroundConfigSchema.nullable().optional(),
    pitchAppearance: PitchAppearanceConfigSchema.optional(),
    videoPreset: VideoRenderPresetConfigSchema.optional(),
    overlayOverrides: Tactical25DOverlayOverridesSchema.optional(),
    aiDirection: z.string().max(4000).optional(),
    matchMeta: TacticalMatchMetaSchema.optional(),
  })
  .transform((data) => ({
    ...data,
    aspectRatio:
      data.aspectRatio ?? (data.orientation === 'vertical' ? '9:16' : '16:9'),
  }));

export type TacticalExportSharePayload = z.infer<
  typeof TacticalExportSharePayloadSchema
> & {
  scenes: TacticalSceneLike[];
  orientation: AnimationOrientation;
  resolution: VideoExportResolution;
  exportFps: 30 | 60;
  aspectRatio: AspectRatio;
  boundaryBox?: BoundaryBox | null;
  pitchTransform?: PitchTransform | null;
  directorCamera?: DirectorCameraTrack | null;
  screenBackground?: ScreenBackgroundConfig | null;
  pitchAppearance?: PitchAppearanceConfig;
  videoPreset?: VideoRenderPresetConfig;
  overlayOverrides?: Tactical25DOverlayOverrides;
  aiDirection?: string;
  matchMeta?: TacticalMatchMeta;
};

export interface TacticalExportShareSummary {
  shareId: string;
  title: string;
  createdAt: number;
  sceneCount: number;
  aspectRatio: AspectRatio;
  orientation: AnimationOrientation;
  hasBoundaryCrop: boolean;
}

/**
 * Convert a TacticalExportSharePayload to a normalized TacticalProject bundle via ACL.
 */
export function sharePayloadToNormalizedProject(
  payload: TacticalExportSharePayload,
): NormalizedProjectBundle {
  const rawProject = {
    title: payload.title,
    phases: [
      {
        id: crypto.randomUUID(),
        name: 'Phase 1',
        aspectRatio: payload.aspectRatio,
        boundaryBox: payload.boundaryBox ?? undefined,
        directorCamera: payload.directorCamera ?? undefined,
        videoPreset: payload.videoPreset,
        aiDirection: payload.aiDirection,
        backgroundType: 'pitch' as const,
        slides: payload.scenes,
      },
    ],
    pitchAppearance: payload.pitchAppearance,
    screenBackground: payload.screenBackground ?? undefined,
    videoPreset: payload.videoPreset,
  };
  return normalizeTacticalProject(rawProject);
}
