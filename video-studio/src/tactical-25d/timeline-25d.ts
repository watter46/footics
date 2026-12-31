/**
 * 2.5D tactical timeline evaluator orchestrator.
 * Composes pure evaluators in `./timeline/*` and preserves the public API.
 */

import { evaluateTimelineFrame } from '@/lib/tactical/engine/timeline-evaluator';
import { toMilliseconds } from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type {
  FocusBadgeBehavior,
  FocusBadgeMode,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  buildCssPitchTransform,
  type PitchLocalPoint,
  resolvePitchLayout25D,
  sampleCamera25D,
  screenNormToPitchLocal,
} from './projection';
import {
  computeArrowsEndFadeOpacity,
  computePlayerBadgeBoundaryOpacityMap,
} from './timeline/focus-badge-opacity';
import { resolveArrows25D } from './timeline/resolve-arrows';
import {
  resolveCalloutsAndBadgeSlots25D,
  resolvePlayersAndBall25D,
} from './timeline/resolve-players-and-callouts';
import { resolveZonesAndMarks } from './timeline/resolve-zones-and-marks';
import {
  buildSlideSpans,
  computeFadeAlpha,
  computeFlowDashOffset,
  computeFocusBadgeOpacity,
  DEFAULT_FLOW_DASH_SPEED_PX,
  FLOW_DASH_GAP_PITCH,
  FLOW_DASH_LEN_PITCH,
  mergeAcrossConsecutiveSlides,
  resolveBeatProgress25D,
} from './timeline/timeline-spans';

export type { ResolvedVideoBrandMark } from '../tactical-video-adapter';
export type {
  Evaluate25DFrameParams,
  Evaluated25DFrame,
  FocusBadgeOpacityParams,
  ResolvedAreaZone25D,
  ResolvedArrow25D,
  ResolvedBall25D,
  ResolvedBeatProgress25D,
  ResolvedBlockBox25D,
  ResolvedCallout25D,
  ResolvedLineGroup25D,
  ResolvedLoftedArrow25D,
  ResolvedManMark25D,
  ResolvedMotionTrail25D,
  ResolvedPlayerPin25D,
} from './timeline/timeline-types';

import type {
  Evaluate25DFrameParams,
  Evaluated25DFrame,
} from './timeline/timeline-types';

export {
  computeFlowDashOffset,
  computeFocusBadgeOpacity,
  DEFAULT_FLOW_DASH_SPEED_PX,
  FLOW_DASH_GAP_PITCH,
  FLOW_DASH_LEN_PITCH,
};

const FADE_CALLOUT_SEC = 0.25;

