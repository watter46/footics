/**
 * Callouts and deterministic preferred badge slot resolver for 2.5D tactical timelines.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import type {
  DomainTacticalPhase,
  FocusBadgeMode,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import type { FocusBadgeSlot25D } from '../focus-badge-layout';
import {
  type Camera25DState,
  type PitchLayout25D,
  type PitchLocalPoint,
  projectPitchToScreen,
  screenNormToPitchLocal,
} from '../projection';
import { resolvePreferredBadgeSlots } from './resolve-rep-badge-slots';
import {
  computeFadeAlpha,
  easeOutCubic,
  mergeAcrossConsecutiveSlides,
} from './timeline-spans';
import type {
  ResolvedCallout25D,
  ResolvedLoftedArrow25D,
  SlideSpan,
} from './timeline-types';

const FADE_CALLOUT_SEC = 0.25;
const CALLOUT_SLIDE_UP_DURATION_SEC = 0.3;
const CALLOUT_SLIDE_UP_PX = 12;

export interface ResolveCalloutsParams {
  readonly phase: DomainTacticalPhase;
  readonly spans: readonly SlideSpan[];
  readonly activeSpan: SlideSpan | undefined;
  readonly timeSec: number;
  readonly totalSec: number;
  readonly width: number;
  readonly height: number;
  readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
  readonly autoSlideLabelCard: boolean;
  readonly aspectRatio: DomainTacticalPhase['aspectRatio'];
  readonly camera: Camera25DState;
  readonly layout: PitchLayout25D;
  readonly pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  readonly loftedArrows: readonly ResolvedLoftedArrow25D[];
  readonly highlightedIds: ReadonlySet<string>;
  readonly showFocusBadge: boolean;
  readonly labeledPlayerIdSet: ReadonlySet<string> | null;
  readonly focusBadgeMode: FocusBadgeMode;
  readonly hasFocusBadges: boolean;
}

export function resolveCalloutsAndBadgeSlots25D(
  params: ResolveCalloutsParams,
): {
  readonly callouts: readonly ResolvedCallout25D[];
  readonly preferredBadgeSlots: Readonly<Record<string, FocusBadgeSlot25D>>;
} {
  const {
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
  } = params;
  const mergedCallouts = mergeAcrossConsecutiveSlides(spans, (slide) => {
    if (slide.callouts && slide.callouts.length > 0) return slide.callouts;
    if (autoSlideLabelCard && slide.label?.trim()) {
      return [
        {
          id: `auto-label-${slide.id}`,
          lines: [slide.label.trim()],
          phase: 'structure' as const,
          screenX: 0.5,
          screenY: 0.22,
          targetRing: false,
        },
      ];
    }
    return [];
  });
  const callouts: ResolvedCallout25D[] = [];
  for (const entry of mergedCallouts) {
    const timing = overlayOverrides?.calloutTimings?.[entry.id];
    const startSec = timing?.startSec ?? entry.startSec;
    const endSec = timing?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(
      timeSec,
      startSec,
      endSec,
      FADE_CALLOUT_SEC,
    );
    if (opacity <= 0) continue;
    const c = entry.item;
    const slideUpOffsetPx =
      (1 - easeOutCubic((timeSec - startSec) / CALLOUT_SLIDE_UP_DURATION_SEC)) *
      CALLOUT_SLIDE_UP_PX *
      layout.uiScale;
    const targetPt = c.targetPlayerId
      ? pitchPlayersById.get(c.targetPlayerId)
      : c.targetPitch
        ? screenNormToPitchLocal(c.targetPitch, aspectRatio)
        : undefined;
    const targetProj = targetPt
      ? projectPitchToScreen(targetPt, camera, layout)
      : undefined;
    callouts.push({
      id: c.id,
      lines: c.lines,
      phase: c.phase,
      screenX: c.screenX * width,
      screenY: c.screenY * height,
      slideUpOffsetPx,
      targetScreenX: targetProj?.sx,
      targetScreenY: targetProj?.sy,
      targetPlayerId: c.targetPlayerId,
      targetRing: c.targetRing,
      opacity,
    });
  }
  const preferredBadgeSlots =
    hasFocusBadges && activeSpan
      ? resolvePreferredBadgeSlots({
          phase,
          spans,
          activeSpan,
          totalSec,
          width,
          height,
          cameraPreset,
          aspectRatio,
          layout,
          overlayOverrides,
          callouts,
          loftedArrows,
          highlightedIds,
          showFocusBadge,
          labeledPlayerIdSet,
          focusBadgeMode,
        })
      : {};
  return { callouts, preferredBadgeSlots };
}
