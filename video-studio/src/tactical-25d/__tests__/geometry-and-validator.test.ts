import { describe, expect, it } from 'vitest';
import {
  buildArrowPath25D,
  buildCatmullRomPath,
  resolveManMarkGeometry,
  shortenPolylineEnd,
  shortenPolylineStart,
} from '../geometry';
import { detectPinOverlaps } from '../pin-validator';

function parsePathPoints(d: string): Array<{ x: number; y: number }> {
  const nums = d.match(/-?\d+(?:\.\d+)?/g);
  if (!nums) return [];
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < nums.length; i += 2) {
    pts.push({ x: Number(nums[i]), y: Number(nums[i + 1]) });
  }
  return pts;
}

function polylineLength(pts: ReadonlyArray<{ x: number; y: number }>): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return total;
}

describe('geometry & pin-validator', () => {
  it('case 1: Catmull-Rom path passes through all 4 player coordinates exactly', () => {
    const players = [
      { x: 10, y: 50 },
      { x: 35, y: 30 },
      { x: 65, y: 70 },
      { x: 90, y: 40 },
    ];
    const d = buildCatmullRomPath(players, 0.5);
    const segments = d.split(' C ');
    expect(segments.length).toBe(4);

    expect(segments[0]).toBe('M 10.000 50.000');
    const c1Nums = segments[1].split(' ').map(Number);
    expect(c1Nums[4]).toBeCloseTo(35, 3);
    expect(c1Nums[5]).toBeCloseTo(30, 3);

    const c2Nums = segments[2].split(' ').map(Number);
    expect(c2Nums[4]).toBeCloseTo(65, 3);
    expect(c2Nums[5]).toBeCloseTo(70, 3);

    const lastTwo = segments[3].split(' ').map(Number);
    expect(lastTwo[4]).toBeCloseTo(90, 3);
    expect(lastTwo[5]).toBeCloseTo(40, 3);
  });

  it('case 2: shortenPolylineEnd stops 3.2 short, dribble offsets normally, move sets dashArray and half progress halves length', () => {
    const base = [
      { x: 0, y: 50 },
      { x: 20, y: 50 },
    ];
    const shortened = shortenPolylineEnd(base, 3.2);
    const shortenedEnd = shortened[shortened.length - 1];
    expect(shortenedEnd.x).toBeCloseTo(16.8, 3);
    expect(shortenedEnd.y).toBeCloseTo(50, 3);

    const dribble = buildArrowPath25D({
      points: base,
      curveType: 'straight',
      arrowType: 'dribble',
      progress: 1,
      shortenEndDist: 0,
    });
    expect(dribble.styleKind).toBe('dribble');
    const dribblePts = parsePathPoints(dribble.d);
    const maxNormalOffset = Math.max(
      ...dribblePts.map((p) => Math.abs(p.y - 50)),
    );
    expect(maxNormalOffset).toBeGreaterThan(0.5);

    const moveFull = buildArrowPath25D({
      points: base,
      curveType: 'straight',
      arrowType: 'move',
      progress: 1,
      shortenEndDist: 0,
    });
    const moveHalf = buildArrowPath25D({
      points: base,
      curveType: 'straight',
      arrowType: 'move',
      progress: 0.5,
      shortenEndDist: 0,
    });
    expect(moveFull.dashArray).toBe('1.1 1.4');
    const fullLen = polylineLength(parsePathPoints(moveFull.d));
    const halfLen = polylineLength(parsePathPoints(moveHalf.d));
    expect(halfLen / fullLen).toBeCloseTo(0.5, 2);
  });

  it('case 3: resolveManMarkGeometry switches between capsule and link at d = 18', () => {
    const cap12 = resolveManMarkGeometry({ x: 10, y: 10 }, { x: 22, y: 10 });
    expect(cap12.kind).toBe('capsule');
    if (cap12.kind === 'capsule') {
      expect(cap12.length).toBeCloseTo(23, 3);
    }

    const cap18 = resolveManMarkGeometry({ x: 10, y: 10 }, { x: 28, y: 10 });
    expect(cap18.kind).toBe('capsule');

    const link = resolveManMarkGeometry({ x: 10, y: 10 }, { x: 28.1, y: 10 });
    expect(link.kind).toBe('link');
    if (link.kind === 'link') {
      expect(link.dotRadius).toBe(1.1);
    }
  });

  it('case 4: detectPinOverlaps flags close and vertically stacked pairs, ignores distant pairs', () => {
    const uiScale = 1;
    const warnings = detectPinOverlaps(
      [
        { id: 'p1', sx: 100, sy: 100 },
        { id: 'p2', sx: 110, sy: 100 }, // dist = 10 < 18
        { id: 'p3', sx: 200, sy: 200 },
        { id: 'p4', sx: 205, sy: 222 }, // dx = 5 < 12, dy = 22 < 28
        { id: 'p5', sx: 400, sy: 400 }, // far away
      ],
      uiScale,
      0,
      'slide-0',
    );

    const pairs = warnings.map((w) => `${w.playerAId}-${w.playerBId}`);
    expect(pairs).toContain('p1-p2');
    expect(pairs).toContain('p3-p4');
    expect(pairs.some((p) => p.includes('p5'))).toBe(false);
    expect(warnings.length).toBe(2);
  });

  it('case 5: arc curveType renders smooth quadratic bezier for 3-point, 2-point, and explicit controlPoint inputs', () => {
    const arc3 = buildArrowPath25D({
      points: [
        { x: 20, y: 80 },
        { x: 50, y: 40 },
        { x: 80, y: 80 },
      ],
      curveType: 'arc',
      arrowType: 'pass',
      progress: 1,
      shortenEndDist: 0,
    });
    const pts3 = parsePathPoints(arc3.d);
    expect(arc3.d.startsWith('M ')).toBe(true);
    expect(pts3.length).toBeGreaterThanOrEqual(49);
    const minDistToMid = Math.min(
      ...pts3.map((p) => Math.hypot(p.x - 50, p.y - 40)),
    );
    expect(minDistToMid).toBeLessThan(1.0);

    const arc2 = buildArrowPath25D({
      points: [
        { x: 20, y: 50 },
        { x: 80, y: 50 },
      ],
      curveType: 'arc',
      arrowType: 'pass',
      progress: 1,
      shortenEndDist: 0,
    });
    const pts2 = parsePathPoints(arc2.d);
    expect(pts2.length).toBeGreaterThanOrEqual(49);
    const maxDeviation = Math.max(...pts2.map((p) => Math.abs(p.y - 50)));
    expect(maxDeviation).toBeGreaterThan(3);

    const arcExplicit = buildArrowPath25D({
      points: [
        { x: 20, y: 80 },
        { x: 80, y: 80 },
      ],
      controlPoint: { x: 50, y: 20 },
      curveType: 'arc',
      arrowType: 'pass',
      progress: 1,
      shortenEndDist: 0,
    });
    const ptsExplicit = parsePathPoints(arcExplicit.d);
    const midExplicit = ptsExplicit[Math.floor(ptsExplicit.length / 2)];
    expect(midExplicit.x).toBeCloseTo(50, 1);
    expect(midExplicit.y).toBeCloseTo(50, 1);
  });

  it('case 6: shortenPolylineStart and buildArrowPath25D apply start margin and proportionally clamp very short arrows', () => {
    const startTrimmed = shortenPolylineStart(
      [
        { x: 10, y: 50 },
        { x: 50, y: 50 },
      ],
      2.8,
    );
    expect(startTrimmed[0].x).toBeCloseTo(12.8, 3);
    expect(startTrimmed[startTrimmed.length - 1].x).toBeCloseTo(50, 3);

    const normalArrow = buildArrowPath25D({
      points: [
        { x: 10, y: 50 },
        { x: 50, y: 50 },
      ],
      curveType: 'straight',
      arrowType: 'pass',
      progress: 1,
      shortenStartDist: 2.8,
      shortenEndDist: 3.2,
    });
    const normalPts = parsePathPoints(normalArrow.d);
    expect(normalPts[0].x).toBeCloseTo(12.8, 2);
    expect(normalArrow.headX).toBeCloseTo(46.8, 2);

    const shortArrow = buildArrowPath25D({
      points: [
        { x: 50, y: 50 },
        { x: 53, y: 50 },
      ],
      curveType: 'straight',
      arrowType: 'pass',
      progress: 1,
      shortenStartDist: 2.8,
      shortenEndDist: 3.2,
    });
    const shortLen = polylineLength(parsePathPoints(shortArrow.d));
    expect(shortLen).toBeGreaterThanOrEqual(0.8);
  });

  it('case 7 (dribble head angle): matches unwaved pass baseline within ±2° across progresses and ends at headX/headY', () => {
    const routes: Array<{
      curveType: 'straight' | 'curved';
      points: Array<{ x: number; y: number }>;
    }> = [
      {
        curveType: 'straight',
        points: [
          { x: 10, y: 80 },
          { x: 70, y: 20 },
        ],
      },
      {
        curveType: 'curved',
        points: [
          { x: 10, y: 80 },
          { x: 70, y: 20 },
        ],
      },
    ];
    const progresses = [0.25, 0.5, 0.75, 1.0];

    for (const route of routes) {
      for (const progress of progresses) {
        const dribble = buildArrowPath25D({
          points: route.points,
          curveType: route.curveType,
          arrowType: 'dribble',
          progress,
          shortenEndDist: 0,
        });
        const baseline = buildArrowPath25D({
          points: route.points,
          curveType: route.curveType,
          arrowType: 'pass',
          progress,
          shortenEndDist: 0,
        });

        expect(
          Math.abs(dribble.headAngleDeg - baseline.headAngleDeg),
        ).toBeLessThanOrEqual(2);
        const pts = parsePathPoints(dribble.d);
        const last = pts[pts.length - 1];
        expect(last.x).toBeCloseTo(dribble.headX, 2);
        expect(last.y).toBeCloseTo(dribble.headY, 2);
      }
    }
  });

  it('case 8 (dribble phase stability): wave normal offset stays aligned in the shared prefix between progress 0.5 and 1.0', () => {
    const points = [
      { x: 10, y: 50 },
      { x: 70, y: 50 },
    ];
    const half = buildArrowPath25D({
      points,
      curveType: 'straight',
      arrowType: 'dribble',
      progress: 0.5,
      shortenEndDist: 0,
    });
    const full = buildArrowPath25D({
      points,
      curveType: 'straight',
      arrowType: 'dribble',
      progress: 1.0,
      shortenEndDist: 0,
    });

    const halfPts = parsePathPoints(half.d);
    const fullPts = parsePathPoints(full.d);

    // Sample interior points well before the end taper of progress=0.5 (x in [14, 34])
    const sampleXs = [15, 20, 25, 30];
    const interpY = (
      pts: ReadonlyArray<{ x: number; y: number }>,
      x: number,
    ) => {
      for (let i = 1; i < pts.length; i++) {
        if (pts[i - 1].x <= x && pts[i].x >= x) {
          const span = pts[i].x - pts[i - 1].x;
          const t = span > 1e-6 ? (x - pts[i - 1].x) / span : 0;
          return pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t;
        }
      }
      return Number.NaN;
    };

    for (const x of sampleXs) {
      expect(interpY(halfPts, x)).toBeCloseTo(interpY(fullPts, x), 1);
    }
  });
});
