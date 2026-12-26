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
import type { AspectRatio } from '@/lib/types/tactical/primitives';

type PitchTransform = NonNullable<TacticalExportSharePayload['pitchTransform']>;

export type TacticalVideoProps =
  | TacticalExportSharePayload
  | (DomainTacticalProject & { readonly phaseIndex?: number });

export const VIDEO_FPS = 60 as const;

export const CANONICAL_BASE_DIMENSIONS: Record<
  VideoExportResolution,
  { readonly width: number; readonly height: number }
> = {
  '1080p': { width: 1920, height: 1080 },
  '2k': { width: 2560, height: 1440 },
};

export const MAX_RENDER_BASE_EDGE = 8192;

export const TACTICAL_25D_NATIVE_DIMENSIONS: Record<
  AspectRatio,
  Record<
    VideoExportResolution,
    { readonly width: number; readonly height: number }
  >
> = {
  '4:5': {
    '1080p': { width: 1080, height: 1350 },
    '2k': { width: 1440, height: 1800 },
  },
  '9:16': {
    '1080p': { width: 1080, height: 1920 },
    '2k': { width: 1440, height: 2560 },
  },
  '16:9': {
    '1080p': { width: 1920, height: 1080 },
    '2k': { width: 2560, height: 1440 },
  },
  '1:1': {
    '1080p': { width: 1080, height: 1080 },
    '2k': { width: 1440, height: 1440 },
  },
};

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
    renderMode: candidate?.renderMode ?? 'classic_2d',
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
  resolution: VideoExportResolution,
  boundaryBox: BoundaryBox | null,
): {
  width: number;
  height: number;
  renderBaseWidth: number;
  renderBaseHeight: number;
} {
  const base = CANONICAL_BASE_DIMENSIONS[resolution];

  if (!boundaryBox) {
    return {
      width: base.width,
      height: base.height,
      renderBaseWidth: base.width,
      renderBaseHeight: base.height,
    };
  }

  const cropW = (boundaryBox.width / 100) * base.width;
  const cropH = (boundaryBox.height / 100) * base.height;
  const cropAspect = cropW / Math.max(1, cropH);
  const shortTarget = base.height;
  const longCap = base.width;

  let rawW: number;
  let rawH: number;
  if (cropAspect >= 1) {
    rawH = shortTarget;
    rawW = shortTarget * cropAspect;
    if (rawW > longCap) {
      rawW = longCap;
      rawH = longCap / cropAspect;
    }
  } else {
    rawW = shortTarget;
    rawH = shortTarget / cropAspect;
    if (rawH > longCap) {
      rawH = longCap;
      rawW = longCap * cropAspect;
    }
  }

  const width = snapTo8Px(rawW);
  const height = snapTo8Px(rawH);

  let renderBaseWidth = Math.round(
    width / Math.max(0.01, boundaryBox.width / 100),
  );
  let renderBaseHeight = Math.round(
    height / Math.max(0.01, boundaryBox.height / 100),
  );

  const maxEdge = Math.max(renderBaseWidth, renderBaseHeight);
  if (maxEdge > MAX_RENDER_BASE_EDGE) {
    const factor = MAX_RENDER_BASE_EDGE / maxEdge;
    renderBaseWidth = Math.max(64, Math.round(renderBaseWidth * factor));
    renderBaseHeight = Math.max(64, Math.round(renderBaseHeight * factor));
  }

  return {
    width,
    height,
    renderBaseWidth,
    renderBaseHeight,
  };
}

function resolveDimensionsForMode(
  renderMode: VideoRenderMode,
  aspectRatio: AspectRatio,
  resolution: VideoExportResolution,
  boundaryBox: BoundaryBox | null,
): {
  width: number;
  height: number;
  renderBaseWidth: number;
  renderBaseHeight: number;
} {
  if (renderMode === 'tactical_25d' && boundaryBox === null) {
    const native = TACTICAL_25D_NATIVE_DIMENSIONS[aspectRatio][resolution];
    return {
      width: native.width,
      height: native.height,
      renderBaseWidth: native.width,
      renderBaseHeight: native.height,
    };
  }
  return resolveDimensions(resolution, boundaryBox);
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
    const rawBox = phase.boundaryBox ?? payload.boundaryBox ?? null;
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
