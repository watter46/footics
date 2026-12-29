/**
 * Applies and deterministically validates an AI-generated 2.5D patch
 * against a TacticalExportSharePayload without mutating base player/ball/photo data.
 */

import { resolveEffectiveSlideSegments } from '@/lib/tactical/engine/slide-timing';
import {
  sharePayloadToNormalizedProject,
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
  type TacticalPlayerLike,
  type TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type {
  DomainArrowAnnotation,
  DomainCallout,
  DomainZoneAnnotation,
} from '@/lib/types/tactical/domain-entities';
import type {
  FocusBadgeBehavior,
  FocusBadgeMode,
  MotionTrailMode,
  Tactical25DArrowTimingOverride,
  Tactical25DBeatDisplayOverride,
  Tactical25DCameraKeyframeOverride,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  type ConnectLine,
  ConnectLineSchema,
} from '@/lib/types/tactical/effect-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import {
  type PinOverlapWarning,
  validatePhasePinDistances,
} from '../pin-validator';
import {
  type PitchLayout25D,
  type PitchLocalPoint,
  pitchLocalToScreenNorm,
  resolveBeatCameraKeyframe,
  resolvePitchLayout25D,
  scaleZoneDimsFromPitchLocal,
} from '../projection';
import {
  type ExpandedBeatMeta,
  expandBeatsToScenes,
  extractSlidePlayerPitchPositions,
  resolveArrowPitchPoints,
  resolveCalloutScreenPosition,
} from './deterministic-layout';
import {
  type Ai25DArrowPatch,
  type Ai25DCalloutPatch,
  type Ai25DPatch,
  Ai25DPatchSchema,
  type Ai25DZonePatch,
} from './patch-schema';

export type { Ai25DPatch, ExpandedBeatMeta };

export interface Apply25DPatchResult {
  readonly ok: boolean;
  readonly payload?: TacticalExportSharePayload;
  readonly beatMeta?: readonly ExpandedBeatMeta[];
  readonly errors: readonly string[];
  readonly pinWarnings: readonly PinOverlapWarning[];
}

const PITCH_MIN = 2;
const PITCH_MAX = 98;
const MAX_CALLOUTS_PER_ENTRY = 1;
const MAX_ARROWS_PER_ENTRY = 3;
const MAX_ZONES_PER_ENTRY = 2;

function isInsidePitchBounds(value: number): boolean {
  return value >= PITCH_MIN && value <= PITCH_MAX;
}

function getSlidePlayerIds(scene: TacticalSceneLike): Set<string> {
  const ids = new Set<string>();
  const players = scene.players;
  if (!players) return ids;

  if (Array.isArray(players)) {
    for (const p of players) {
      if (p && p.id !== undefined) {
        ids.add(String(p.id));
      }
    }
  } else {
    for (const [key, p] of Object.entries(players)) {
      ids.add(p?.id !== undefined ? String(p.id) : key);
    }
  }
  return ids;
}

function getTrajectoryFromScene(
  scene: TacticalSceneLike | undefined,
  arrow: Ai25DArrowPatch,
):
  | {
      readonly controlPoint?: { readonly x: number; readonly y: number };
      readonly curveOffset?: number;
    }
  | undefined {
  if (!scene) return undefined;
  if (arrow.kind === 'pass') {
    const ball = scene.ball as { trajectory?: unknown } | undefined;
    const traj = ball?.trajectory;
    return traj && typeof traj === 'object'
      ? (traj as {
          controlPoint?: { x: number; y: number };
          curveOffset?: number;
        })
      : undefined;
  }
  if (!arrow.sourcePlayerId || !scene.players) return undefined;
  const players = scene.players;
  let targetPlayer: unknown;
  if (Array.isArray(players)) {
    targetPlayer = players.find(
      (p) => p && String(p.id) === arrow.sourcePlayerId,
    );
  } else {
    targetPlayer =
      players[arrow.sourcePlayerId] ??
      Object.values(players).find(
        (p) => p && String(p.id) === arrow.sourcePlayerId,
      );
  }
  if (!targetPlayer || typeof targetPlayer !== 'object') return undefined;
  const traj = (targetPlayer as { trajectory?: unknown }).trajectory;
  return traj && typeof traj === 'object'
    ? (traj as {
        controlPoint?: { x: number; y: number };
        curveOffset?: number;
      })
    : undefined;
}

function resolveInheritedControlPoint(
  scene: TacticalSceneLike | undefined,
  arrow: Ai25DArrowPatch,
  screenPoints: readonly { readonly x: number; readonly y: number }[],
):
  | {
      x: ReturnType<typeof clampToScreenNorm>;
      y: ReturnType<typeof clampToScreenNorm>;
    }
  | undefined {
  const traj = getTrajectoryFromScene(scene, arrow);
  if (!traj) return undefined;

  if (
    traj.controlPoint &&
    typeof traj.controlPoint.x === 'number' &&
    Number.isFinite(traj.controlPoint.x) &&
    typeof traj.controlPoint.y === 'number' &&
    Number.isFinite(traj.controlPoint.y)
  ) {
    return {
      x: clampToScreenNorm(traj.controlPoint.x),
      y: clampToScreenNorm(traj.controlPoint.y),
    };
  }

  if (
    typeof traj.curveOffset === 'number' &&
    Number.isFinite(traj.curveOffset) &&
    traj.curveOffset !== 0 &&
    screenPoints.length >= 2
  ) {
    const start = screenPoints[0];
    const end = screenPoints[screenPoints.length - 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) {
      const nx = -dy / len;
      const ny = dx / len;
      const midX = (start.x + end.x) * 0.5;
      const midY = (start.y + end.y) * 0.5;
      return {
        x: clampToScreenNorm(midX + nx * traj.curveOffset),
        y: clampToScreenNorm(midY + ny * traj.curveOffset),
      };
    }
  }

  return undefined;
}

