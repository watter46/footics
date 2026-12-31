/**
 * Camera keyframe construction, pitch bounds validation, error formatting,
 * and overlayOverrides merging helpers for AI-generated 2.5D patches.
 */

import type { resolveEffectiveSlideSegments } from '@/lib/tactical/engine/slide-timing';
import type {
  TacticalExportSharePayload,
  TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import type {
  FocusBadgeBehavior,
  FocusBadgeMode,
  MotionTrailMode,
  Tactical25DBeatDisplayOverride,
  Tactical25DCameraKeyframeOverride,
} from '@/lib/types/tactical/domain-hierarchy';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import { type PitchLayout25D, resolveBeatCameraKeyframe } from '../projection';
import type { Ai25DPatch } from './patch-schema';

export type Tactical25DOverlayOverrides = NonNullable<
  TacticalExportSharePayload['overlayOverrides']
>;
export type BeatCamera = NonNullable<Ai25DPatch['beats']>[number]['camera'];

export interface BuildBeatCameraKeyframesParams {
  readonly beats: readonly NonNullable<Ai25DPatch['beats']>[number][];
  readonly segments: readonly ReturnType<
    typeof resolveEffectiveSlideSegments
  >[number][];
  readonly layout: PitchLayout25D;
}

export interface OverlayOverrideEntryLike {
  readonly sourceSlideIndex: number;
  readonly showFocusBadge?: boolean;
  readonly focusBadgeMode?: FocusBadgeMode;
  readonly focusBadgeBehavior?: FocusBadgeBehavior;
  readonly focusBadgeEndWithArrows?: boolean;
  readonly dimOthersOpacity?: number;
  readonly motionTrail?: MotionTrailMode;
  readonly motionTrailFadeAfterMove?: boolean;
  readonly labeledPlayerIds?: readonly string[];
}

export interface BuildOverlayOverridesParams {
  readonly baseOverlayOverrides: Tactical25DOverlayOverrides | undefined;
  readonly patch: Ai25DPatch;
  readonly entries: readonly OverlayOverrideEntryLike[];
  readonly nextScenes: TacticalSceneLike[];
  readonly isBeatsMode: boolean;
}

const PATCH_GLOBAL_KEYS = [
  'focusBadgeMode',
  'focusBadgeBehavior',
  'focusBadgeEndWithArrows',
  'dimOthersOpacity',
  'showProgressBar',
  'motionTrail',
  'motionTrailFadeAfterMove',
] as const;
const SLIDE_OVERRIDE_KEYS = [
  'showFocusBadge',
  'focusBadgeMode',
  'focusBadgeBehavior',
  'focusBadgeEndWithArrows',
  'dimOthersOpacity',
  'motionTrail',
  'motionTrailFadeAfterMove',
] as const;

export function isInsidePitchBounds(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

export function getSlidePlayerIds(scene: TacticalSceneLike): Set<string> {
  const ids = new Set<string>();
  const players = scene.players;
  if (!players) return ids;
  if (Array.isArray(players)) {
    for (const p of players) {
      if (p && p.id !== undefined) ids.add(String(p.id));
    }
  } else {
    for (const [key, p] of Object.entries(players)) {
      ids.add(p?.id !== undefined ? String(p.id) : key);
    }
  }
  return ids;
}

export function hasSignificantCameraDelta(
  prev: BeatCamera | undefined,
  next: BeatCamera | undefined,
): boolean {
  const prevFocus = prev?.focusPitch ?? { x: 50, y: 50 };
  const nextFocus = next?.focusPitch ?? { x: 50, y: 50 };
  return (
    Math.abs((next?.zoom ?? 1.0) - (prev?.zoom ?? 1.0)) >= 0.05 ||
    Math.abs((next?.tilt ?? 43) - (prev?.tilt ?? 43)) >= 3 ||
    Math.abs((next?.yaw ?? 0) - (prev?.yaw ?? 0)) >= 3 ||
    Math.hypot(nextFocus.x - prevFocus.x, nextFocus.y - prevFocus.y) >= 2
  );
}

export function resolveHoldCameraTransitionMs(
  prev: BeatCamera | undefined,
  next: BeatCamera | undefined,
): number {
  if (!hasSignificantCameraDelta(prev, next)) return 0;
  const tiltDelta = Math.abs((next?.tilt ?? 43) - (prev?.tilt ?? 43));
  const zoomDelta = Math.abs((next?.zoom ?? 1.0) - (prev?.zoom ?? 1.0));
  return tiltDelta >= 25 || zoomDelta >= 0.3 ? 780 : 480;
}

export function buildBeatCameraKeyframes(
  params: BuildBeatCameraKeyframesParams,
): Tactical25DCameraKeyframeOverride[] {
  const { beats, segments, layout } = params;
  const segBySlideIndex = new Map(segments.map((s) => [s.slideIndex, s]));
  const keyframes: Tactical25DCameraKeyframeOverride[] = [];
  const clamp = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(max, v));

  const pushKf = (
    timeSec: number,
    camera: BeatCamera,
    easing?: 'ease-in-out' | 'ease-out',
  ) => {
    const prev = keyframes[keyframes.length - 1];
    if (prev && timeSec <= prev.timeSec + 1e-6) return;
    keyframes.push(
      resolveBeatCameraKeyframe({ timeSec, camera, layout, easing }),
    );
  };

  let prevEndCamera: BeatCamera | undefined;
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    const seg = segBySlideIndex.get(i);
    if (!seg) continue;

    const startSec = seg.startTimeMs / 1000;
    const moveEndSec =
      (seg.startTimeMs + seg.playerPreMoveMs + seg.playerMoveMs) / 1000;
    const endSec = (seg.startTimeMs + seg.effectiveDurationMs) / 1000;

    let holdStartSec: number;
    if (beat.camera?.introFrom) {
      pushKf(startSec, { ...beat.camera, ...beat.camera.introFrom });
      const introEndSec = Math.min(
        endSec,
        startSec + (beat.camera.introDurationMs ?? 700) / 1000,
      );
      pushKf(introEndSec, beat.camera);
      holdStartSec = introEndSec;
    } else if (beat.mode === 'hold' && i > 0 && moveEndSec <= startSec + 1e-6) {
      const resolvedTransitionMs =
        beat.cameraTransitionMs ??
        resolveHoldCameraTransitionMs(prevEndCamera, beat.camera);
      const camTransEndSec = Math.min(
        endSec,
        startSec + resolvedTransitionMs / 1000,
      );
      if (resolvedTransitionMs > 0 && camTransEndSec > startSec + 1e-6) {
        pushKf(
          camTransEndSec,
          beat.camera,
          beat.cameraTransitionEasing ?? 'ease-in-out',
        );
        holdStartSec = camTransEndSec;
      } else {
        holdStartSec = resolvedTransitionMs > 0 ? startSec : moveEndSec;
      }
    } else {
      if (keyframes.length === 0) pushKf(startSec, beat.camera);
      if (moveEndSec > startSec + 1e-6) pushKf(moveEndSec, beat.camera);
      holdStartSec = moveEndSec;
    }

    let beatEndCamera: BeatCamera | undefined = beat.camera;
    if (endSec > holdStartSec + 1e-6) {
      const drift = beat.camera?.drift;
      if (drift === 'subtle_orbit') {
        beatEndCamera = {
          ...beat.camera,
          yaw: clamp(
            (beat.camera?.yaw ?? 0) + (i % 2 === 0 ? 2.5 : -2.5),
            -35,
            35,
          ),
        };
      } else if (drift === 'slow_push') {
        beatEndCamera = {
          ...beat.camera,
          zoom: Math.min(2.0, (beat.camera?.zoom ?? 1.0) + 0.03),
        };
      }
      pushKf(endSec, beatEndCamera);
    }
    prevEndCamera = beatEndCamera;
  }

  return keyframes;
}

