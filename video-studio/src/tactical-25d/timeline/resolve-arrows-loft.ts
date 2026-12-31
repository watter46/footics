/** Lofted 3D arc arrow and ball-synchronized trajectory helpers for 2.5D timelines. */

import { calculateBezierPoint } from '@/lib/tactical/engine/trajectory';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type {
  DomainArrowAnnotation as Arrow,
  DomainBallState as Ball,
} from '@/lib/types/tactical/domain-entities';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';

type AspectRatio = DomainTacticalPhase['aspectRatio'];

import { buildArrowPath25D } from '../geometry';
import {
  type Camera25DState,
  type PitchLayout25D,
  type PitchLocalPoint,
  projectPitchToScreen,
  screenNormToPitchLocal,
} from '../projection';
import {
  computeCumulativeU,
  parseSvgPolyline,
  resamplePolyline24,
} from './timeline-spans';
import type { ResolvedLoftedArrow25D } from './timeline-types';

export const BALL_CENTER_Y_RATIO = 0.6;

export function computeBallCenterOffsetY(
  depthScale: number,
  sizeScale: number,
  uiScale: number,
): number {
  return 8.0 * depthScale * sizeScale * uiScale * BALL_CENTER_Y_RATIO;
}

export function computeLoftHeightPx(
  progress: number,
  distPitch: number,
  depthScale: number,
  uiScale: number,
): {
  readonly loftNormalized: number;
  readonly loftHeightPx: number;
  readonly maxLoftPx: number;
} {
  const loftNormalized = Math.sin(Math.PI * Math.max(0, Math.min(1, progress)));
  const maxLoftPx =
    Math.min(88, Math.max(36, distPitch * 1.15)) * depthScale * uiScale;
  return {
    loftNormalized,
    loftHeightPx: loftNormalized * maxLoftPx,
    maxLoftPx,
  };
}

export function evaluateBallPitchPointAt(
  src: Ball,
  dst: Ball,
  t: number,
  aspectRatio: AspectRatio,
): PitchLocalPoint {
  const raw =
    dst.trajectory && dst.trajectory.type !== 'straight'
      ? calculateBezierPoint(src, dst, t, dst.trajectory)
      : { x: src.x + (dst.x - src.x) * t, y: src.y + (dst.y - src.y) * t };
  return screenNormToPitchLocal(
    { x: clampToScreenNorm(raw.x), y: clampToScreenNorm(raw.y) },
    aspectRatio,
  );
}

const projLoft = (
  pt: PitchLocalPoint,
  t: number,
  dist: number,
  cam: Camera25DState,
  lay: PitchLayout25D,
  ballSizeScale: number,
) => {
  const p = projectPitchToScreen(pt, cam, lay);
  return {
    x: p.sx,
    y:
      p.sy -
      computeBallCenterOffsetY(p.depthScale, ballSizeScale, lay.uiScale) -
      computeLoftHeightPx(t, dist, p.depthScale, lay.uiScale).loftHeightPx,
  };
};

function buildSyncPts(
  src: Ball,
  dst: Ball,
  dist: number,
  endT: number,
  ar: AspectRatio,
  cam: Camera25DState,
  lay: PitchLayout25D,
  ballSizeScale: number,
) {
  if (endT <= 1e-6) {
    return [
      projLoft(
        evaluateBallPitchPointAt(src, dst, 0, ar),
        0,
        dist,
        cam,
        lay,
        ballSizeScale,
      ),
    ];
  }
  return Array.from({ length: 25 }, (_, i) => {
    const t = (endT * i) / 24;
    return projLoft(
      evaluateBallPitchPointAt(src, dst, t, ar),
      t,
      dist,
      cam,
      lay,
      ballSizeScale,
    );
  });
}