function convertArrowPatch(
  arrow: Ai25DArrowPatch,
  resolvedPoints: readonly PitchLocalPoint[],
  aspectRatio: AspectRatio,
  sourceScene?: TacticalSceneLike,
): DomainArrowAnnotation {
  const points = resolvedPoints.map((pt) => {
    const mapped = pitchLocalToScreenNorm(pt, aspectRatio);
    return {
      x: clampToScreenNorm(mapped.x),
      y: clampToScreenNorm(mapped.y),
    };
  });

  let controlPoint:
    | {
        x: ReturnType<typeof clampToScreenNorm>;
        y: ReturnType<typeof clampToScreenNorm>;
      }
    | undefined;
  let inheritedFromTrajectory = false;

  if (arrow.controlPoint) {
    const mapped = pitchLocalToScreenNorm(arrow.controlPoint, aspectRatio);
    controlPoint = {
      x: clampToScreenNorm(mapped.x),
      y: clampToScreenNorm(mapped.y),
    };
  } else if (arrow.inheritTrajectory === true || arrow.points === undefined) {
    const inherited = resolveInheritedControlPoint(sourceScene, arrow, points);
    if (inherited) {
      controlPoint = inherited;
      inheritedFromTrajectory = true;
    }
  }

  const curveType =
    arrow.curveType ?? (inheritedFromTrajectory ? 'arc' : 'straight');

  if (arrow.kind === 'man_mark') {
    return {
      id: arrow.id,
      annotationType: 'arrow',
      arrowType: 'defend',
      curveType,
      points,
      ...(controlPoint ? { controlPoint } : {}),
      color: '#F59E0B',
      strokeWidth: 2,
      dashArray: [6, 5],
      startMarker: 'dot',
      endMarker: 'dot',
      sourcePlayerId: arrow.sourcePlayerId,
      targetPlayerId: arrow.targetPlayerId,
    };
  }

  const resolvedLofted =
    arrow.lofted !== undefined
      ? arrow.lofted
      : arrow.kind === 'pass' &&
          arrow.inheritTrajectory !== false &&
          sourceScene?.ball?.trajectory?.lofted === true
        ? true
        : undefined;

  return {
    id: arrow.id,
    annotationType: 'arrow',
    arrowType: arrow.kind,
    curveType,
    points,
    ...(controlPoint ? { controlPoint } : {}),
    color:
      arrow.kind === 'pass'
        ? '#F8FAFC'
        : arrow.kind === 'dribble'
          ? '#38BDF8'
          : '#FDE047',
    strokeWidth: 3,
    dashArray: arrow.kind === 'move' ? [8, 6] : [],
    startMarker: 'none',
    endMarker: 'arrow',
    sourcePlayerId: arrow.sourcePlayerId,
    targetPlayerId: arrow.targetPlayerId,
    ...(resolvedLofted !== undefined ? { lofted: resolvedLofted } : {}),
  };
}

const DEFAULT_HOLD_CAMERA_TRANSITION_MS = 400;

type BeatCamera = NonNullable<Ai25DPatch['beats']>[number]['camera'];

function hasSignificantCameraDelta(
  prev: BeatCamera | undefined,
  next: BeatCamera | undefined,
): boolean {
  const prevZoom = prev?.zoom ?? 1.0;
  const nextZoom = next?.zoom ?? 1.0;
  const prevTilt = prev?.tilt ?? 43;
  const nextTilt = next?.tilt ?? 43;
  const prevYaw = prev?.yaw ?? 0;
  const nextYaw = next?.yaw ?? 0;
  const prevFocus = prev?.focusPitch ?? { x: 50, y: 50 };
  const nextFocus = next?.focusPitch ?? { x: 50, y: 50 };
  return (
    Math.abs(nextZoom - prevZoom) >= 0.05 ||
    Math.abs(nextTilt - prevTilt) >= 3 ||
    Math.abs(nextYaw - prevYaw) >= 3 ||
    Math.hypot(nextFocus.x - prevFocus.x, nextFocus.y - prevFocus.y) >= 2
  );
}

function buildBeatCameraKeyframes(params: {
  readonly beats: readonly NonNullable<Ai25DPatch['beats']>[number][];
  readonly segments: readonly ReturnType<
    typeof resolveEffectiveSlideSegments
  >[number][];
  readonly layout: PitchLayout25D;
}): Tactical25DCameraKeyframeOverride[] {
  const { beats, segments, layout } = params;
  const segBySlideIndex = new Map(segments.map((s) => [s.slideIndex, s]));
  const keyframes: Tactical25DCameraKeyframeOverride[] = [];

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

  const clamp = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(max, v));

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
      const introPose = {
        ...beat.camera,
        ...beat.camera.introFrom,
      };
      pushKf(startSec, introPose);
      const introDurationSec = (beat.camera.introDurationMs ?? 700) / 1000;
      const introEndSec = Math.min(endSec, startSec + introDurationSec);
      pushKf(introEndSec, beat.camera);
      holdStartSec = introEndSec;
    } else if (beat.mode === 'hold' && i > 0 && moveEndSec <= startSec + 1e-6) {
      const resolvedTransitionMs =
        beat.cameraTransitionMs ??
        (hasSignificantCameraDelta(prevEndCamera, beat.camera)
          ? DEFAULT_HOLD_CAMERA_TRANSITION_MS
          : 0);
      if (resolvedTransitionMs > 0) {
        const camTransEndSec = Math.min(
          endSec,
          startSec + resolvedTransitionMs / 1000,
        );
        if (camTransEndSec > startSec + 1e-6) {
          pushKf(camTransEndSec, beat.camera, 'ease-out');
          holdStartSec = camTransEndSec;
        } else {
          holdStartSec = startSec;
        }
      } else {
        holdStartSec = moveEndSec;
      }
    } else {
      if (keyframes.length === 0) {
        pushKf(startSec, beat.camera);
      }
      if (moveEndSec > startSec + 1e-6) {
        pushKf(moveEndSec, beat.camera);
      }
      holdStartSec = moveEndSec;
    }

    let beatEndCamera: BeatCamera | undefined = beat.camera;
    if (endSec > holdStartSec + 1e-6) {
      const drift = beat.camera?.drift;
      if (drift === 'subtle_orbit') {
        const baseYaw = beat.camera?.yaw ?? 0;
        const deltaYaw = i % 2 === 0 ? 2.5 : -2.5;
        beatEndCamera = {
          ...beat.camera,
          yaw: clamp(baseYaw + deltaYaw, -35, 35),
        };
        pushKf(endSec, beatEndCamera);
      } else if (drift === 'slow_push') {
        const baseZoom = beat.camera?.zoom ?? 1.0;
        beatEndCamera = {
          ...beat.camera,
          zoom: Math.min(2.0, baseZoom + 0.03),
        };
        pushKf(endSec, beatEndCamera);
      } else {
        pushKf(endSec, beat.camera);
      }
    }
    prevEndCamera = beatEndCamera;
  }

  return keyframes;
}

