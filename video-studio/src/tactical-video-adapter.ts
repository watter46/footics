import { calculateUnifiedTotalDuration } from '@/lib/tactical/engine/slide-timing';
import {
  sharePayloadToNormalizedProject,
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
  type VideoExportResolution,
} from '@/lib/tactical/export/share-payload';
import { isBoundaryCropActive } from '@/lib/tactical/export/video-crop-calc';
import { PITCH_BOUNDARY_CONFIGS } from '@/lib/tactical/shared/pitch-geometry';
import {
  type DomainTacticalPhase,
  type DomainTacticalProject,
  DomainTacticalProjectSchema,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  type BoundaryBox,
  DEFAULT_PITCH_APPEARANCE,
  type PitchAppearanceConfig,
  type ScreenBackgroundConfig,
} from '@/lib/types/tactical/pitch-config';

type PitchTransform = NonNullable<TacticalExportSharePayload['pitchTransform']>;

export type TacticalVideoProps =
  | TacticalExportSharePayload
  | (DomainTacticalProject & { readonly phaseIndex?: number });

export const VIDEO_FPS = 60 as const;

const TWO_K_BASE_DIMENSIONS: Record<
  keyof typeof PITCH_BOUNDARY_CONFIGS,
  { readonly width: number; readonly height: number }
> = {
  '4:5': { width: 1440, height: 1800 },
  '16:9': { width: 2560, height: 1440 },
  '9:16': { width: 1440, height: 2560 },
  '1:1': { width: 1440, height: 1440 },
};

export interface ResolvedVideoMetadata {
  readonly width: number;
  readonly height: number;
  readonly renderBaseWidth: number;
  readonly renderBaseHeight: number;
  readonly fps: 30 | 60;
  readonly durationInFrames: number;
  readonly phase: DomainTacticalPhase;
  readonly boundaryBox: BoundaryBox | null;
  readonly pitchTransform: PitchTransform | null;
  readonly pitchAppearance: PitchAppearanceConfig;
  readonly screenBackground: ScreenBackgroundConfig | null;
  readonly photos: Record<string, string>;
  readonly teamVisibility: 'both' | 'home' | 'away';
  readonly resolution: VideoExportResolution;
}

function snapTo8Px(value: number): number {
  return Math.max(64, Math.round(value / 8) * 8);
}

function isSharePayloadInput(rawProps: unknown): boolean {
  return (
    typeof rawProps === 'object' &&
    rawProps !== null &&
    'scenes' in rawProps &&
    Array.isArray((rawProps as { scenes?: unknown }).scenes)
  );
}

function resolveDimensions(
  aspectRatio: keyof typeof PITCH_BOUNDARY_CONFIGS,
  resolution: VideoExportResolution,
  boundaryBox: BoundaryBox | null,
): {
  width: number;
  height: number;
  renderBaseWidth: number;
  renderBaseHeight: number;
} {
  const base =
    resolution === '2k'
      ? (TWO_K_BASE_DIMENSIONS[aspectRatio] ?? TWO_K_BASE_DIMENSIONS['4:5'])
      : (PITCH_BOUNDARY_CONFIGS[aspectRatio] ?? PITCH_BOUNDARY_CONFIGS['4:5']);
  const targetW = 'width' in base ? base.width : base.widthPx;
  const targetH = 'height' in base ? base.height : base.heightPx;

  if (!boundaryBox) {
    return {
      width: targetW,
      height: targetH,
      renderBaseWidth: targetW,
      renderBaseHeight: targetH,
    };
  }

  const cropW = (boundaryBox.width / 100) * targetW;
  const cropH = (boundaryBox.height / 100) * targetH;
  const cropAspect = cropW / Math.max(1, cropH);
  const longEdge = Math.max(targetW, targetH);

  const rawW = cropAspect >= 1 ? longEdge : longEdge * cropAspect;
  const rawH = cropAspect >= 1 ? longEdge / cropAspect : longEdge;
  const width = snapTo8Px(rawW);
  const height = snapTo8Px(rawH);

  return {
    width,
    height,
    renderBaseWidth: Math.round(
      width / Math.max(0.01, boundaryBox.width / 100),
    ),
    renderBaseHeight: Math.round(
      height / Math.max(0.01, boundaryBox.height / 100),
    ),
  };
}

