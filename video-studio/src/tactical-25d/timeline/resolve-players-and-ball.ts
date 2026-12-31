/**
 * Player pins and ball trajectory/spin/loft resolver for 2.5D tactical timelines.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import type { EvaluatedTimelineFrame } from '@/lib/tactical/engine/timeline-evaluator';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type {
  DomainTacticalPhase,
  FocusBadgeMode,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import { BLUE_CHARCOAL_V2_PALETTE } from '../palette';
import {
  type Camera25DState,
  type PitchLayout25D,
  type PitchLocalPoint,
  projectPitchToScreen,
  screenNormToPitchLocal,
} from '../projection';
import { resolveMotionTrails25D } from './resolve-motion-trails';
import type {
  ResolvedBall25D,
  ResolvedMotionTrail25D,
  ResolvedPlayerPin25D,
  SlideSpan,
} from './timeline-types';

function shortLastName(name: string): string | undefined {
  const parts = name.trim().split(/\s+/);
  const last = parts[parts.length - 1];
  if (!last) return undefined;
  return last.slice(0, 10);
}

export function resolveFocusBadgeLabel(
  player: PitchPlayer,
  mode: FocusBadgeMode,
): string | undefined {
  const lastName =
    player.name !== undefined ? shortLastName(player.name) : undefined;
  const shirtNo =
    player.shirtNo !== undefined && player.shirtNo !== ''
      ? String(player.shirtNo)
      : undefined;
  if (mode === 'shirtNo') return shirtNo ?? lastName;
  if (mode === 'number_and_name') {
    if (shirtNo && lastName) return `#${shirtNo} ${lastName}`;
    return lastName ?? shirtNo;
  }
  return lastName ?? shirtNo;
}

function computeBallLoftHeightPx(
  t: number,
  distPitch: number,
  depthScale: number,
  uiScale: number,
): { readonly loftNormalized: number; readonly loftHeightPx: number } {
  const clampedT = Math.max(0, Math.min(1, t));
  const loftNormalized = Math.sin(Math.PI * clampedT);
  const maxLoftPx =
    Math.min(88, Math.max(36, distPitch * 1.15)) * depthScale * uiScale;
  return { loftNormalized, loftHeightPx: loftNormalized * maxLoftPx };
}

export interface ResolvePlayersAndBallParams {
  readonly phase: DomainTacticalPhase;
  readonly activeSpan: SlideSpan | undefined;
  readonly timelineFrame: EvaluatedTimelineFrame;
  readonly pitchPlayers: readonly PitchPlayer[];
  readonly pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>;
  readonly aspectRatio: DomainTacticalPhase['aspectRatio'];
  readonly camera: Camera25DState;
  readonly layout: PitchLayout25D;
  readonly timeSec: number;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  readonly highlightedIds: ReadonlySet<string>;
  readonly manMarkPlayerIds: ReadonlySet<string>;
  readonly showFocusBadge: boolean;
  readonly labeledPlayerIdSet: ReadonlySet<string> | null;
  readonly focusBadgeMode: FocusBadgeMode;
  readonly playerBadgeOpacityById?: ReadonlyMap<string, number>;
}

export function resolvePlayersAndBall25D(params: ResolvePlayersAndBallParams): {
  readonly players: readonly ResolvedPlayerPin25D[];
  readonly ball: ResolvedBall25D | null;
  readonly motionTrails: readonly ResolvedMotionTrail25D[];
} {
  const {
    phase,
    activeSpan,
    timelineFrame,
    pitchPlayers,
    pitchPlayersById,
    aspectRatio,
    camera,
    layout,
    timeSec,
    overlayOverrides,
    highlightedIds,
    manMarkPlayerIds,
    showFocusBadge,
    labeledPlayerIdSet,
    focusBadgeMode,
    playerBadgeOpacityById,
  } = params;
  const activeSlideId = activeSpan?.slide.id ?? timelineFrame.slide.id;
  const slideOverride = activeSlideId
    ? overlayOverrides?.slideOverrides?.[activeSlideId]
    : undefined;
  const elapsedPauseSec = Math.max(
    0,
    timeSec -
      ((activeSpan?.startSec ?? 0) +
        (activeSpan?.preMoveSec ?? 0) +
        (activeSpan?.transitionSec ?? 0)),
  );
  const focusCount = highlightedIds.size;
  const explicitDim =
    slideOverride?.dimOthersOpacity ?? overlayOverrides?.dimOthersOpacity;
  const shouldDimNonFocus =
    focusCount >= 1 && (explicitDim !== undefined || focusCount <= 3);
  const dimFactor = explicitDim ?? BLUE_CHARCOAL_V2_PALETTE.nonFocusDimOpacity;
  const awayMinPinOpacity =
    BLUE_CHARCOAL_V2_PALETTE.awayDimMinOpacity /
    BLUE_CHARCOAL_V2_PALETTE.awayOpacity;

  const motionTrails = resolveMotionTrails25D({
    phase,
    activeSpan,
    timelineFrame,
    pitchPlayers,
    aspectRatio,
    elapsedPauseSec,
    overlayOverrides,
    highlightedIds,
  });

  const players: ResolvedPlayerPin25D[] = pitchPlayers
    .map((p) => {
      const pitchPos =
        pitchPlayersById.get(p.id) ?? screenNormToPitchLocal(p, aspectRatio);
      const proj = projectPitchToScreen(pitchPos, camera, layout);
      const baseOpacity = timelineFrame.playerOpacityMap[p.id]?.opacity ?? 1;
      const highlightRing = highlightedIds.has(p.id);
      const opacity =
        shouldDimNonFocus && !highlightRing && !manMarkPlayerIds.has(p.id)
          ? p.team === 'away'
            ? Math.min(
                baseOpacity,
                Math.max(
                  baseOpacity * dimFactor,
                  baseOpacity * awayMinPinOpacity,
                ),
              )
            : baseOpacity * dimFactor
          : baseOpacity;
      const shouldShowLabel =
        highlightRing &&
        showFocusBadge &&
        (labeledPlayerIdSet === null || labeledPlayerIdSet.has(p.id));
      const focusBadgeLabel = shouldShowLabel
        ? resolveFocusBadgeLabel(p, focusBadgeMode)
        : undefined;
      const focusBadgeOpacity = shouldShowLabel
        ? playerBadgeOpacityById?.get(p.id)
        : undefined;
      return {
        id: p.id,
        team: p.team,
        shirtNo: p.shirtNo,
        name: p.name,
        position: p.position,
        pitchX: pitchPos.x,
        pitchY: pitchPos.y,
        screenX: proj.sx,
        screenY: proj.sy,
        depthScale: proj.depthScale,
        highlightRing,
        focusBadgeLabel,
        ...(focusBadgeOpacity !== undefined ? { focusBadgeOpacity } : {}),
        opacity,
      };
    })
    .sort((a, b) => a.screenY - b.screenY);

  const rawBall = timelineFrame.slide.ball;
  let ball: ResolvedBall25D | null = null;
  if (rawBall.visible) {
    const pitchPos = screenNormToPitchLocal(rawBall, aspectRatio);
    const proj = projectPitchToScreen(pitchPos, camera, layout);
    let loftNormalized = 0;
    let loftHeightPx = 0;
    let spinAngleDeg = 0;
    let landingScreenX: number | undefined;
    let landingScreenY: number | undefined;
    if (
      timelineFrame.isPaused === false &&
      timelineFrame.transitionSourceSlide &&
      timelineFrame.transitionTargetSlide
    ) {
      const srcBall = timelineFrame.transitionSourceSlide.ball;
      const dstBall = timelineFrame.transitionTargetSlide.ball;
      const srcPt = screenNormToPitchLocal(srcBall, aspectRatio);
      const dstPt = screenNormToPitchLocal(dstBall, aspectRatio);
      const distPitch = Math.hypot(dstPt.x - srcPt.x, dstPt.y - srcPt.y);
      spinAngleDeg = (distPitch * timelineFrame.easedProgress * 12) % 360;
      const landingProj = projectPitchToScreen(dstPt, camera, layout);
      landingScreenX = landingProj.sx;
      landingScreenY = landingProj.sy;
      const isLofted =
        dstBall.trajectory?.lofted === true ||
        (distPitch >= 28 &&
          dstBall.trajectory?.type !== undefined &&
          dstBall.trajectory.type !== 'straight');
      if (isLofted) {
        const loft = computeBallLoftHeightPx(
          timelineFrame.easedProgress,
          distPitch,
          proj.depthScale,
          layout.uiScale,
        );
        loftNormalized = loft.loftNormalized;
        loftHeightPx = loft.loftHeightPx;
      }
    } else if (timelineFrame.isPaused && activeSpan) {
      const prevSlide = phase.slides[activeSpan.slideIndex - 1];
      if (prevSlide) {
        const p0 = screenNormToPitchLocal(prevSlide.ball, aspectRatio);
        const p1 = screenNormToPitchLocal(activeSpan.slide.ball, aspectRatio);
        spinAngleDeg = (Math.hypot(p1.x - p0.x, p1.y - p0.y) * 12) % 360;
      }
    }
    ball = {
      pitchX: pitchPos.x,
      pitchY: pitchPos.y,
      screenX: proj.sx,
      screenY: proj.sy,
      depthScale: proj.depthScale,
      sizeScale: rawBall.sizeScale ?? 1,
      loftHeightPx,
      loftNormalized,
      spinAngleDeg,
      ...(landingScreenX !== undefined ? { landingScreenX } : {}),
      ...(landingScreenY !== undefined ? { landingScreenY } : {}),
    };
  }
  return { players, ball, motionTrails };
}