function convertZonePatch(
  zone: Ai25DZonePatch,
  aspectRatio: AspectRatio,
): DomainZoneAnnotation {
  const center = pitchLocalToScreenNorm({ x: zone.x, y: zone.y }, aspectRatio);
  const dims = scaleZoneDimsFromPitchLocal(
    { width: zone.width, height: zone.height },
    aspectRatio,
  );

  if (zone.kind === 'block') {
    return {
      id: zone.id,
      annotationType: 'zone',
      shapeType: 'rect',
      zoneType: 'buildup',
      x: clampToScreenNorm(center.x),
      y: clampToScreenNorm(center.y),
      width: dims.width,
      height: dims.height,
      rotation: zone.rotation ?? 0,
      color: '#94A3B8',
      opacity: 0.14,
      strokeColor: '#CBD5E1',
      strokeWidth: 2,
      label: zone.label,
    };
  }

  if (zone.kind === 'danger') {
    return {
      id: zone.id,
      annotationType: 'zone',
      shapeType: 'ellipse',
      zoneType: 'danger',
      x: clampToScreenNorm(center.x),
      y: clampToScreenNorm(center.y),
      width: dims.width,
      height: dims.height,
      rotation: zone.rotation ?? 0,
      color: '#EF4444',
      opacity: 0.35,
      strokeWidth: 0,
      label: zone.label,
      targetPlayerId: zone.targetPlayerId,
    };
  }

  return {
    id: zone.id,
    annotationType: 'zone',
    shapeType: 'ellipse',
    zoneType: 'space',
    x: clampToScreenNorm(center.x),
    y: clampToScreenNorm(center.y),
    width: dims.width,
    height: dims.height,
    rotation: zone.rotation ?? 0,
    color: '#4ADE80',
    opacity: 0.32,
    strokeWidth: 0,
    label: zone.label,
    targetPlayerId: zone.targetPlayerId,
  };
}

function convertCalloutPatch(
  callout: Ai25DCalloutPatch,
  aspectRatio: AspectRatio,
  resolvedPos: { readonly screenX: number; readonly screenY: number },
): DomainCallout {
  const targetPitch = callout.targetPitch
    ? (() => {
        const mapped = pitchLocalToScreenNorm(callout.targetPitch, aspectRatio);
        return {
          x: clampToScreenNorm(mapped.x),
          y: clampToScreenNorm(mapped.y),
        };
      })()
    : undefined;

  return {
    id: callout.id,
    lines: [...callout.lines],
    phase: callout.phase,
    screenX: resolvedPos.screenX,
    screenY: resolvedPos.screenY,
    targetPlayerId: callout.targetPlayerId,
    targetPitch,
    targetRing: callout.targetRing ?? false,
  };
}

function mergeConnectLines(
  fromPlayerId: string,
  existing: unknown,
  additions: readonly string[],
): ConnectLine[] {
  const result: ConnectLine[] = [];
  const seenToPlayerIds = new Set<string>();

  if (Array.isArray(existing)) {
    for (const item of existing) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        continue;
      }
      const rec = item as Record<string, unknown>;
      if (typeof rec.toPlayerId !== 'string') {
        continue;
      }
      const toPlayerId = rec.toPlayerId;
      if (seenToPlayerIds.has(toPlayerId)) {
        continue;
      }
      const candidate = {
        ...rec,
        id:
          typeof rec.id === 'string' && rec.id.length > 0
            ? rec.id
            : `ai-cl-${fromPlayerId}-${toPlayerId}`,
        toPlayerId,
      };
      const parsed = ConnectLineSchema.safeParse(candidate);
      if (parsed.success) {
        result.push(parsed.data);
        seenToPlayerIds.add(toPlayerId);
      }
    }
  }

  for (const toPlayerId of additions) {
    if (seenToPlayerIds.has(toPlayerId)) {
      continue;
    }
    result.push({
      id: `ai-cl-${fromPlayerId}-${toPlayerId}`,
      toPlayerId,
      lineStyle: 'solid',
      color: '#ffffff',
      strokeWidth: 3.5,
      visible: true,
    });
    seenToPlayerIds.add(toPlayerId);
  }

  return result;
}

