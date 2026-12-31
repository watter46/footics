/**
 * Pitch and screen position resolvers for 2.5D AI director patches.
 * Pure TypeScript module with zero React/DOM dependencies.
 */

import type {
  TacticalPlayerLike,
  TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import type {
  DomainTacticalPhase,
  Tactical25DCameraKeyframeOverride,
  VideoCameraPreset,
} from '@/lib/types/tactical/domain-hierarchy';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import { estimateCalloutCardBox } from '../callout-metrics';
import {
  type PitchLocalPoint,
  projectPitchToScreen,
  resolvePitchLayout25D,
  sampleCamera25D,
  screenNormToPitchLocal,
} from '../projection';
import type { Ai25DArrowPatch, Ai25DCalloutPatch } from './patch-schema';

export interface ResolveCalloutPositionParams {
  readonly callout: Ai25DCalloutPatch;
  readonly playerPositions: ReadonlyMap<string, PitchLocalPoint>;
  readonly aspectRatio: AspectRatio;
  readonly phase: DomainTacticalPhase;
  readonly timeSec: number;
  readonly totalSec: number;
  readonly width: number;
  readonly height: number;
  readonly cameraPreset: VideoCameraPreset;
  readonly cameraOverrides?: readonly Tactical25DCameraKeyframeOverride[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function readFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function extractPlayerPoint(
  player: TacticalPlayerLike,
): PitchLocalPoint | null {
  const x = readFiniteNumber(player.x);
  const y = readFiniteNumber(player.y);
  if (x !== undefined && y !== undefined) {
    return { x, y };
  }
  const pos = player.position;
  if (typeof pos === 'object' && pos !== null) {
    const px = readFiniteNumber((pos as { x?: unknown }).x);
    const py = readFiniteNumber((pos as { y?: unknown }).y);
    if (px !== undefined && py !== undefined) {
      return { x: px, y: py };
    }
  }
  return null;
}

export function extractSlidePlayerPitchPositions(
  scene: TacticalSceneLike,
  aspectRatio: AspectRatio,
): ReadonlyMap<string, PitchLocalPoint> {
  const map = new Map<string, PitchLocalPoint>();
  const players = scene.players;
  if (!players) return map;

  const entries: readonly [string | undefined, TacticalPlayerLike][] =
    Array.isArray(players)
      ? players.map((p) => [undefined, p])
      : Object.entries(players);

  for (const [key, player] of entries) {
    const id =
      player.id !== undefined
        ? String(player.id)
        : player.playerId !== undefined
          ? String(player.playerId)
          : key;
    if (!id) continue;
    const rawPoint = extractPlayerPoint(player);
    if (!rawPoint) continue;
    map.set(id, screenNormToPitchLocal(rawPoint, aspectRatio));
  }

  return map;
}

export function resolveArrowPitchPoints(
  arrow: Ai25DArrowPatch,
  playerPositions: ReadonlyMap<string, PitchLocalPoint>,
):
  | { readonly ok: true; readonly points: readonly PitchLocalPoint[] }
  | { readonly ok: false; readonly error: string } {
  if (arrow.points) {
    return { ok: true, points: arrow.points };
  }

  if (!arrow.sourcePlayerId || !arrow.targetPlayerId) {
    return {
      ok: false,
      error: `Arrow "${arrow.id}" omits "points" and must specify both "sourcePlayerId" and "targetPlayerId".`,
    };
  }

  const start = playerPositions.get(arrow.sourcePlayerId);
  if (!start) {
    return {
      ok: false,
      error: `Arrow "${arrow.id}" references missing sourcePlayerId "${arrow.sourcePlayerId}".`,
    };
  }

  const end = playerPositions.get(arrow.targetPlayerId);
  if (!end) {
    return {
      ok: false,
      error: `Arrow "${arrow.id}" references missing targetPlayerId "${arrow.targetPlayerId}".`,
    };
  }

  if (arrow.curveType === 'curved' || arrow.curveType === 'arc') {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) {
      return { ok: true, points: [start, end] };
    }
    const nx = -dy / len;
    const ny = dx / len;
    const offset = clamp(len * 0.18, 3, 12);
    const ctrl: PitchLocalPoint = {
      x: clamp((start.x + end.x) / 2 + nx * offset, 2, 98),
      y: clamp((start.y + end.y) / 2 + ny * offset, 2, 98),
    };
    return { ok: true, points: [start, ctrl, end] };
  }

  return { ok: true, points: [start, end] };
}

export function resolveCalloutScreenPosition(
  params: ResolveCalloutPositionParams,
): { readonly screenX: number; readonly screenY: number } {
  const {
    callout,
    playerPositions,
    aspectRatio,
    phase,
    timeSec,
    totalSec,
    width,
    height,
    cameraPreset,
    cameraOverrides,
  } = params;

  if (callout.screenX !== undefined && callout.screenY !== undefined) {
    return {
      screenX: callout.screenX,
      screenY: callout.screenY,
    };
  }

  const targetPitch: PitchLocalPoint = (callout.targetPlayerId
    ? playerPositions.get(callout.targetPlayerId)
    : undefined) ??
    callout.targetPitch ?? { x: 50, y: 50 };

  const layout = resolvePitchLayout25D(width, height, aspectRatio);
  const cam = sampleCamera25D({
    timeSec,
    totalSec,
    cameraPreset,
    layout,
    phase,
    cameraOverrides,
  });
  const proj = projectPitchToScreen(targetPitch, cam, layout);
  const tx = proj.sx / Math.max(1, width);
  const ty = proj.sy / Math.max(1, height);

  const box = estimateCalloutCardBox(callout.lines, layout.uiScale, width);
  const halfWRatio = box.halfWidthPx / Math.max(1, width);
  const halfHRatio = box.halfHeightPx / Math.max(1, height);
  const minX = Math.min(0.5, halfWRatio + 0.04);
  const maxX = Math.max(0.5, 1 - halfWRatio - 0.04);
  const minY = Math.min(0.5, halfHRatio + 0.05);
  const maxY = Math.max(0.5, 1 - halfHRatio - 0.08);

  let screenX = callout.screenX ?? 0.5;
  let screenY = callout.screenY ?? (ty < 0.35 ? 0.78 : 0.18);

  const overlapsTarget =
    Math.abs(screenX - tx) < halfWRatio + 0.05 &&
    Math.abs(screenY - ty) < halfHRatio + 0.07;

  if (overlapsTarget) {
    if (callout.screenY === undefined) {
      screenY = screenY < 0.5 ? 0.78 : 0.18;
    } else {
      screenX = 1 - screenX;
    }
  }

  return {
    screenX: clamp(screenX, minX, maxX),
    screenY: clamp(screenY, minY, maxY),
  };
}

export function validateCalloutManMarkTargets(
  entryKey: string,
  callouts: readonly Ai25DCalloutPatch[],
  arrows: readonly Ai25DArrowPatch[],
  errors: string[],
): void {
  const arrowById = new Map(arrows.map((a) => [a.id, a]));
  for (const c of callouts) {
    if (!c.targetManMarkArrowId) continue;
    const arrow = arrowById.get(c.targetManMarkArrowId);
    if (!arrow) {
      errors.push(
        `${entryKey}.callouts[${c.id}]: unknown targetManMarkArrowId "${c.targetManMarkArrowId}"`,
      );
    } else if (arrow.kind !== 'man_mark') {
      errors.push(
        `${entryKey}.callouts[${c.id}]: targetManMarkArrowId "${c.targetManMarkArrowId}" must reference kind "man_mark" (got "${arrow.kind}")`,
      );
    }
  }
}

export function resolveCalloutWithManMarkTarget(
  callout: Ai25DCalloutPatch,
  resolvedArrows: ReadonlyMap<string, readonly PitchLocalPoint[]>,
): Ai25DCalloutPatch {
  if (!callout.targetManMarkArrowId) return callout;
  const pts = resolvedArrows.get(callout.targetManMarkArrowId);
  if (!pts || pts.length < 2) return callout;
  const p0 = pts[0];
  const p1 = pts[pts.length - 1];
  return {
    ...callout,
    targetManMarkArrowId: undefined,
    targetPitch: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 },
  };
}