export function formatNormalizeError(err: unknown): string[] {
  if (err && typeof err === 'object' && 'issues' in err) {
    const raw = (err as { issues?: unknown }).issues;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((i: { path?: readonly unknown[]; message?: unknown }) => {
        const p = Array.isArray(i.path) ? i.path.map(String).join('.') : '';
        const msg =
          typeof i.message === 'string' ? i.message : 'Invalid payload';
        return `normalize:${p || 'root'}: ${msg}`;
      });
    }
  }
  return [`normalize: ${err instanceof Error ? err.message : String(err)}`];
}

const CANVAS_DIMS: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
};

export function resolveCanvasDims(aspectRatio: AspectRatio) {
  return CANVAS_DIMS[aspectRatio] ?? CANVAS_DIMS['4:5'];
}

function pickDefined<T extends object>(obj: T, keys: readonly (keyof T)[]) {
  return Object.fromEntries(
    keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]),
  );
}

export function buildOverlayOverridesFromPatch(
  params: BuildOverlayOverridesParams,
): Tactical25DOverlayOverrides | undefined {
  const { baseOverlayOverrides, patch, entries, nextScenes, isBeatsMode } =
    params;
  let nextOverlayOverrides = patch.overlayOverrides ?? baseOverlayOverrides;
  let collectedSlideOverrides: Record<
    string,
    Tactical25DBeatDisplayOverride
  > | null = null;

  for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
    const entry = entries[entryIdx];
    const hasSlideKey = SLIDE_OVERRIDE_KEYS.some((k) => entry[k] !== undefined);
    if (!hasSlideKey && entry.labeledPlayerIds === undefined) continue;
    const targetIdx = isBeatsMode ? entryIdx : entry.sourceSlideIndex;
    const scene = nextScenes[targetIdx];
    const sceneId =
      typeof scene.id === 'string' && scene.id.length > 0
        ? scene.id
        : `slide-${targetIdx}`;
    if (scene.id !== sceneId) nextScenes[targetIdx] = { ...scene, id: sceneId };
    const mergedEntry: Tactical25DBeatDisplayOverride = {
      ...nextOverlayOverrides?.slideOverrides?.[sceneId],
      ...pickDefined(entry, SLIDE_OVERRIDE_KEYS),
      ...(entry.labeledPlayerIds !== undefined
        ? { labeledPlayerIds: [...entry.labeledPlayerIds] }
        : {}),
    };
    if (!collectedSlideOverrides) {
      collectedSlideOverrides = { ...nextOverlayOverrides?.slideOverrides };
    }
    collectedSlideOverrides[sceneId] = mergedEntry;
  }

  const patchGlobals = pickDefined(patch, PATCH_GLOBAL_KEYS);
  if (
    Object.keys(patchGlobals).length > 0 ||
    collectedSlideOverrides !== null
  ) {
    nextOverlayOverrides = {
      ...nextOverlayOverrides,
      ...patchGlobals,
      ...(collectedSlideOverrides !== null
        ? { slideOverrides: collectedSlideOverrides }
        : {}),
    };
  }
  return nextOverlayOverrides;
}