function formatNormalizeError(err: unknown): string[] {
  if (
    err &&
    typeof err === 'object' &&
    'issues' in err &&
    Array.isArray((err as { issues?: unknown }).issues)
  ) {
    const issues = (
      err as {
        issues: ReadonlyArray<{ path?: readonly unknown[]; message?: unknown }>;
      }
    ).issues;
    if (issues.length > 0) {
      return issues.map((issue) => {
        const pathStr = Array.isArray(issue.path)
          ? issue.path.map(String).join('.') || 'root'
          : 'root';
        const message =
          typeof issue.message === 'string'
            ? issue.message
            : 'Invalid normalized payload';
        return `normalize:${pathStr}: ${message}`;
      });
    }
  }
  if (err instanceof Error) {
    return [`normalize: ${err.message}`];
  }
  return [`normalize: ${String(err)}`];
}

function applyPlayerPatches(
  players: TacticalSceneLike['players'],
  focusSet: ReadonlySet<string>,
  connectMap: ReadonlyMap<string, readonly string[]>,
): TacticalSceneLike['players'] {
  if (!players || (focusSet.size === 0 && connectMap.size === 0)) {
    return players;
  }

  const patchOne = (
    p: TacticalPlayerLike,
    fallbackId?: string,
  ): TacticalPlayerLike => {
    const id = p.id !== undefined ? String(p.id) : (fallbackId ?? '');
    const needsFocus = focusSet.has(id);
    const additions = connectMap.get(id);
    if (!needsFocus && !additions) {
      return p;
    }

    const updated: TacticalPlayerLike = { ...p };
    if (needsFocus) {
      updated.focus = { enabled: true };
    }
    if (additions && additions.length > 0) {
      const existingRaw = (p as { connectLines?: unknown }).connectLines;
      updated.connectLines = mergeConnectLines(id, existingRaw, additions);
    }
    return updated;
  };

  if (Array.isArray(players)) {
    return players.map((p) => patchOne(p));
  }

  const next: Record<string, TacticalPlayerLike> = {};
  for (const [key, p] of Object.entries(players)) {
    next[key] = patchOne(p, key);
  }
  return next;
}

function resolveCanvasDims(aspectRatio: AspectRatio): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
    default:
      return { width: 1080, height: 1350 };
  }
}

