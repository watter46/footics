import type {
  DomainArrowAnnotation,
  PitchPlayer,
} from '@/lib/types/tactical/domain-entities';
import type { PitchLocalPoint } from '../projection';
import {
  applyDribbleWave,
  computeTotalLength,
  pointsToSvgPath,
  samplePolylinePath,
  shortenPolylineEnd,
  shortenPolylineStart,
  trimPolylineFromStart,
} from './polyline-utils';

export type ArrowStyleKind25D = 'pass' | 'move' | 'dribble' | 'structure_line';

export interface BuiltArrowPath25D {
  readonly d: string;
  readonly headX: number;
  readonly headY: number;
  readonly headAngleDeg: number;
  readonly styleKind: ArrowStyleKind25D;
  readonly dashArray: string | undefined;
  readonly useGlow: boolean;
}

export type ManMarkGeometry25D =
  | {
      readonly kind: 'capsule';
      readonly cx: number;
      readonly cy: number;
      readonly length: number;
      readonly thickness: number;
      readonly angleDeg: number;
    }
  | {
      readonly kind: 'link';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly dotRadius: number;
    };

const MAN_MARK_CAPSULE_THRESHOLD = 18;
const MAN_MARK_CAPSULE_PADDING = 11;
const MAN_MARK_CAPSULE_THICKNESS = 9.5;
const MAN_MARK_LINK_DOT_RADIUS = 1.1;

function classifyArrowStyle(
  arrowType: DomainArrowAnnotation['arrowType'],
): Pick<BuiltArrowPath25D, 'styleKind' | 'dashArray' | 'useGlow'> {
  if (arrowType === 'pass') {
    return { styleKind: 'pass', dashArray: undefined, useGlow: true };
  }
  if (arrowType === 'dribble') {
    return { styleKind: 'dribble', dashArray: undefined, useGlow: true };
  }
  if (arrowType === 'line' || arrowType === 'route_line') {
    return {
      styleKind: 'structure_line',
      dashArray: undefined,
      useGlow: false,
    };
  }
  return { styleKind: 'move', dashArray: '1.1 1.4', useGlow: true };
}

export function extractConnectedPlayerGroups(
  players: readonly PitchPlayer[],
): readonly (readonly string[])[] {
  const byId = new Map<string, PitchPlayer>();
  for (const player of players) {
    byId.set(player.id, player);
  }

  const adj = new Map<string, Set<string>>();
  const ensureNode = (id: string) => {
    let set = adj.get(id);
    if (!set) {
      set = new Set<string>();
      adj.set(id, set);
    }
    return set;
  };

  for (const player of players) {
    for (const line of player.connectLines) {
      if (line.visible === false) continue;
      if (!byId.has(line.toPlayerId)) continue;
      if (line.toPlayerId === player.id) continue;
      ensureNode(player.id).add(line.toPlayerId);
      ensureNode(line.toPlayerId).add(player.id);
    }
  }

  const visited = new Set<string>();
  const groups: string[][] = [];

  for (const id of adj.keys()) {
    if (visited.has(id)) continue;
    const component: string[] = [];
    const stack: string[] = [id];
    visited.add(id);

    while (stack.length > 0) {
      const curr = stack.pop();
      if (curr === undefined) break;
      component.push(curr);
      const neighbors = adj.get(curr);
      if (!neighbors) continue;
      for (const next of neighbors) {
        if (!visited.has(next)) {
          visited.add(next);
          stack.push(next);
        }
      }
    }

    if (component.length >= 2) {
      component.sort((a, b) => {
        const pa = byId.get(a);
        const pb = byId.get(b);
        const dx = (pa?.x ?? 0) - (pb?.x ?? 0);
        if (dx !== 0) return dx;
        return a.localeCompare(b);
      });
      groups.push(component);
    }
  }

  return groups;
}

export function buildArrowPath25D(params: {
  readonly points: readonly PitchLocalPoint[];
  readonly controlPoint?: PitchLocalPoint;
  readonly curveType: 'straight' | 'curved' | 'arc';
  readonly arrowType: DomainArrowAnnotation['arrowType'];
  readonly progress: number;
  readonly shortenEndDist: number;
  readonly shortenStartDist?: number;
}): BuiltArrowPath25D {
  const style = classifyArrowStyle(params.arrowType);
  const clampedProgress = Math.max(0, Math.min(1, params.progress));

  if (params.points.length < 2) {
    const origin = params.points[0] ?? { x: 0, y: 0 };
    return {
      d: '',
      headX: origin.x,
      headY: origin.y,
      headAngleDeg: 0,
      ...style,
    };
  }

  const basePoly = samplePolylinePath(
    params.points,
    params.controlPoint,
    params.curveType,
  );

  const rawLen = computeTotalLength(basePoly);
  const startDist = Math.max(0, params.shortenStartDist ?? 0);
  const endDist = Math.max(0, params.shortenEndDist);
  const maxTotalShorten = rawLen * 0.7;
  const totalShorten = startDist + endDist;
  const scale =
    totalShorten > maxTotalShorten && totalShorten > 1e-6
      ? maxTotalShorten / totalShorten
      : 1;
  const safeStart = startDist * scale;
  const safeEnd = endDist * scale;

  const startShortened = shortenPolylineStart(basePoly, safeStart);
  const shortened = shortenPolylineEnd(startShortened, safeEnd);
  const totalLen = computeTotalLength(shortened);
  const trimmed = trimPolylineFromStart(shortened, totalLen * clampedProgress);
  const finalPoints =
    style.styleKind === 'dribble' ? applyDribbleWave(trimmed) : trimmed;

  const head = finalPoints[finalPoints.length - 1];
  const prev = finalPoints[Math.max(0, finalPoints.length - 2)];
  const dx = head.x - prev.x;
  const dy = head.y - prev.y;
  const headAngleDeg =
    Math.hypot(dx, dy) > 1e-6 ? (Math.atan2(dy, dx) * 180) / Math.PI + 90 : 0;

  return {
    d: pointsToSvgPath(finalPoints),
    headX: head.x,
    headY: head.y,
    headAngleDeg,
    ...style,
  };
}

export function resolveManMarkGeometry(
  from: PitchLocalPoint,
  to: PitchLocalPoint,
  capsuleThreshold = MAN_MARK_CAPSULE_THRESHOLD,
): ManMarkGeometry25D {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= capsuleThreshold) {
    return {
      kind: 'capsule',
      cx: (from.x + to.x) / 2,
      cy: (from.y + to.y) / 2,
      length: dist + MAN_MARK_CAPSULE_PADDING,
      thickness: MAN_MARK_CAPSULE_THICKNESS,
      angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    };
  }

  return {
    kind: 'link',
    x1: from.x,
    y1: from.y,
    x2: to.x,
    y2: to.y,
    dotRadius: MAN_MARK_LINK_DOT_RADIUS,
  };
}
