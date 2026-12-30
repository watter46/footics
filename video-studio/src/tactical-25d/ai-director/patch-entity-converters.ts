import type {
  TacticalPlayerLike,
  TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type {
  DomainArrowAnnotation,
  DomainCallout,
  DomainZoneAnnotation,
} from '@/lib/types/tactical/domain-entities';
import {
  type ConnectLine,
  ConnectLineSchema,
} from '@/lib/types/tactical/effect-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import {
  type PitchLocalPoint,
  pitchLocalToScreenNorm,
  scaleZoneDimsFromPitchLocal,
} from '../projection';
import type {
  Ai25DArrowPatch,
  Ai25DCalloutPatch,
  Ai25DZonePatch,
} from './patch-schema';

import {
  type NormPoint,
  resolveInheritedControlPoint,
} from './patch-trajectory-helpers';

const ARROW_COLOR_MAP: Record<'pass' | 'dribble' | 'move', string> = {
  pass: '#F8FAFC',
  dribble: '#38BDF8',
  move: '#FDE047',
};

function toNormPoint(pt: PitchLocalPoint, aspectRatio: AspectRatio): NormPoint {
  const m = pitchLocalToScreenNorm(pt, aspectRatio);
  return { x: clampToScreenNorm(m.x), y: clampToScreenNorm(m.y) };
}

export function convertArrowPatch(
  arrow: Ai25DArrowPatch,
  resolvedPoints: readonly PitchLocalPoint[],
  aspectRatio: AspectRatio,
  sourceScene?: TacticalSceneLike,
): DomainArrowAnnotation {
  const points = resolvedPoints.map((pt) => toNormPoint(pt, aspectRatio));
  let controlPoint: NormPoint | undefined;
  let inheritedFromTrajectory = false;
  if (arrow.controlPoint) {
    controlPoint = toNormPoint(arrow.controlPoint, aspectRatio);
  } else if (arrow.inheritTrajectory === true || arrow.points === undefined) {
    const inherited = resolveInheritedControlPoint(sourceScene, arrow, points);
    if (inherited) {
      controlPoint = inherited;
      inheritedFromTrajectory = true;
    }
  }

  const curveType =
    arrow.curveType ?? (inheritedFromTrajectory ? 'arc' : 'straight');
  const base = {
    id: arrow.id,
    annotationType: 'arrow' as const,
    curveType,
    points,
    ...(controlPoint ? { controlPoint } : {}),
    sourcePlayerId: arrow.sourcePlayerId,
    targetPlayerId: arrow.targetPlayerId,
  };

  if (arrow.kind === 'man_mark') {
    return {
      ...base,
      arrowType: 'defend',
      color: '#F59E0B',
      strokeWidth: 2,
      dashArray: [6, 5],
      startMarker: 'dot',
      endMarker: 'dot',
    };
  }

  const b = sourceScene?.ball;
  const traj =
    b && typeof b === 'object' && 'trajectory' in b ? b.trajectory : null;
  const lofted = Boolean(
    traj &&
      typeof traj === 'object' &&
      'lofted' in traj &&
      traj.lofted === true,
  );
  const resolvedLofted =
    arrow.lofted ??
    (arrow.kind === 'pass' && arrow.inheritTrajectory !== false && lofted
      ? true
      : undefined);

  return {
    ...base,
    arrowType: arrow.kind,
    color: ARROW_COLOR_MAP[arrow.kind],
    strokeWidth: 3,
    dashArray: arrow.kind === 'move' ? [8, 6] : [],
    startMarker: 'none',
    endMarker: 'arrow',
    ...(resolvedLofted !== undefined ? { lofted: resolvedLofted } : {}),
  };
}

const ZONE_STYLES = {
  block: {
    shapeType: 'rect',
    zoneType: 'buildup',
    color: '#94A3B8',
    opacity: 0.14,
    strokeColor: '#CBD5E1',
    strokeWidth: 2,
  },
  danger: {
    shapeType: 'ellipse',
    zoneType: 'danger',
    color: '#EF4444',
    opacity: 0.35,
    strokeWidth: 0,
  },
  space: {
    shapeType: 'ellipse',
    zoneType: 'space',
    color: '#4ADE80',
    opacity: 0.32,
    strokeWidth: 0,
  },
} as const;

export function convertZonePatch(
  zone: Ai25DZonePatch,
  aspectRatio: AspectRatio,
): DomainZoneAnnotation {
  const center = toNormPoint({ x: zone.x, y: zone.y }, aspectRatio);
  const dims = scaleZoneDimsFromPitchLocal(
    { width: zone.width, height: zone.height },
    aspectRatio,
  );
  const base = {
    id: zone.id,
    annotationType: 'zone' as const,
    ...center,
    width: dims.width,
    height: dims.height,
    rotation: zone.rotation ?? 0,
    label: zone.label,
  };
  if (zone.kind === 'block') return { ...base, ...ZONE_STYLES.block };
  return {
    ...base,
    ...(zone.kind === 'danger' ? ZONE_STYLES.danger : ZONE_STYLES.space),
    targetPlayerId: zone.targetPlayerId,
  };
}

export function convertCalloutPatch(
  callout: Ai25DCalloutPatch,
  aspectRatio: AspectRatio,
  resolvedPos: { readonly screenX: number; readonly screenY: number },
): DomainCallout {
  const targetPitch = callout.targetPitch
    ? toNormPoint(callout.targetPitch, aspectRatio)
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

export function mergeConnectLines(
  fromPlayerId: string,
  existing: unknown,
  additions: readonly string[],
): ConnectLine[] {
  const result: ConnectLine[] = [];
  const seen = new Set<string>();
  if (Array.isArray(existing)) {
    for (const item of existing) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.toPlayerId !== 'string' || seen.has(rec.toPlayerId)) {
        continue;
      }
      const id =
        typeof rec.id === 'string' && rec.id.length > 0
          ? rec.id
          : `ai-cl-${fromPlayerId}-${rec.toPlayerId}`;
      const parsed = ConnectLineSchema.safeParse({ ...rec, id });
      if (parsed.success) {
        result.push(parsed.data);
        seen.add(rec.toPlayerId);
      }
    }
  }
  for (const toPlayerId of additions) {
    if (seen.has(toPlayerId)) continue;
    result.push({
      id: `ai-cl-${fromPlayerId}-${toPlayerId}`,
      toPlayerId,
      lineStyle: 'solid',
      color: '#ffffff',
      strokeWidth: 3.5,
      visible: true,
    });
    seen.add(toPlayerId);
  }
  return result;
}

export function applyPlayerPatches(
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
    if (!needsFocus && !additions) return p;
    const updated: TacticalPlayerLike = { ...p };
    if (needsFocus) updated.focus = { enabled: true };
    if (additions && additions.length > 0) {
      const existingRaw = (p as { connectLines?: unknown }).connectLines;
      updated.connectLines = mergeConnectLines(id, existingRaw, additions);
    }
    return updated;
  };
  if (Array.isArray(players)) return players.map((p) => patchOne(p));
  const next: Record<string, TacticalPlayerLike> = {};
  for (const [key, p] of Object.entries(players)) {
    next[key] = patchOne(p, key);
  }
  return next;
}
