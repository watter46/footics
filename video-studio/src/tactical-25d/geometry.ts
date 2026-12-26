import type {
  DomainArrowAnnotation,
  PitchPlayer,
} from '@/lib/types/tactical/domain-entities';
import type { PitchLocalPoint } from './projection';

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

const CURVE_SAMPLE_SEGMENTS = 48;
const DRIBBLE_AMPLITUDE = 1.1;
const DRIBBLE_WAVELENGTH = 4.0;
const MAN_MARK_CAPSULE_THRESHOLD = 18;
const MAN_MARK_CAPSULE_PADDING = 11;
const MAN_MARK_CAPSULE_THICKNESS = 9.5;
const MAN_MARK_LINK_DOT_RADIUS = 1.1;

function formatNum(value: number): string {
  return value.toFixed(3);
}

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

export function buildCatmullRomPath(
  points: readonly PitchLocalPoint[],
  tension = 0.5,
): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${formatNum(points[0].x)} ${formatNum(points[0].y)}`;
  }
  if (points.length === 2) {
    return `M ${formatNum(points[0].x)} ${formatNum(points[0].y)} L ${formatNum(points[1].x)} ${formatNum(points[1].y)}`;
  }

  const scale = tension / 3;
  let d = `M ${formatNum(points[0].x)} ${formatNum(points[0].y)}`;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;

    const cp1x = p1.x + (p2.x - p0.x) * scale;
    const cp1y = p1.y + (p2.y - p0.y) * scale;
    const cp2x = p2.x - (p3.x - p1.x) * scale;
    const cp2y = p2.y - (p3.y - p1.y) * scale;

    d += ` C ${formatNum(cp1x)} ${formatNum(cp1y)} ${formatNum(cp2x)} ${formatNum(cp2y)} ${formatNum(p2.x)} ${formatNum(p2.y)}`;
  }

  return d;
}

function sampleQuadraticBezier(
  p0: PitchLocalPoint,
  cp: PitchLocalPoint,
  p1: PitchLocalPoint,
  segments: number,
): PitchLocalPoint[] {
  const result: PitchLocalPoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const inv = 1 - t;
    result.push({
      x: inv * inv * p0.x + 2 * inv * t * cp.x + t * t * p1.x,
      y: inv * inv * p0.y + 2 * inv * t * cp.y + t * t * p1.y,
    });
  }
  return result;
}

function samplePolyline(
  points: readonly PitchLocalPoint[],
  segments: number,
): PitchLocalPoint[] {
  if (points.length < 2) return [...points];
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y,
    );
    cumLen.push(total);
  }
  if (total <= 1e-6) return [points[0], points[points.length - 1]];

  const result: PitchLocalPoint[] = [];
  let segIdx = 0;
  for (let i = 0; i <= segments; i++) {
    const target = (total * i) / segments;
    while (segIdx < points.length - 2 && cumLen[segIdx + 1] < target) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segLen = segEnd - segStart;
    const ratio = segLen > 1e-6 ? (target - segStart) / segLen : 0;
    const a = points[segIdx];
    const b = points[segIdx + 1];
    result.push({
      x: a.x + (b.x - a.x) * ratio,
      y: a.y + (b.y - a.y) * ratio,
    });
  }
  return result;
}

function computeTotalLength(points: readonly PitchLocalPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y,
    );
  }
  return total;
}

export function shortenPolylineStart(
  points: readonly PitchLocalPoint[],
  shortenDist: number,
): PitchLocalPoint[] {
  if (points.length < 2 || shortenDist <= 0) return [...points];
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (acc + segLen >= shortenDist) {
      const remain = shortenDist - acc;
      const ratio = segLen > 1e-6 ? remain / segLen : 0;
      const startPt: PitchLocalPoint = {
        x: prev.x + (curr.x - prev.x) * ratio,
        y: prev.y + (curr.y - prev.y) * ratio,
      };
      return [startPt, ...points.slice(i)];
    }
    acc += segLen;
  }
  const last = points[points.length - 1];
  return [last, last];
}

export function shortenPolylineEnd(
  points: readonly PitchLocalPoint[],
  shortenDist: number,
): PitchLocalPoint[] {
  if (points.length < 2 || shortenDist <= 0) return [...points];
  const total = computeTotalLength(points);
  const keepLen = total - shortenDist;
  if (keepLen <= 1e-6) {
    return [points[0], points[0]];
  }
  return trimPolylineFromStart(points, keepLen);
}

function trimPolylineFromStart(
  points: readonly PitchLocalPoint[],
  targetLen: number,
): PitchLocalPoint[] {
  if (points.length < 2) return [...points];
  if (targetLen <= 0) return [points[0], points[0]];

  const out: PitchLocalPoint[] = [points[0]];
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (acc + segLen >= targetLen) {
      const remain = targetLen - acc;
      const ratio = segLen > 1e-6 ? remain / segLen : 0;
      out.push({
        x: prev.x + (curr.x - prev.x) * ratio,
        y: prev.y + (curr.y - prev.y) * ratio,
      });
      return out;
    }
    out.push(curr);
    acc += segLen;
  }
  return out;
}

function applyDribbleWave(
  points: readonly PitchLocalPoint[],
): PitchLocalPoint[] {
  if (points.length < 2) return [...points];
  const total = computeTotalLength(points);
  if (total <= 1e-6) return [...points];

  const out: PitchLocalPoint[] = [];
  let acc = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) {
      acc += Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y,
      );
    }
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty);
    if (len <= 1e-6) {
      out.push(points[i]);
      continue;
    }
    const nx = -ty / len;
    const ny = tx / len;
    const u = acc / total;
    const taper = Math.min(1, u / 0.12, (1 - u) / 0.12);
    const offset =
      Math.sin((acc / DRIBBLE_WAVELENGTH) * Math.PI * 2) *
      DRIBBLE_AMPLITUDE *
      Math.max(0, taper);
    out.push({
      x: points[i].x + nx * offset,
      y: points[i].y + ny * offset,
    });
  }
  return out;
}

function pointsToSvgPath(points: readonly PitchLocalPoint[]): string {
  if (points.length === 0) return '';
  let d = `M ${formatNum(points[0].x)} ${formatNum(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${formatNum(points[i].x)} ${formatNum(points[i].y)}`;
  }
  return d;
}

function resolveCurveControlPoint(
  points: readonly PitchLocalPoint[],
  controlPoint?: PitchLocalPoint,
): PitchLocalPoint | undefined {
  if (controlPoint) return controlPoint;
  if (points.length === 3) {
    const p0 = points[0];
    const m = points[1];
    const p2 = points[2];
    return {
      x: 2 * m.x - 0.5 * (p0.x + p2.x),
      y: 2 * m.y - 0.5 * (p0.y + p2.y),
    };
  }
  if (points.length === 2) {
    const p0 = points[0];
    const p2 = points[1];
    const dx = p2.x - p0.x;
    const dy = p2.y - p0.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return undefined;
    const offset = dist * 0.18;
    return {
      x: (p0.x + p2.x) * 0.5 + (-dy / dist) * offset,
      y: (p0.y + p2.y) * 0.5 + (dx / dist) * offset,
    };
  }
  return undefined;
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

  const resolvedControlPoint =
    params.curveType !== 'straight'
      ? resolveCurveControlPoint(params.points, params.controlPoint)
      : undefined;

  const basePoly = resolvedControlPoint
    ? sampleQuadraticBezier(
        params.points[0],
        resolvedControlPoint,
        params.points[params.points.length - 1],
        CURVE_SAMPLE_SEGMENTS,
      )
    : samplePolyline(params.points, CURVE_SAMPLE_SEGMENTS);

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