export function applyAndValidateAi25DPatch(
  basePayload: TacticalExportSharePayload,
  rawPatch: unknown,
  options?: { readonly clearBoundaryBox?: boolean },
): Apply25DPatchResult {
  const parsedPatch = Ai25DPatchSchema.safeParse(rawPatch);
  if (!parsedPatch.success) {
    const errors = parsedPatch.error.issues.map(
      (issue) => `schema:${issue.path.join('.') || 'root'}: ${issue.message}`,
    );
    return { ok: false, errors, pinWarnings: [] };
  }

  const patch = parsedPatch.data;
  const errors: string[] = [];
  const slideCount = basePayload.scenes.length;
  const aspectRatio = basePayload.aspectRatio;

  const allPhasePlayerIds = new Set<string>();
  const slidePlayerIdsList = basePayload.scenes.map((scene) => {
    const ids = getSlidePlayerIds(scene);
    for (const id of ids) allPhasePlayerIds.add(id);
    return ids;
  });
  const slidePlayerPositionsList = basePayload.scenes.map((scene) =>
    extractSlidePlayerPitchPositions(scene, aspectRatio),
  );

  interface NormalizedEntry {
    readonly key: string;
    readonly sourceSlideIndex: number;
    readonly callouts: readonly Ai25DCalloutPatch[];
    readonly arrows: readonly Ai25DArrowPatch[];
    readonly zones: readonly Ai25DZonePatch[];
    readonly focusPlayerIds: readonly string[];
    readonly labeledPlayerIds?: readonly string[];
    readonly connectLines: readonly {
      readonly fromPlayerId: string;
      readonly toPlayerId: string;
    }[];
    readonly showFocusBadge?: boolean;
    readonly focusBadgeMode?: FocusBadgeMode;
    readonly focusBadgeBehavior?: FocusBadgeBehavior;
    readonly dimOthersOpacity?: number;
    readonly motionTrail?: MotionTrailMode;
    readonly motionTrailFadeAfterMove?: boolean;
  }

  const isBeatsMode = patch.beats !== undefined;
  const entries: NormalizedEntry[] = [];

  if (patch.beats) {
    const seenBeatIds = new Set<string>();
    let prevSourceSlideIndex = -1;
    for (let i = 0; i < patch.beats.length; i++) {
      const beat = patch.beats[i];
      if (seenBeatIds.has(beat.beatId)) {
        errors.push(`beats[${i}]: duplicate beatId "${beat.beatId}"`);
      } else {
        seenBeatIds.add(beat.beatId);
      }

      if (i > 0 && beat.sourceSlideIndex < prevSourceSlideIndex) {
        errors.push(
          `beats[${i}]: sourceSlideIndex ${beat.sourceSlideIndex} must be >= previous ${prevSourceSlideIndex} (monotonic non-decreasing)`,
        );
      }
      prevSourceSlideIndex = beat.sourceSlideIndex;

      entries.push({
        key: `beat[${beat.beatId}]`,
        sourceSlideIndex: beat.sourceSlideIndex,
        callouts: beat.callouts ?? [],
        arrows: beat.arrows ?? [],
        zones: beat.zones ?? [],
        focusPlayerIds: beat.focusPlayerIds ?? [],
        labeledPlayerIds: beat.labeledPlayerIds,
        connectLines: beat.connectLines ?? [],
        showFocusBadge: beat.showFocusBadge,
        focusBadgeMode: beat.focusBadgeMode,
        focusBadgeBehavior: beat.focusBadgeBehavior,
        dimOthersOpacity: beat.dimOthersOpacity,
        motionTrail: beat.motionTrail,
        motionTrailFadeAfterMove: beat.motionTrailFadeAfterMove,
      });
    }
  } else {
    for (const slidePatch of patch.slides ?? []) {
      entries.push({
        key: `slide[${slidePatch.slideIndex}]`,
        sourceSlideIndex: slidePatch.slideIndex,
        callouts: slidePatch.callouts ?? [],
        arrows: slidePatch.arrows ?? [],
        zones: slidePatch.zones ?? [],
        focusPlayerIds: slidePatch.focusPlayerIds ?? [],
        labeledPlayerIds: slidePatch.labeledPlayerIds,
        connectLines: slidePatch.connectLines ?? [],
        showFocusBadge: slidePatch.showFocusBadge,
        focusBadgeMode: slidePatch.focusBadgeMode,
        focusBadgeBehavior: slidePatch.focusBadgeBehavior,
        dimOthersOpacity: slidePatch.dimOthersOpacity,
        motionTrail: slidePatch.motionTrail,
        motionTrailFadeAfterMove: slidePatch.motionTrailFadeAfterMove,
      });
    }
  }

  const resolvedArrowPointsByEntry: Array<
    Map<string, readonly PitchLocalPoint[]>
  > = entries.map(() => new Map());

  for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
    const entry = entries[entryIdx];
    const idx = entry.sourceSlideIndex;
    if (idx < 0 || idx >= slideCount) {
      errors.push(
        `${entry.key}: sourceSlideIndex ${idx} is out of range (0..${Math.max(0, slideCount - 1)})`,
      );
      continue;
    }

    if (entry.callouts.length > MAX_CALLOUTS_PER_ENTRY) {
      errors.push(
        `${entry.key}: callouts count ${entry.callouts.length} exceeds max ${MAX_CALLOUTS_PER_ENTRY}`,
      );
    }
    if (entry.arrows.length > MAX_ARROWS_PER_ENTRY) {
      errors.push(
        `${entry.key}: arrows count ${entry.arrows.length} exceeds max ${MAX_ARROWS_PER_ENTRY}`,
      );
    }
    if (entry.zones.length > MAX_ZONES_PER_ENTRY) {
      errors.push(
        `${entry.key}: zones count ${entry.zones.length} exceeds max ${MAX_ZONES_PER_ENTRY}`,
      );
    }

    const validIds = slidePlayerIdsList[idx];
    const playerPositions = slidePlayerPositionsList[idx];

    for (const playerId of entry.focusPlayerIds) {
      if (!validIds.has(playerId)) {
        errors.push(
          `${entry.key}.focusPlayerIds: unknown playerId "${playerId}"`,
        );
      }
    }

    if (entry.labeledPlayerIds !== undefined) {
      for (const playerId of entry.labeledPlayerIds) {
        if (!validIds.has(playerId)) {
          errors.push(
            `${entry.key}.labeledPlayerIds: unknown playerId "${playerId}"`,
          );
        }
      }
    }

    for (const line of entry.connectLines) {
      if (!validIds.has(line.fromPlayerId)) {
        errors.push(
          `${entry.key}.connectLines: unknown fromPlayerId "${line.fromPlayerId}"`,
        );
      }
      if (!validIds.has(line.toPlayerId)) {
        errors.push(
          `${entry.key}.connectLines: unknown toPlayerId "${line.toPlayerId}"`,
        );
      }
    }

    for (const callout of entry.callouts) {
      if (callout.targetPlayerId && !validIds.has(callout.targetPlayerId)) {
        errors.push(
          `${entry.key}.callouts[${callout.id}]: unknown targetPlayerId "${callout.targetPlayerId}"`,
        );
      }
      if (callout.targetPitch) {
        if (
          !isInsidePitchBounds(callout.targetPitch.x) ||
          !isInsidePitchBounds(callout.targetPitch.y)
        ) {
          errors.push(
            `${entry.key}.callouts[${callout.id}].targetPitch (${callout.targetPitch.x}, ${callout.targetPitch.y}) is outside pitch bounds [${PITCH_MIN}, ${PITCH_MAX}]`,
          );
        }
      }
    }

    const arrowPointsMap = resolvedArrowPointsByEntry[entryIdx];
    for (const arrow of entry.arrows) {
      if (arrow.sourcePlayerId && !validIds.has(arrow.sourcePlayerId)) {
        errors.push(
          `${entry.key}.arrows[${arrow.id}]: unknown sourcePlayerId "${arrow.sourcePlayerId}"`,
        );
      }
      if (arrow.targetPlayerId && !validIds.has(arrow.targetPlayerId)) {
        errors.push(
          `${entry.key}.arrows[${arrow.id}]: unknown targetPlayerId "${arrow.targetPlayerId}"`,
        );
      }
      const resolved = resolveArrowPitchPoints(arrow, playerPositions);
      if (!resolved.ok) {
        errors.push(`${entry.key}.arrows[${arrow.id}]: ${resolved.error}`);
        continue;
      }
      for (let pIdx = 0; pIdx < resolved.points.length; pIdx++) {
        const pt = resolved.points[pIdx];
        if (!isInsidePitchBounds(pt.x) || !isInsidePitchBounds(pt.y)) {
          errors.push(
            `${entry.key}.arrows[${arrow.id}].points[${pIdx}] (${pt.x}, ${pt.y}) is outside pitch bounds [${PITCH_MIN}, ${PITCH_MAX}]`,
          );
        }
      }
      arrowPointsMap.set(arrow.id, resolved.points);
    }

    for (const zone of entry.zones) {
      if (zone.targetPlayerId && !validIds.has(zone.targetPlayerId)) {
        errors.push(
          `${entry.key}.zones[${zone.id}]: unknown targetPlayerId "${zone.targetPlayerId}"`,
        );
      }
      if (!isInsidePitchBounds(zone.x) || !isInsidePitchBounds(zone.y)) {
        errors.push(
          `${entry.key}.zones[${zone.id}] center (${zone.x}, ${zone.y}) is outside pitch bounds [${PITCH_MIN}, ${PITCH_MAX}]`,
        );
      }
    }
  }

  for (const lg of patch.overlayOverrides?.lineGroups ?? []) {
    for (const playerId of lg.playerIds) {
      if (!allPhasePlayerIds.has(playerId)) {
        errors.push(
          `overlayOverrides.lineGroups[${lg.id}]: unknown playerId "${playerId}"`,
        );
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, pinWarnings: [] };
  }

  // Build target scenes array and beat metadata
  let nextScenes: TacticalSceneLike[];
  let beatMeta: readonly ExpandedBeatMeta[];
  if (isBeatsMode && patch.beats) {
    const expanded = expandBeatsToScenes(basePayload.scenes, patch.beats);
    nextScenes = expanded.scenes;
    beatMeta = expanded.beatMeta;
  } else {
    nextScenes = basePayload.scenes.map((scene) => ({ ...scene }));
    beatMeta = basePayload.scenes.map((_, idx) => ({
      beatId: `slide-${idx}`,
      slideIndex: idx,
      sourceSlideIndex: idx,
      mode: 'move' as const,
    }));
  }

  // Apply players, arrows, and zones before resolving callout positions
  for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
    const entry = entries[entryIdx];
    const targetIdx = isBeatsMode ? entryIdx : entry.sourceSlideIndex;
    const scene = nextScenes[targetIdx];

    const focusSet = new Set<string>(entry.focusPlayerIds);
    const connectMap = new Map<string, string[]>();
    for (const line of entry.connectLines) {
      const list = connectMap.get(line.fromPlayerId) ?? [];
      if (!list.includes(line.toPlayerId)) {
        list.push(line.toPlayerId);
      }
      connectMap.set(line.fromPlayerId, list);
    }

    const updatedPlayers = applyPlayerPatches(
      scene.players,
      focusSet,
      connectMap,
    );

    const existingArrows = Array.isArray(scene.arrows) ? scene.arrows : [];
    const arrowPointsMap = resolvedArrowPointsByEntry[entryIdx];
    const sourceScene = basePayload.scenes[entry.sourceSlideIndex];
    const addedArrows = entry.arrows.map((a) =>
      convertArrowPatch(
        a,
        arrowPointsMap.get(a.id) ?? [],
        aspectRatio,
        sourceScene,
      ),
    );

    const existingZones = Array.isArray(scene.zones) ? scene.zones : [];
    const addedZones = entry.zones.map((z) => convertZonePatch(z, aspectRatio));

    nextScenes[targetIdx] = {
      ...scene,
      players: updatedPlayers,
      arrows:
        addedArrows.length > 0
          ? [...existingArrows, ...addedArrows]
          : scene.arrows,
      zones:
        addedZones.length > 0 ? [...existingZones, ...addedZones] : scene.zones,
    };
  }

  const clearBoundaryBox = options?.clearBoundaryBox !== false;
  const cameraPreset = patch.cameraPreset ?? 'auto_cinematic';
  const baseVideoPreset = {
    renderMode: 'tactical_25d' as const,
    theme: 'blue_charcoal_v2' as const,
    cameraPreset,
    brand: patch.brand ?? basePayload.videoPreset?.brand,
    autoSlideLabelCard:
      patch.autoSlideLabelCard ??
      basePayload.videoPreset?.autoSlideLabelCard ??
      false,
  };
  let nextOverlayOverrides =
    patch.overlayOverrides ?? basePayload.overlayOverrides;

  let collectedSlideOverrides: Record<
    string,
    Tactical25DBeatDisplayOverride
  > | null = null;
  for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
    const entry = entries[entryIdx];
    if (
      entry.showFocusBadge === undefined &&
      entry.focusBadgeMode === undefined &&
      entry.focusBadgeBehavior === undefined &&
      entry.dimOthersOpacity === undefined &&
      entry.motionTrail === undefined &&
      entry.motionTrailFadeAfterMove === undefined &&
      entry.labeledPlayerIds === undefined
    ) {
      continue;
    }
    const targetIdx = isBeatsMode ? entryIdx : entry.sourceSlideIndex;
    const scene = nextScenes[targetIdx];
    const sceneId =
      typeof scene.id === 'string' && scene.id.length > 0
        ? scene.id
        : `slide-${targetIdx}`;
    if (scene.id !== sceneId) {
      nextScenes[targetIdx] = { ...scene, id: sceneId };
    }
    const baseEntryOverride = nextOverlayOverrides?.slideOverrides?.[sceneId];
    const mergedEntry: Tactical25DBeatDisplayOverride = {
      ...baseEntryOverride,
      ...(entry.showFocusBadge !== undefined
        ? { showFocusBadge: entry.showFocusBadge }
        : {}),
      ...(entry.focusBadgeMode !== undefined
        ? { focusBadgeMode: entry.focusBadgeMode }
        : {}),
      ...(entry.focusBadgeBehavior !== undefined
        ? { focusBadgeBehavior: entry.focusBadgeBehavior }
        : {}),
      ...(entry.dimOthersOpacity !== undefined
        ? { dimOthersOpacity: entry.dimOthersOpacity }
        : {}),
      ...(entry.motionTrail !== undefined
        ? { motionTrail: entry.motionTrail }
        : {}),
      ...(entry.motionTrailFadeAfterMove !== undefined
        ? { motionTrailFadeAfterMove: entry.motionTrailFadeAfterMove }
        : {}),
      ...(entry.labeledPlayerIds !== undefined
        ? { labeledPlayerIds: entry.labeledPlayerIds }
        : {}),
    };
    if (!collectedSlideOverrides) {
      collectedSlideOverrides = {
        ...nextOverlayOverrides?.slideOverrides,
      };
    }
    collectedSlideOverrides[sceneId] = mergedEntry;
  }

  if (
    patch.focusBadgeMode !== undefined ||
    patch.focusBadgeBehavior !== undefined ||
    patch.dimOthersOpacity !== undefined ||
    patch.showProgressBar !== undefined ||
    patch.motionTrail !== undefined ||
    patch.motionTrailFadeAfterMove !== undefined ||
    collectedSlideOverrides !== null
  ) {
    nextOverlayOverrides = {
      ...nextOverlayOverrides,
      ...(patch.focusBadgeMode !== undefined
        ? { focusBadgeMode: patch.focusBadgeMode }
        : {}),
      ...(patch.focusBadgeBehavior !== undefined
        ? { focusBadgeBehavior: patch.focusBadgeBehavior }
        : {}),
      ...(patch.dimOthersOpacity !== undefined
        ? { dimOthersOpacity: patch.dimOthersOpacity }
        : {}),
      ...(patch.showProgressBar !== undefined
        ? { showProgressBar: patch.showProgressBar }
        : {}),
      ...(patch.motionTrail !== undefined
        ? { motionTrail: patch.motionTrail }
        : {}),
      ...(patch.motionTrailFadeAfterMove !== undefined
        ? { motionTrailFadeAfterMove: patch.motionTrailFadeAfterMove }
        : {}),
      ...(collectedSlideOverrides !== null
        ? { slideOverrides: collectedSlideOverrides }
        : {}),
    };
  }

  const shouldExpandBeatCamera =
    isBeatsMode &&
    patch.beats !== undefined &&
    patch.beats.some((b) => b.camera !== undefined) &&
    patch.overlayOverrides?.camera === undefined;

  // Build provisional normalized phase when expanding beat cameras, arrow timings, or resolving callout positions
  const hasAnyCallouts = entries.some((e) => e.callouts.length > 0);
  const hasAnyArrowTimingFlags = entries.some((e) =>
    e.arrows.some(
      (a) =>
        a.drawWithMotion === true ||
        a.hideAfterMove === true ||
        a.flowDash === true ||
        a.hideOnMoveStart === true,
    ),
  );
  if (hasAnyCallouts || shouldExpandBeatCamera || hasAnyArrowTimingFlags) {
    const provisionalCandidate: Record<string, unknown> = {
      ...basePayload,
      scenes: nextScenes,
      boundaryBox: clearBoundaryBox ? null : basePayload.boundaryBox,
      videoPreset: baseVideoPreset,
      overlayOverrides: nextOverlayOverrides,
    };
    const provisionalValidated =
      TacticalExportSharePayloadSchema.safeParse(provisionalCandidate);
    if (!provisionalValidated.success) {
      const schemaErrors = provisionalValidated.error.issues.map(
        (issue) =>
          `payload:${issue.path.join('.') || 'root'}: ${issue.message}`,
      );
      return { ok: false, errors: schemaErrors, pinWarnings: [] };
    }
    let provisionalBundle: ReturnType<typeof sharePayloadToNormalizedProject>;
    try {
      provisionalBundle = sharePayloadToNormalizedProject(
        provisionalValidated.data as TacticalExportSharePayload,
      );
    } catch (err) {
      return {
        ok: false,
        errors: formatNormalizeError(err),
        pinWarnings: [],
      };
    }

    const provisionalPhase = provisionalBundle.project.phases[0];
    const dims = resolveCanvasDims(aspectRatio);
    const segs = provisionalPhase
      ? resolveEffectiveSlideSegments(provisionalPhase.slides)
      : [];

    if (hasAnyArrowTimingFlags && segs.length > 0) {
      const segBySlideIndex = new Map(segs.map((s) => [s.slideIndex, s]));
      const explicitArrowTimings = patch.overlayOverrides?.arrowTimings;
      let nextArrowTimings: Record<
        string,
        Tactical25DArrowTimingOverride
      > | null = null;

      for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
        const entry = entries[entryIdx];
        const targetIdx = isBeatsMode ? entryIdx : entry.sourceSlideIndex;
        const seg = segBySlideIndex.get(targetIdx);
        if (!seg) continue;

        const segStartSec = seg.startTimeMs / 1000;
        const preMoveSec = seg.playerPreMoveMs / 1000;
        const moveSec = seg.playerMoveMs / 1000;
        const moveStartSec = segStartSec + preMoveSec;
        const moveEndSec = moveStartSec + moveSec;
        const segEndSec = (seg.startTimeMs + seg.effectiveDurationMs) / 1000;

        for (const arrow of entry.arrows) {
          if (
            arrow.drawWithMotion !== true &&
            arrow.hideAfterMove !== true &&
            arrow.flowDash !== true &&
            arrow.hideOnMoveStart !== true
          ) {
            continue;
          }
          if (explicitArrowTimings?.[arrow.id] !== undefined) {
            continue;
          }
          if (!nextArrowTimings) {
            nextArrowTimings = {
              ...(nextOverlayOverrides?.arrowTimings as
                | Record<string, Tactical25DArrowTimingOverride>
                | undefined),
            };
          }

          const useHideOnMoveStart =
            arrow.hideOnMoveStart === true && preMoveSec > 0;
          let startSec: number;
          let endSec: number;
          let drawDurationSec: number | undefined;
          let fadeInSec: number | undefined;
          let fadeOutSec: number | undefined;
          let hideOnMoveStart: boolean | undefined;

          if (useHideOnMoveStart) {
            startSec = segStartSec;
            endSec = Math.min(segEndSec, moveStartSec + 0.15);
            drawDurationSec = Math.min(0.15, Math.max(0.05, preMoveSec * 0.3));
            fadeInSec = 0.15;
            fadeOutSec = 0.15;
            hideOnMoveStart = true;
          } else {
            startSec =
              arrow.drawWithMotion === true ? moveStartSec : segStartSec;
            endSec =
              arrow.hideAfterMove === true
                ? Math.min(segEndSec, moveEndSec + 0.3)
                : segEndSec;
            if (arrow.drawWithMotion === true) {
              drawDurationSec = moveSec > 0 ? moveSec : 0.4;
            }
          }

          if (arrow.flowDash === true && drawDurationSec === undefined) {
            drawDurationSec = 0.15;
          }

          nextArrowTimings[arrow.id] = {
            startSec,
            endSec,
            ...(drawDurationSec !== undefined ? { drawDurationSec } : {}),
            ...(fadeInSec !== undefined ? { fadeInSec } : {}),
            ...(fadeOutSec !== undefined ? { fadeOutSec } : {}),
            ...(hideOnMoveStart === true ? { hideOnMoveStart: true } : {}),
            ...(arrow.flowDash === true ? { flowDash: true } : {}),
            ...(arrow.flowDash === true &&
            arrow.flowDashSpeedPxPerSec !== undefined
              ? { flowDashSpeedPxPerSec: arrow.flowDashSpeedPxPerSec }
              : {}),
          };
        }
      }

      if (nextArrowTimings !== null) {
        nextOverlayOverrides = {
          ...nextOverlayOverrides,
          arrowTimings: nextArrowTimings,
        };
      }
    }

    if (shouldExpandBeatCamera && patch.beats && segs.length > 0) {
      const layout = resolvePitchLayout25D(
        dims.width,
        dims.height,
        aspectRatio,
      );
      const expandedCamera = buildBeatCameraKeyframes({
        beats: patch.beats,
        segments: segs,
        layout,
      });
      if (expandedCamera.length > 0) {
        nextOverlayOverrides = {
          ...nextOverlayOverrides,
          camera: expandedCamera,
        };
      }
    }

    if (hasAnyCallouts) {
      const segBySlideIndex = new Map(segs.map((s) => [s.slideIndex, s]));
      const lastSeg = segs[segs.length - 1];
      const totalMs = lastSeg
        ? lastSeg.startTimeMs + lastSeg.effectiveDurationMs
        : 1000;
      const totalSec = Math.max(0.001, totalMs / 1000);

      for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
        const entry = entries[entryIdx];
        if (entry.callouts.length === 0) continue;
        const targetIdx = isBeatsMode ? entryIdx : entry.sourceSlideIndex;
        const scene = nextScenes[targetIdx];
        const playerPositions =
          slidePlayerPositionsList[entry.sourceSlideIndex];
        const seg = segBySlideIndex.get(targetIdx);
        const sampleMs = seg
          ? seg.playerPauseMs > 0
            ? seg.startTimeMs + seg.playerMoveMs + seg.playerPauseMs * 0.5
            : seg.startTimeMs + seg.effectiveDurationMs * 0.5
          : totalMs * 0.5;
        const timeSec = sampleMs / 1000;

        const addedCallouts = entry.callouts.map((c) => {
          const pos = provisionalPhase
            ? resolveCalloutScreenPosition({
                callout: c,
                playerPositions,
                aspectRatio,
                phase: provisionalPhase,
                timeSec,
                totalSec,
                width: dims.width,
                height: dims.height,
                cameraPreset,
                cameraOverrides: nextOverlayOverrides?.camera,
              })
            : {
                screenX: c.screenX ?? 0.5,
                screenY: c.screenY ?? 0.18,
              };
          return convertCalloutPatch(c, aspectRatio, pos);
        });

        const existingCallouts = Array.isArray(scene.callouts)
          ? scene.callouts
          : [];
        nextScenes[targetIdx] = {
          ...scene,
          callouts: [...existingCallouts, ...addedCallouts],
        };
      }
    }
  }

  const candidatePayload: Record<string, unknown> = {
    ...basePayload,
    scenes: nextScenes,
    boundaryBox: clearBoundaryBox ? null : basePayload.boundaryBox,
    videoPreset: baseVideoPreset,
    overlayOverrides: nextOverlayOverrides,
  };

  const validated =
    TacticalExportSharePayloadSchema.safeParse(candidatePayload);
  if (!validated.success) {
    const schemaErrors = validated.error.issues.map(
      (issue) => `payload:${issue.path.join('.') || 'root'}: ${issue.message}`,
    );
    return { ok: false, errors: schemaErrors, pinWarnings: [] };
  }

  const finalPayload = validated.data as TacticalExportSharePayload;
  let bundle: ReturnType<typeof sharePayloadToNormalizedProject>;
  try {
    bundle = sharePayloadToNormalizedProject(finalPayload);
  } catch (err) {
    return {
      ok: false,
      errors: formatNormalizeError(err),
      pinWarnings: [],
    };
  }
  const phase = bundle.project.phases[0];
  const dims = resolveCanvasDims(finalPayload.aspectRatio);
  const pinWarnings = phase
    ? validatePhasePinDistances({
        phase,
        width: dims.width,
        height: dims.height,
        cameraPreset,
        cameraOverrides: finalPayload.overlayOverrides?.camera,
      })
    : [];

  return {
    ok: true,
    payload: finalPayload,
    beatMeta,
    errors: [],
    pinWarnings,
  };
}