export function resolveTacticalVideoMetadata(
  rawProps: unknown,
): ResolvedVideoMetadata {
  if (isSharePayloadInput(rawProps)) {
    const payload = TacticalExportSharePayloadSchema.parse(rawProps);
    const normalized = sharePayloadToNormalizedProject(payload);
    const phase = normalized.project.phases[0];
    if (!phase) {
      throw new Error('Share payload must contain at least one phase.');
    }
    const aspectRatio = (phase.aspectRatio ??
      payload.aspectRatio ??
      '4:5') as keyof typeof PITCH_BOUNDARY_CONFIGS;
    const resolution: VideoExportResolution = payload.resolution ?? '1080p';
    const fps: 30 | 60 = payload.exportFps ?? VIDEO_FPS;
    const rawBox = phase.boundaryBox ?? payload.boundaryBox ?? null;
    const boundaryBox =
      rawBox && isBoundaryCropActive(rawBox) && rawBox.enabled !== false
        ? rawBox
        : null;
    const dims = resolveDimensions(aspectRatio, resolution, boundaryBox);
    const slidesDurationMs = calculateUnifiedTotalDuration(phase.slides);
    const cameraDurationMs =
      phase.directorCamera?.enabled &&
      phase.directorCamera.globalKeyframes.length > 0
        ? Math.max(...phase.directorCamera.globalKeyframes.map((k) => k.timeMs))
        : 0;
    const durationMs = Math.max(slidesDurationMs, cameraDurationMs);
    const durationInFrames = Math.max(1, Math.ceil((durationMs / 1000) * fps));

    return {
      ...dims,
      fps,
      durationInFrames,
      phase,
      boundaryBox,
      pitchTransform: payload.pitchTransform ?? null,
      pitchAppearance:
        payload.pitchAppearance ??
        normalized.project.pitchAppearance ??
        DEFAULT_PITCH_APPEARANCE,
      screenBackground: payload.screenBackground ?? null,
      photos: payload.photos ?? {},
      teamVisibility: payload.teamVisibility ?? 'both',
      resolution,
    };
  }

  const project = DomainTacticalProjectSchema.parse(rawProps);
  const rawPhaseIndex =
    typeof rawProps === 'object' &&
    rawProps !== null &&
    'phaseIndex' in rawProps &&
    typeof (rawProps as { phaseIndex?: unknown }).phaseIndex === 'number'
      ? (rawProps as { phaseIndex: number }).phaseIndex
      : 0;
  const phaseIndex =
    Number.isInteger(rawPhaseIndex) &&
    rawPhaseIndex >= 0 &&
    rawPhaseIndex < project.phases.length
      ? rawPhaseIndex
      : 0;
  const phase = project.phases[phaseIndex];
  if (!phase) {
    throw new Error('Project must contain at least one phase.');
  }
  const aspectRatio = (phase.aspectRatio ??
    '4:5') as keyof typeof PITCH_BOUNDARY_CONFIGS;
  const resolution: VideoExportResolution = '1080p';
  const fps: 30 | 60 = VIDEO_FPS;
  const rawBox = phase.boundaryBox ?? null;
  const boundaryBox =
    rawBox && isBoundaryCropActive(rawBox) && rawBox.enabled !== false
      ? rawBox
      : null;
  const dims = resolveDimensions(aspectRatio, resolution, boundaryBox);
  const slidesDurationMs = calculateUnifiedTotalDuration(phase.slides);
  const cameraDurationMs =
    phase.directorCamera?.enabled &&
    phase.directorCamera.globalKeyframes.length > 0
      ? Math.max(...phase.directorCamera.globalKeyframes.map((k) => k.timeMs))
      : 0;
  const durationMs = Math.max(slidesDurationMs, cameraDurationMs);
  const durationInFrames = Math.max(1, Math.ceil((durationMs / 1000) * fps));

  return {
    ...dims,
    fps,
    durationInFrames,
    phase,
    boundaryBox,
    pitchTransform: null,
    pitchAppearance: project.pitchAppearance ?? DEFAULT_PITCH_APPEARANCE,
    screenBackground: project.screenBackground ?? null,
    photos: {},
    teamVisibility: 'both',
    resolution,
  };
}
