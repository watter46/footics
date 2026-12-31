/** Ground and lofted 3D arc arrow evaluator for 2.5D tactical timelines. */

import type { DomainArrowAnnotation as Arrow } from '@/lib/types/tactical/domain-entities';
import type {
  DomainSlide,
  DomainTacticalPhase,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';

type AspectRatio = DomainTacticalPhase['aspectRatio'];

import { buildArrowPath25D } from '../geometry';
import {
  type Camera25DState,
  type PitchLayout25D,
  type PitchLocalPoint,
  screenNormToPitchLocal,
} from '../projection';
import {
  buildLoftedArrow25D,
  computeLoftHeightPx,
  evaluateBallPitchPointAt,
} from './resolve-arrows-loft';
import { isManMarkArrow } from './resolve-zones-and-marks';
import {
  computeFadeAlpha,
  computeFlowDashOffset,
  DEFAULT_FLOW_DASH_SPEED_PX,
  easeOutCubic,
  FLOW_DASH_GAP_PITCH,
  FLOW_DASH_LEN_PITCH,
  mergeAcrossConsecutiveSlides,
} from './timeline-spans';
import type {
  ResolvedArrow25D,
  ResolvedLoftedArrow25D,
  SlideSpan,
} from './timeline-types';

export { computeLoftHeightPx, evaluateBallPitchPointAt };

const FADE_SEC = 0.25;
const START_MARGIN = 2.8;
const END_SHORTEN = 3.2;
const NEAR_DIST = 5.0;

export interface ResolvedArrowsResult {
  readonly arrows: readonly ResolvedArrow25D[];
  readonly loftedArrows: readonly ResolvedLoftedArrow25D[];
}

export interface ResolveArrows25DParams {
  readonly spans: readonly SlideSpan[];
  readonly slides: readonly DomainSlide[];
  readonly aspectRatio: AspectRatio;
  readonly timeSec: number;
  readonly isPaused: boolean;
  readonly isPreMove: boolean;
  readonly nextSlideIndex: number;
  readonly easedProgress: number;
  readonly pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>;
  readonly camera: Camera25DState;
  readonly layout: PitchLayout25D;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
}

const nearPlayer = (
  pt: PitchLocalPoint,
  map: ReadonlyMap<string, PitchLocalPoint>,
) => {
  for (const p of map.values()) {
    if (Math.hypot(pt.x - p.x, pt.y - p.y) <= NEAR_DIST) return true;
  }
  return false;
};

const resolvePts = (
  a: Arrow,
  ar: AspectRatio,
  map: ReadonlyMap<string, PitchLocalPoint>,
) => {
  const pts = a.points.map((p) => screenNormToPitchLocal(p, ar));
  if (pts.length >= 2) {
    const s = a.sourcePlayerId ? map.get(a.sourcePlayerId) : undefined;
    const d = a.targetPlayerId ? map.get(a.targetPlayerId) : undefined;
    if (s) pts[0] = s;
    if (d) pts[pts.length - 1] = d;
  }
  return pts;
};

export function resolveArrows25D(
  params: ResolveArrows25DParams,
): ResolvedArrowsResult {
  const {
    spans,
    slides,
    aspectRatio: ar,
    timeSec,
    isPaused,
    isPreMove,
    nextSlideIndex,
    easedProgress,
    pitchPlayersById: players,
    camera,
    layout,
    overlayOverrides,
  } = params;
  const arrows: ResolvedArrow25D[] = [];
  const loftedArrows: ResolvedLoftedArrow25D[] = [];

  for (const e of mergeAcrossConsecutiveSlides(spans, (s) =>
    s.arrows.filter((a) => !isManMarkArrow(a)),
  )) {
    const a = e.item;
    const ov = overlayOverrides?.arrowTimings?.[a.id];
    const isLofted =
      a.lofted === true ||
      (a.arrowType === 'pass' && a.lofted !== false && e.ballLofted === true);
    const bSrc =
      e.firstSlideIndex > 0 ? slides[e.firstSlideIndex - 1]?.ball : undefined;
    const bDst = slides[e.firstSlideIndex]?.ball;
    const bDist =
      isLofted && a.arrowType === 'pass' && bSrc && bDst
        ? Math.hypot(
            screenNormToPitchLocal(bDst, ar).x -
              screenNormToPitchLocal(bSrc, ar).x,
            screenNormToPitchLocal(bDst, ar).y -
              screenNormToPitchLocal(bSrc, ar).y,
          )
        : 0;
    const isSync = Boolean(
      isLofted && a.arrowType === 'pass' && bSrc && bDst && bDist > 1e-3,
    );
    const isPreMoveHide = ov?.hideOnMoveStart === true;
    const isSyncTx =
      isSync &&
      !isPreMoveHide &&
      !isPaused &&
      !isPreMove &&
      nextSlideIndex === e.firstSlideIndex;
    const startSec =
      ov?.startSec ??
      (isSync && !isPreMoveHide && e.preMoveSec > 0
        ? e.startSec + e.preMoveSec
        : isSyncTx
          ? e.startSec
          : e.startSec + (a.effect?.delay ?? 0.15));
    const opacity = computeFadeAlpha(
      timeSec,
      startSec,
      ov?.endSec ?? e.endSec,
      ov?.fadeInSec ?? FADE_SEC,
      ov?.fadeOutSec ?? FADE_SEC,
    );
    if (opacity <= 0) continue;

    const dur =
      isPreMoveHide && e.preMoveSec > 0
        ? Math.min(
            e.preMoveSec * 0.9,
            ov?.drawDurationSec ?? e.preMoveSec * 0.65,
          )
        : (ov?.drawDurationSec ?? Math.min(0.65, e.transitionSec * 0.65));
    const progress = easeOutCubic(dur > 0 ? (timeSec - startSec) / dur : 1);
    const pts = resolvePts(a, ar, players);
    if (pts.length < 2) continue;
    const cp = a.controlPoint
      ? screenNormToPitchLocal(a.controlPoint, ar)
      : undefined;
    const sStart =
      (a.sourcePlayerId && players.has(a.sourcePlayerId)) ||
      nearPlayer(pts[0], players)
        ? START_MARGIN
        : 0;
    const sEnd =
      (a.targetPlayerId && players.has(a.targetPlayerId)) ||
      nearPlayer(pts[pts.length - 1], players)
        ? END_SHORTEN
        : 0;
    const built = buildArrowPath25D({
      points: pts,
      controlPoint: cp,
      curveType: a.curveType,
      arrowType: a.arrowType,
      progress,
      shortenEndDist: sEnd,
      shortenStartDist: sStart,
    });
    const isFlow = ov?.flowDash === true;
    const dashOffset = isFlow
      ? computeFlowDashOffset(
          timeSec - startSec,
          ov?.flowDashSpeedPxPerSec ?? DEFAULT_FLOW_DASH_SPEED_PX,
          layout.pitchW,
          layout.uiScale,
        )
      : undefined;
    arrows.push({
      id: a.id,
      arrowType: a.arrowType,
      styleKind: built.styleKind,
      d: built.d,
      headX: built.headX,
      headY: built.headY,
      headAngleDeg: built.headAngleDeg,
      dashArray: isFlow
        ? `${FLOW_DASH_LEN_PITCH} ${FLOW_DASH_GAP_PITCH}`
        : built.dashArray,
      ...(dashOffset !== undefined ? { dashOffset } : {}),
      ...(isFlow ? { flowDash: true } : {}),
      useGlow: built.useGlow,
      color: a.color,
      isLofted,
      progress,
      opacity,
    });
    if (!isLofted) continue;

    const lofted = buildLoftedArrow25D({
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
      settleSec: e.startSec + e.preMoveSec + e.transitionSec,
      easedProgress,
      ballSrc: bSrc,
      ballDst: bDst,
      ballDist: bDist,
      aspectRatio: ar,
      camera,
      layout,
      hideOnMoveStart: isPreMoveHide,
      ballSizeScale: 1,
    });
    if (lofted) loftedArrows.push(lofted);
  }
  return { arrows, loftedArrows };
}
