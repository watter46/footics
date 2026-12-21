import { compileSceneGraph } from '@/lib/tactical/compiler/compile-scene-graph';
import type { ResolvedSceneGraphDTO } from '@/lib/tactical/compiler/scene-graph-dto';
import { resolvePlaybackDurationMs } from '@/lib/tactical/engine/slide-timing';
import { evaluateTimelineFrame } from '@/lib/tactical/engine/timeline-evaluator';
import { isBoundaryCropActive } from '@/lib/tactical/export/video-crop-calc';
import { PITCH_BOUNDARY_CONFIGS } from '@/lib/tactical/shared/pitch-geometry';
import { generatePitchSvg } from '@/lib/tactical/shared/pitch-svg';
import { toMilliseconds } from '@/lib/types/tactical/branded';
import {
  type DomainTacticalPhase,
  type DomainTacticalProject,
  DomainTacticalProjectSchema,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  DEFAULT_PITCH_APPEARANCE,
  type PitchAppearanceConfig,
} from '@/lib/types/tactical/pitch-config';

export type TacticalVideoProps = DomainTacticalProject & {
  readonly phaseIndex?: number;
};

export const VIDEO_FPS = 60 as const;

export interface ResolvedVideoMetadata {
  readonly width: number;
  readonly height: number;
  readonly fps: typeof VIDEO_FPS;
  readonly durationInFrames: number;
  readonly phase: DomainTacticalPhase;
  readonly pitchAppearance: PitchAppearanceConfig;
}

export interface ResolvedVideoFrame {
  readonly sceneGraph: ResolvedSceneGraphDTO;
  readonly viewBox: string;
  readonly pitchSvg: string;
  readonly pitchBackgroundColor: string;
  readonly width: number;
  readonly height: number;
}

export function resolveTacticalVideoMetadata(
  rawProps: unknown,
): ResolvedVideoMetadata {
  if (
    rawProps === null ||
    typeof rawProps !== 'object' ||
    Array.isArray(rawProps)
  ) {
    DomainTacticalProjectSchema.parse(rawProps);
  }

  const { phaseIndex: rawPhaseIndex, ...projectInput } = rawProps as Record<
    string,
    unknown
  >;
  const project = DomainTacticalProjectSchema.parse(projectInput);

  const isValidIndex =
    typeof rawPhaseIndex === 'number' &&
    Number.isInteger(rawPhaseIndex) &&
    rawPhaseIndex >= 0 &&
    rawPhaseIndex < project.phases.length;
  const resolvedIdx = isValidIndex ? rawPhaseIndex : 0;
  const phase = project.phases[resolvedIdx];

  const boundaryConfig = PITCH_BOUNDARY_CONFIGS[phase.aspectRatio];
  const durationMs = resolvePlaybackDurationMs(phase.slides);
  const durationInFrames = Math.max(
    1,
    Math.ceil((durationMs / 1000) * VIDEO_FPS),
  );

  return {
    width: boundaryConfig.widthPx,
    height: boundaryConfig.heightPx,
    fps: VIDEO_FPS,
    durationInFrames,
    phase,
    pitchAppearance: project.pitchAppearance,
  };
}

export function resolveTacticalVideoFrame(
  phase: DomainTacticalPhase,
  frame: number,
  width: number,
  height: number,
  fps: number = VIDEO_FPS,
  pitchAppearance: PitchAppearanceConfig = DEFAULT_PITCH_APPEARANCE,
): ResolvedVideoFrame {
  const timeMs = toMilliseconds((Math.max(0, frame) / fps) * 1000);
  const evaluatedFrame = evaluateTimelineFrame(phase, timeMs);

  const normalizedFrame = {
    ...evaluatedFrame,
    slide: {
      ...evaluatedFrame.slide,
      pitchTransform: undefined,
    },
  };

  const sceneGraph = compileSceneGraph(normalizedFrame, null, {
    width,
    height,
  });

  const box = phase.boundaryBox;
  const viewBox = isBoundaryCropActive(box)
    ? `${(box.x / 100) * width} ${(box.y / 100) * height} ${(box.width / 100) * width} ${(box.height / 100) * height}`
    : `0 0 ${width} ${height}`;

  const pitchSvg = generatePitchSvg(phase.aspectRatio, {
    onlyMarkings: true,
    strokeColor: pitchAppearance.lineColor,
    strokeWidth: pitchAppearance.lineWidth,
    strokeOpacity: pitchAppearance.lineOpacity,
  });

  return {
    sceneGraph,
    viewBox,
    pitchSvg,
    pitchBackgroundColor: pitchAppearance.overlayColor,
    width,
    height,
  };
}
