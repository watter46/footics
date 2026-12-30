/**
 * Deterministic layout resolution for 2.5D AI director beats, arrows, and callouts.
 * Pure TypeScript module with zero React/DOM dependencies.
 */

import { resolveTacticalVideoMetadata } from '@video/tactical-video-adapter';
import { resolveEffectiveSlideSegments } from '@/lib/tactical/engine/slide-timing';
import type {
  TacticalExportSharePayload,
  TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import type { Ai25DBeatMode, Ai25DBeatPatch } from './patch-schema';

export {
  extractSlidePlayerPitchPositions,
  type ResolveCalloutPositionParams,
  resolveArrowPitchPoints,
  resolveCalloutScreenPosition,
} from './patch-position-resolver';

export interface ExpandedBeatMeta {
  readonly beatId: string;
  readonly slideIndex: number;
  readonly sourceSlideIndex: number;
  readonly mode: Ai25DBeatMode;
}

export interface BeatPreviewFrameEntry extends ExpandedBeatMeta {
  readonly frame: number;
  readonly timeSec: number;
}

export interface BeatPreviewFramesManifest {
  readonly fps: 30 | 60;
  readonly durationInFrames: number;
  readonly beats: readonly BeatPreviewFrameEntry[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function expandBeatsToScenes(
  baseScenes: readonly TacticalSceneLike[],
  beats: readonly Ai25DBeatPatch[],
): {
  readonly scenes: TacticalSceneLike[];
  readonly beatMeta: readonly ExpandedBeatMeta[];
} {
  const scenes: TacticalSceneLike[] = [];
  const beatMeta: ExpandedBeatMeta[] = [];

  for (const beat of beats) {
    const source = baseScenes[beat.sourceSlideIndex];
    const cloned = structuredClone(source);
    const baseId =
      typeof cloned.id === 'string' && cloned.id.length > 0
        ? cloned.id
        : `slide-${beat.sourceSlideIndex}`;

    cloned.id = `${baseId}__beat_${beat.beatId}`;
    cloned.arrows = [];
    cloned.zones = [];
    cloned.callouts = [];

    if (beat.mode === 'hold') {
      cloned.transitionDurationMs = beat.transitionDurationMs ?? 0;
      cloned.pauseMs = beat.pauseMs ?? 1800;
    } else {
      if (beat.transitionDurationMs !== undefined) {
        cloned.transitionDurationMs = beat.transitionDurationMs;
      }
      if (beat.pauseMs !== undefined) {
        cloned.pauseMs = beat.pauseMs;
      }
      if (beat.preMoveMs !== undefined && beat.preMoveMs > 0) {
        cloned.preMoveMs = beat.preMoveMs;
      }
    }

    const slideIndex = scenes.length;
    scenes.push(cloned);
    beatMeta.push({
      beatId: beat.beatId,
      slideIndex,
      sourceSlideIndex: beat.sourceSlideIndex,
      mode: beat.mode,
    });
  }

  return { scenes, beatMeta };
}

export function computeBeatPreviewFrames(
  payload: TacticalExportSharePayload,
  beatMeta: readonly ExpandedBeatMeta[],
): BeatPreviewFramesManifest {
  const meta = resolveTacticalVideoMetadata(payload);
  const segs = resolveEffectiveSlideSegments(meta.phase.slides);
  const segBySlideIndex = new Map(segs.map((s) => [s.slideIndex, s]));
  const totalMs = (meta.durationInFrames / meta.fps) * 1000;

  const beats: BeatPreviewFrameEntry[] = beatMeta.map((entry) => {
    const seg =
      segs.length === 0
        ? {
            startTimeMs: 0,
            playerPreMoveMs: 0,
            playerMoveMs: 0,
            playerPauseMs: totalMs,
            effectiveDurationMs: totalMs,
          }
        : (segBySlideIndex.get(entry.slideIndex) ?? {
            startTimeMs: 0,
            playerPreMoveMs: 0,
            playerMoveMs: 0,
            playerPauseMs: 0,
            effectiveDurationMs: 0,
          });

    const baseSampleMs =
      seg.playerPauseMs > 0
        ? seg.startTimeMs +
          seg.playerPreMoveMs +
          seg.playerMoveMs +
          seg.playerPauseMs * 0.5
        : seg.startTimeMs + seg.effectiveDurationMs * 0.5;

    const minAfterFadeIn =
      seg.startTimeMs + Math.min(280, seg.effectiveDurationMs * 0.4);
    const maxBeforeFadeOut =
      seg.startTimeMs + Math.max(0, seg.effectiveDurationMs - 120);
    const sampleMs =
      minAfterFadeIn <= maxBeforeFadeOut
        ? clamp(baseSampleMs, minAfterFadeIn, maxBeforeFadeOut)
        : baseSampleMs;

    const frame = clamp(
      Math.round((sampleMs / 1000) * meta.fps),
      0,
      meta.durationInFrames - 1,
    );

    return {
      ...entry,
      frame,
      timeSec: frame / meta.fps,
    };
  });

  return {
    fps: meta.fps,
    durationInFrames: meta.durationInFrames,
    beats,
  };
}
