import { hasActiveDirectorCameraTrack } from '@/lib/tactical/engine/director-camera';
import { calculateUnifiedTotalDuration } from '@/lib/tactical/engine/slide-timing';
import {
  sharePayloadToNormalizedProject,
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
  type VideoExportResolution,
} from '@/lib/tactical/export/share-payload';
import { isBoundaryCropActive } from '@/lib/tactical/export/video-crop-calc';
import {
  type DomainTacticalPhase,
  type DomainTacticalProject,
  DomainTacticalProjectSchema,
  type Tactical25DOverlayOverrides,
  type VideoCameraPreset,
  type VideoRenderMode,
  type VideoRenderPresetConfig,
  type VideoVisualTheme,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  type BoundaryBox,
  DEFAULT_PITCH_APPEARANCE,
  type PitchAppearanceConfig,
  type ScreenBackgroundConfig,
} from '@/lib/types/tactical/pitch-config';
import {
  CANONICAL_BASE_DIMENSIONS,
  MAX_RENDER_BASE_EDGE,
  resolveDimensionsForMode,
  TACTICAL_25D_NATIVE_DIMENSIONS,
} from './tactical-video-dimensions';

export {
  CANONICAL_BASE_DIMENSIONS,
  MAX_RENDER_BASE_EDGE,
  TACTICAL_25D_NATIVE_DIMENSIONS,
};

type PitchTransform = NonNullable<TacticalExportSharePayload['pitchTransform']>;

export type TacticalVideoProps =
  | TacticalExportSharePayload
  | (DomainTacticalProject & { readonly phaseIndex?: number });

export const VIDEO_FPS = 60 as const;

export interface ResolvedVideoBrandMark {
  readonly prefix: string;
  readonly rest: string;
  readonly visible: boolean;
  readonly showCornerLogo: boolean;
  readonly showPitchWatermark: boolean;
}

const DEFAULT_VIDEO_BRAND: ResolvedVideoBrandMark = {
  prefix: 'wa',
  rest: 'ta',
  visible: true,
  showCornerLogo: true,
  showPitchWatermark: false,
};

function resolveVideoBrand(
  brand?: VideoRenderPresetConfig['brand'],
): ResolvedVideoBrandMark {
  if (!brand) {
    return DEFAULT_VIDEO_BRAND;
  }
  const showCornerLogo =
    brand.visible === false ? false : (brand.showCornerLogo ?? true);
  const showPitchWatermark =
    brand.visible === false ? false : (brand.showPitchWatermark ?? false);
  return {
    prefix: brand.prefix,
    rest: brand.rest,
    visible: brand.visible,
    showCornerLogo,
    showPitchWatermark,
  };
}

function resolveVideoPreset(candidate?: VideoRenderPresetConfig): {
  readonly renderMode: VideoRenderMode;
  readonly visualTheme: VideoVisualTheme;
  readonly cameraPreset: VideoCameraPreset;
  readonly brand: ResolvedVideoBrandMark;
  readonly autoSlideLabelCard: boolean;
} {
  return {
    renderMode: candidate?.renderMode ?? 'tactical_25d',
    visualTheme: candidate?.theme ?? 'blue_charcoal_v2',
    cameraPreset: candidate?.cameraPreset ?? 'auto_cinematic',
    brand: resolveVideoBrand(candidate?.brand),
    autoSlideLabelCard: candidate?.autoSlideLabelCard ?? false,
  };
}

export function resolveFramePitchTransformOverride(
  phase: DomainTacticalPhase,
  fallbackPitchTransform: PitchTransform | null,
): PitchTransform | null {
  if (hasActiveDirectorCameraTrack(phase.directorCamera)) {
    return null;
  }
  if (phase.slides.some((s) => s.pitchTransform !== undefined)) {
    return null;
  }
  return fallbackPitchTransform;
}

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
  readonly renderMode: VideoRenderMode;
  readonly visualTheme: VideoVisualTheme;
  readonly cameraPreset: VideoCameraPreset;
  readonly brand: ResolvedVideoBrandMark;
  readonly autoSlideLabelCard: boolean;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
}

function isSharePayloadInput(rawProps: unknown): boolean {
  return (
    typeof rawProps === 'object' &&
    rawProps !== null &&
    'scenes' in rawProps &&
    Array.isArray((rawProps as { scenes?: unknown }).scenes)
  );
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
    const resolution: VideoExportResolution = payload.resolution ?? '1080p';
    const fps: 30 | 60 = payload.exportFps ?? VIDEO_FPS;
    const rawBox =
      payload.boundaryBox === undefined
        ? phase.boundaryBox
        : payload.boundaryBox;
    const boundaryBox =
      rawBox && isBoundaryCropActive(rawBox) && rawBox.enabled !== false
        ? rawBox
        : null;
    const preset = resolveVideoPreset(
      payload.videoPreset ??
        phase.videoPreset ??
        normalized.project.videoPreset,
    );
    const dims = resolveDimensionsForMode(
      preset.renderMode,
      phase.aspectRatio,
      resolution,
      boundaryBox,
    );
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
      renderMode: preset.renderMode,
      visualTheme: preset.visualTheme,
      cameraPreset: preset.cameraPreset,
      brand: preset.brand,
      autoSlideLabelCard: preset.autoSlideLabelCard,
      overlayOverrides: payload.overlayOverrides ?? null,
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
  const resolution: VideoExportResolution = '1080p';
  const fps: 30 | 60 = VIDEO_FPS;
  const rawBox = phase.boundaryBox ?? null;
  const boundaryBox =
    rawBox && isBoundaryCropActive(rawBox) && rawBox.enabled !== false
      ? rawBox
      : null;
  const preset = resolveVideoPreset(phase.videoPreset ?? project.videoPreset);
  const dims = resolveDimensionsForMode(
    preset.renderMode,
    phase.aspectRatio,
    resolution,
    boundaryBox,
  );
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
    renderMode: preset.renderMode,
    visualTheme: preset.visualTheme,
    cameraPreset: preset.cameraPreset,
    brand: preset.brand,
    autoSlideLabelCard: preset.autoSlideLabelCard,
    overlayOverrides: null,
  };
}