function buildArrowLoftPts(
  a: Arrow,
  pts: readonly PitchLocalPoint[],
  cp: PitchLocalPoint | undefined,
  sStart: number,
  sEnd: number,
  prog: number,
  cam: Camera25DState,
  lay: PitchLayout25D,
  ballSizeScale: number,
) {
  const poly = parseSvgPolyline(
    buildArrowPath25D({
      points: pts,
      controlPoint: cp,
      curveType: a.curveType,
      arrowType: a.arrowType,
      progress: 1,
      shortenEndDist: sEnd,
      shortenStartDist: sStart,
    }).d,
  );
  if (poly.length < 2) return [];
  const sampled = resamplePolyline24(poly);
  const cumU = computeCumulativeU(sampled);
  const dist = Math.hypot(
    pts[pts.length - 1].x - pts[0].x,
    pts[pts.length - 1].y - pts[0].y,
  );
  const out: PitchLocalPoint[] = [];
  for (let i = 0; i < sampled.length; i++) {
    const u = cumU[i];
    if (u > prog) {
      if (i > 0) {
        const t =
          u - cumU[i - 1] > 1e-6 ? (prog - cumU[i - 1]) / (u - cumU[i - 1]) : 0;
        out.push(
          projLoft(
            {
              x: sampled[i - 1].x + (sampled[i].x - sampled[i - 1].x) * t,
              y: sampled[i - 1].y + (sampled[i].y - sampled[i - 1].y) * t,
            },
            prog,
            dist,
            cam,
            lay,
            ballSizeScale,
          ),
        );
      }
      break;
    }
    out.push(projLoft(sampled[i], u, dist, cam, lay, ballSizeScale));
  }
  return out;
}

export interface BuildLoftedArrowParams {
  readonly arrow: Arrow;
  readonly pts: readonly PitchLocalPoint[];
  readonly controlPoint: PitchLocalPoint | undefined;
  readonly shortenStart: number;
  readonly shortenEnd: number;
  readonly progress: number;
  readonly opacity: number;
  readonly isSync: boolean;
  readonly isSyncTx: boolean;
  readonly isPaused: boolean;
  readonly timeSec: number;
  readonly settleSec: number;
  readonly easedProgress: number;
  readonly ballSrc: Ball | undefined;
  readonly ballDst: Ball | undefined;
  readonly ballDist: number;
  readonly aspectRatio: AspectRatio;
  readonly camera: Camera25DState;
  readonly layout: PitchLayout25D;
  readonly hideOnMoveStart?: boolean;
  readonly ballSizeScale?: number;
}

export function buildLoftedArrow25D(
  params: BuildLoftedArrowParams,
): ResolvedLoftedArrow25D | null {
  const {
    arrow: a,
    pts,
    controlPoint: cp,
    shortenStart: sStart,
    shortenEnd: sEnd,
    progress,
    opacity,
    isSync,
    isSyncTx,
    isPaused,
    timeSec,
    settleSec,
    easedProgress,
    ballSrc: bSrc,
    ballDst: bDst,
    ballDist: bDist,
    aspectRatio: ar,
    camera,
    layout,
    hideOnMoveStart,
    ballSizeScale = 1,
  } = params;

  let cpProg = Math.max(0, Math.min(1, progress));
  let endT = cpProg;
  if (isSync && bSrc && bDst) {
    if (hideOnMoveStart === true) {
      cpProg = Math.max(0, Math.min(1, progress));
      endT = cpProg;
    } else if (isSyncTx) {
      cpProg = Math.max(0, Math.min(1, easedProgress));
      endT = cpProg;
    } else if (isPaused || timeSec >= settleSec) {
      cpProg = 1;
      endT = bDist > 4 ? Math.max(0.92, 1 - 1.5 / bDist) : 1;
    } else {
      return null;
    }
  }

  const sPts =
    isSync && bSrc && bDst
      ? buildSyncPts(bSrc, bDst, bDist, endT, ar, camera, layout, ballSizeScale)
      : buildArrowLoftPts(
          a,
          pts,
          cp,
          sStart,
          sEnd,
          cpProg,
          camera,
          layout,
          ballSizeScale,
        );
  if (sPts.length < 1) return null;

  const head = sPts[sPts.length - 1];
  const prev = sPts[Math.max(0, sPts.length - 2)];
  const d = sPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${p.y.toFixed(3)}`)
    .join(' ');

  return {
    id: a.id,
    d,
    startX: sPts[0].x,
    startY: sPts[0].y,
    headX: head.x,
    headY: head.y,
    headAngleDeg:
      Math.hypot(head.x - prev.x, head.y - prev.y) > 1e-6
        ? (Math.atan2(head.y - prev.y, head.x - prev.x) * 180) / Math.PI
        : 0,
    color: a.color,
    progress: cpProg,
    opacity,
  };
}
