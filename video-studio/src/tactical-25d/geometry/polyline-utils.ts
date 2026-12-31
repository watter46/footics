import type { PitchLocalPoint } from '../projection';

export const CURVE_SAMPLE_SEGMENTS = 48;
const DRIBBLE_AMPLITUDE = 1.1;
const DRIBBLE_WAVELENGTH = 4.0;
const DRIBBLE_START_TAPER_LEN = 1.8;
const DRIBBLE_END_TAPER_LEN = 1.8;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function formatNum(value: number): string {
  return value.toFixed(3);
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

export function sampleQuadraticBezier(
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

export function samplePolyline(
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

export function computeTotalLength(points: readonly PitchLocalPoint[]): number {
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

export function trimPolylineFromStart(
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

export function applyDribbleWave(
  points: readonly PitchLocalPoint[],
): PitchLocalPoint[] {
  if (points.length < 2) return [...points];
  const total = computeTotalLength(points);
  if (total <= 1e-6) return [...points];

  const startTaperLen = Math.min(DRIBBLE_START_TAPER_LEN, total * 0.25);
  const endTaperLen = Math.min(DRIBBLE_END_TAPER_LEN, total * 0.3);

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
    const startTaper =
      startTaperLen > 1e-6 ? smoothstep(acc / startTaperLen) : 1;
    const endTaper =
      endTaperLen > 1e-6 ? smoothstep((total - acc) / endTaperLen) : 1;
    const taper = startTaper * endTaper;
    const offset =
      Math.sin((acc / DRIBBLE_WAVELENGTH) * Math.PI * 2) *
      DRIBBLE_AMPLITUDE *
      taper;
    out.push({
      x: points[i].x + nx * offset,
      y: points[i].y + ny * offset,
    });
  }
  return out;
}

export function pointsToSvgPath(points: readonly PitchLocalPoint[]): string {
  if (points.length === 0) return '';
  let d = `M ${formatNum(points[0].x)} ${formatNum(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${formatNum(points[i].x)} ${formatNum(points[i].y)}`;
  }
  return d;
}

export function resolveCurveControlPoint(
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

export function samplePolylinePath(
  points: readonly PitchLocalPoint[],
  controlPoint?: PitchLocalPoint,
  curveType?: 'straight' | 'curved' | 'arc',
): PitchLocalPoint[] {
  const resolvedControlPoint =
    curveType !== 'straight'
      ? resolveCurveControlPoint(points, controlPoint)
      : undefined;

  return resolvedControlPoint
    ? sampleQuadraticBezier(
        points[0],
        resolvedControlPoint,
        points[points.length - 1],
        CURVE_SAMPLE_SEGMENTS,
      )
    : samplePolyline(points, CURVE_SAMPLE_SEGMENTS);
}