export function evaluate25DFrame(
  params: Evaluate25DFrameParams,
): Evaluated25DFrame {
  const {
    phase,
    timeSec,
    totalSec,
    width,
    height,
    cameraPreset,
    autoSlideLabelCard,
    teamVisibility,
    overlayOverrides,
  } = params;

  const aspectRatio = phase.aspectRatio;
  const layout = resolvePitchLayout25D(width, height, aspectRatio);
  const camera = sampleCamera25D({
    timeSec,
    totalSec,
    cameraPreset,
    layout,
    phase,
    cameraOverrides: overlayOverrides?.camera,
  });
  const cssPitchTransform = buildCssPitchTransform(camera, layout);

  const ringRotationDeg = (timeSec * 66) % 360;
  const heatPulseScale = 1 + Math.sin(timeSec * 7.5) * 0.08;

  const timelineFrame = evaluateTimelineFrame(
    phase,
    toMilliseconds(timeSec * 1000),
  );
  const spans = buildSlideSpans(phase.slides, totalSec);

  const pitchPlayers = timelineFrame.slide.players.filter(
    (p): p is PitchPlayer =>
      p.area === 'pitch' &&
      (teamVisibility === 'both' || p.team === teamVisibility),
  );

  const pitchPlayersById = new Map<string, PitchLocalPoint>();
  for (const p of pitchPlayers) {
    pitchPlayersById.set(
      p.id,
      screenNormToPitchLocal({ x: p.x, y: p.y }, aspectRatio),
    );
  }

  const ringTargetPlayerIds = new Set<string>();
  const mergedCallouts = mergeAcrossConsecutiveSlides(
    spans,
    (slide) => slide.callouts ?? [],
  );
  for (const entry of mergedCallouts) {
    const c = entry.item;
    if (!c.targetRing || !c.targetPlayerId) continue;
    const timingOverride = overlayOverrides?.calloutTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    if (computeFadeAlpha(timeSec, startSec, endSec, FADE_CALLOUT_SEC) > 0) {
      ringTargetPlayerIds.add(c.targetPlayerId);
    }
  }

  const highlightedIds = new Set<string>();
  for (const p of pitchPlayers) {
    if (p.focus?.enabled === true || ringTargetPlayerIds.has(p.id)) {
      highlightedIds.add(p.id);
    }
  }

  const { blockBoxes, areaZones, lineGroups, manMarks, manMarkPlayerIds } =
    resolveZonesAndMarks({
      spans,
      timeSec,
      aspectRatio,
      pitchPlayersById,
      overlayOverrides,
    });

  const { arrows, loftedArrows } = resolveArrows25D({
    spans,
    slides: phase.slides,
    aspectRatio,
    timeSec,
    isPaused: timelineFrame.isPaused,
    isPreMove: timelineFrame.isPreMove === true,
    nextSlideIndex: timelineFrame.nextSlideIndex,
    easedProgress: timelineFrame.easedProgress,
    pitchPlayersById,
    camera,
    layout,
    overlayOverrides,
  });

  const foundSpanIdx = spans.findIndex(
    (s) => timeSec >= s.startSec && timeSec <= s.endSec,
  );
  const activeSpanIndex =
    foundSpanIdx >= 0 ? foundSpanIdx : Math.max(0, spans.length - 1);
  const activeSpan = spans[activeSpanIndex];
  const activeSlideId = activeSpan?.slide.id ?? timelineFrame.slide.id;
  const slideOverride = activeSlideId
    ? overlayOverrides?.slideOverrides?.[activeSlideId]
    : undefined;
  const showFocusBadge = slideOverride?.showFocusBadge ?? true;
  const labeledPlayerIdSet = Array.isArray(slideOverride?.labeledPlayerIds)
    ? new Set(slideOverride.labeledPlayerIds)
    : null;
  const focusBadgeMode: FocusBadgeMode =
    slideOverride?.focusBadgeMode ?? overlayOverrides?.focusBadgeMode ?? 'name';
  const focusBadgeBehavior: FocusBadgeBehavior =
    slideOverride?.focusBadgeBehavior ??
    overlayOverrides?.focusBadgeBehavior ??
    'always';
  const focusBadgeEndWithArrows =
    slideOverride?.focusBadgeEndWithArrows ??
    overlayOverrides?.focusBadgeEndWithArrows ??
    false;
  const isMoveBeat =
    (activeSpan?.slideIndex ?? 0) > 0 && (activeSpan?.transitionSec ?? 0) > 0;
  const elapsedMoveSec = Math.max(
    0,
    timeSec - ((activeSpan?.startSec ?? 0) + (activeSpan?.preMoveSec ?? 0)),
  );
  const elapsedPauseSec = Math.max(
    0,
    timeSec -
      ((activeSpan?.startSec ?? 0) +
        (activeSpan?.preMoveSec ?? 0) +
        (activeSpan?.transitionSec ?? 0)),
  );
  const focusBadgeOpacity =
    (timelineFrame.isPreMove === true
      ? 1
      : computeFocusBadgeOpacity({
          behavior: focusBadgeBehavior,
          isMoveBeat,
          isPaused: timelineFrame.isPaused,
          elapsedMoveSec,
          elapsedPauseSec,
        })) *
    (focusBadgeEndWithArrows
      ? computeArrowsEndFadeOpacity({ activeSpan, timeSec, overlayOverrides })
      : 1);
  const playerBadgeOpacityById = computePlayerBadgeBoundaryOpacityMap({
    spans,
    activeSpanIndex,
    timeSec,
    overlayOverrides,
  });

  const { players, ball, motionTrails } = resolvePlayersAndBall25D({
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
  });

  const hasFocusBadges = players.some(
    (p) => p.focusBadgeLabel !== undefined && p.focusBadgeLabel !== '',
  );

  const { callouts, preferredBadgeSlots } = resolveCalloutsAndBadgeSlots25D({
    phase,
    spans,
    activeSpan,
    timeSec,
    totalSec,
    width,
    height,
    cameraPreset,
    autoSlideLabelCard,
    aspectRatio,
    camera,
    layout,
    pitchPlayersById,
    overlayOverrides,
    loftedArrows,
    highlightedIds,
    showFocusBadge,
    labeledPlayerIdSet,
    focusBadgeMode,
    hasFocusBadges,
  });

  return {
    timeSec,
    layout,
    camera,
    cssPitchTransform,
    ringRotationDeg,
    heatPulseScale,
    blockBoxes,
    lineGroups,
    areaZones,
    manMarks,
    arrows,
    loftedArrows,
    motionTrails,
    players,
    ball,
    callouts,
    beatProgress: resolveBeatProgress25D(spans, timeSec),
    focusBadgeOpacity,
    preferredBadgeSlots: new Map(Object.entries(preferredBadgeSlots)),
  };
}
