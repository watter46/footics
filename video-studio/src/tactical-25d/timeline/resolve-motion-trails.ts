/**
 * Motion trail path resolver for 2.5D tactical timelines.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import type { EvaluatedTimelineFrame } from '@/lib/tactical/engine/timeline-evaluator';
import { calculateBezierPoint } from '@/lib/tactical/engine/trajectory';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type {
  DomainTacticalPhase,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import { BLUE_CHARCOAL_V2_PALETTE } from '../palette';
import { type PitchLocalPoint, screenNormToPitchLocal } from '../projection';
import type { ResolvedMotionTrail25D, SlideSpan } from './timeline-types';

export interface ResolveMotionTrailsParams {
  readonly phase: DomainTacticalPhase;
  readonly activeSpan: SlideSpan | undefined;
  readonly timelineFrame: EvaluatedTimelineFrame;
  readonly pitchPlayers: readonly PitchPlayer[];
  readonly aspectRatio: DomainTacticalPhase['aspectRatio'];
  readonly elapsedPauseSec: number;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  readonly highlightedIds: ReadonlySet<string>;
}

export function resolveMotionTrails25D(
  params: ResolveMotionTrailsParams,
): readonly ResolvedMotionTrail25D[] {
  const {
    phase,
    activeSpan,
    timelineFrame,
    pitchPlayers,
    aspectRatio,
    elapsedPauseSec,
    overlayOverrides,
    highlightedIds,
  } = params;
  const activeSlideId = activeSpan?.slide.id ?? timelineFrame.slide.id;
  const slideOverride = activeSlideId
    ? overlayOverrides?.slideOverrides?.[activeSlideId]
    : undefined;
  const motionTrailMode =
    slideOverride?.motionTrail ?? overlayOverrides?.motionTrail ?? 'none';
  const fadeAfterMove =
    slideOverride?.motionTrailFadeAfterMove ??
    overlayOverrides?.motionTrailFadeAfterMove ??
    false;
  const motionTrails: ResolvedMotionTrail25D[] = [];
  if (
    motionTrailMode === 'none' ||
    !activeSpan ||
    activeSpan.slideIndex <= 0 ||
    activeSpan.transitionSec <= 0 ||
    timelineFrame.isPreMove === true
  ) {
    return motionTrails;
  }

  const prevSlide = phase.slides[activeSpan.slideIndex - 1];
  const trailProgress = timelineFrame.isPaused
    ? 1
    : timelineFrame.easedProgress;
  const trailOpacity = timelineFrame.isPaused
    ? fadeAfterMove
      ? Math.max(0, 1 - elapsedPauseSec / 0.6)
      : 1 - 0.4 * Math.min(1, elapsedPauseSec / 0.25)
    : 1;
  if (!prevSlide || trailProgress <= 0.01 || trailOpacity <= 0) {
    return motionTrails;
  }

  const prevById = new Map(
    prevSlide.players.filter((p) => p.area === 'pitch').map((p) => [p.id, p]),
  );
  const currById = new Map(
    activeSpan.slide.players
      .filter((p) => p.area === 'pitch')
      .map((p) => [p.id, p]),
  );
  const minDist = motionTrailMode === 'focus' ? 4.0 : 6.0;
  const steps = 20;

  for (const framePlayer of pitchPlayers) {
    const prevPlayer = prevById.get(framePlayer.id);
    const currPlayer = currById.get(framePlayer.id);
    if (!prevPlayer || !currPlayer) continue;
    if (motionTrailMode === 'focus' && !highlightedIds.has(currPlayer.id)) {
      continue;
    }
    const p0 = screenNormToPitchLocal(prevPlayer, aspectRatio);
    const p1 = screenNormToPitchLocal(currPlayer, aspectRatio);
    if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < minDist) continue;
    const hasCurve =
      currPlayer.trajectory !== undefined &&
      currPlayer.trajectory.type !== 'straight';
    let startPt: PitchLocalPoint | undefined;
    let endPt: PitchLocalPoint | undefined;
    let d = '';
    for (let i = 0; i <= steps; i++) {
      const t = (trailProgress * i) / steps;
      const pt =
        hasCurve && currPlayer.trajectory
          ? calculateBezierPoint(
              prevPlayer,
              currPlayer,
              t,
              currPlayer.trajectory,
            )
          : {
              x: prevPlayer.x + (currPlayer.x - prevPlayer.x) * t,
              y: prevPlayer.y + (currPlayer.y - prevPlayer.y) * t,
            };
      const pitchPt = screenNormToPitchLocal(
        { x: clampToScreenNorm(pt.x), y: clampToScreenNorm(pt.y) },
        aspectRatio,
      );
      if (i === 0) {
        startPt = pitchPt;
        d = `M ${pitchPt.x} ${pitchPt.y}`;
      } else {
        d += ` L ${pitchPt.x} ${pitchPt.y}`;
      }
      endPt = pitchPt;
    }
    if (!startPt || !endPt) continue;
    const color = highlightedIds.has(currPlayer.id)
      ? BLUE_CHARCOAL_V2_PALETTE.arrowMove
      : currPlayer.team === 'home'
        ? BLUE_CHARCOAL_V2_PALETTE.homePlayerStroke
        : currPlayer.team === 'away'
          ? '#CBD5E1'
          : '#E2E8F0';
    motionTrails.push({
      id: `${activeSpan.slide.id}-${currPlayer.id}`,
      playerId: currPlayer.id,
      team: currPlayer.team,
      d,
      startX: startPt.x,
      startY: startPt.y,
      endX: endPt.x,
      endY: endPt.y,
      color,
      opacity: trailOpacity,
    });
  }

  return motionTrails;
}
