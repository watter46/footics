/**
 * Callouts and deterministic preferred badge slot resolver for 2.5D tactical timelines.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import type { EllipseZone } from '@/lib/types/tactical/domain-entities';
import type {
  DomainTacticalPhase,
  FocusBadgeMode,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import { computeCalloutCardHalfHeight } from '../callout-metrics';
import {
  type FocusBadgeSlot25D,
  resolveCalloutLeaderEndpoint,
  resolveFocusBadgeLayouts,
} from '../focus-badge-layout';
import {
  type Camera25DState,
  type PitchLayout25D,
  type PitchLocalPoint,
  projectPitchToScreen,
  sampleCamera25D,
  scaleZoneDimsToPitchLocal,
  screenNormToPitchLocal,
} from '../projection';
import { resolveFocusBadgeLabel } from './resolve-players-and-ball';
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
    if (autoSlideLabelCard && slide.label && slide.label.trim().length > 0) {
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
  const preferredBadgeSlots: Record<string, FocusBadgeSlot25D> = {};
  if (hasFocusBadges && activeSpan) {
    const pauseSec = Math.max(
      0,
      activeSpan.endSec -
        activeSpan.startSec -
        activeSpan.preMoveSec -
        activeSpan.transitionSec,
    );
    const repTimeSec =
      pauseSec > 0
        ? activeSpan.startSec +
          activeSpan.preMoveSec +
          activeSpan.transitionSec +
          pauseSec * 0.5
        : activeSpan.startSec + (activeSpan.endSec - activeSpan.startSec) * 0.5;
    const repCamera = sampleCamera25D({
      timeSec: repTimeSec,
      totalSec,
      cameraPreset,
      layout,
      phase,
      cameraOverrides: overlayOverrides?.camera,
    });
    const projRep = (pt: PitchLocalPoint) =>
      projectPitchToScreen(pt, repCamera, layout);
    const repPlayers = activeSpan.slide.players
      .filter((p) => p.area === 'pitch')
      .map((p) => {
        const proj = projRep(screenNormToPitchLocal(p, aspectRatio));
        const isFocused = highlightedIds.has(p.id);
        const show =
          isFocused &&
          showFocusBadge &&
          (labeledPlayerIdSet === null || labeledPlayerIdSet.has(p.id));
        return {
          id: p.id,
          screenX: proj.sx,
          screenY: proj.sy,
          depthScale: proj.depthScale,
          focusLabel: show
            ? resolveFocusBadgeLabel(p, focusBadgeMode)
            : undefined,
          isFocused,
        };
      });
    const repBall = activeSpan.slide.ball.visible
      ? (() => {
          const bProj = projRep(
            screenNormToPitchLocal(activeSpan.slide.ball, aspectRatio),
          );
          return {
            screenX: bProj.sx,
            screenY: bProj.sy,
            depthScale: bProj.depthScale,
            sizeScale: activeSpan.slide.ball.sizeScale ?? 1,
            loftHeightPx: 0,
          };
        })()
      : null;
    const repPlayerById = new Map(repPlayers.map((p) => [p.id, p]));
    const repZoneCenters = activeSpan.slide.zones
      .filter(
        (z): z is EllipseZone =>
          z.shapeType === 'ellipse' &&
          (z.zoneType === 'danger' ||
            z.zoneType === 'pressing' ||
            z.zoneType === 'space' ||
            z.zoneType === 'highlight'),
      )
      .map((z) => {
        const tp = z.targetPlayerId
          ? activeSpan.slide.players.find(
              (p) => p.id === z.targetPlayerId && p.area === 'pitch',
            )
          : undefined;
        const zp = screenNormToPitchLocal(tp ?? z, aspectRatio);
        const zProj = projRep(zp);
        const dims = scaleZoneDimsToPitchLocal(
          { width: z.width, height: z.height },
          aspectRatio,
        );
        return {
          cx: zProj.sx,
          cy: zProj.sy,
          rx: Math.abs(
            projRep({ x: zp.x + dims.width * 0.5, y: zp.y }).sx - zProj.sx,
          ),
          ry: Math.abs(
            projRep({ x: zp.x, y: zp.y + dims.height * 0.5 }).sy - zProj.sy,
          ),
        };
      });
    const repCallouts = callouts
      .filter((c) => c.lines.length > 0)
      .map((c) => ({
        lines: c.lines,
        screenX: c.screenX,
        screenY: c.screenY,
        slideUpOffsetPx: 0,
      }));
    const repCalloutLeaders = callouts.flatMap((c) => {
      if (
        c.lines.length === 0 ||
        c.targetScreenX === undefined ||
        c.targetScreenY === undefined
      )
        return [];
      const halfH = computeCalloutCardHalfHeight(
        c.lines.length,
        layout.uiScale,
      );
      const startY =
        c.targetScreenY >= c.screenY ? c.screenY + halfH : c.screenY - halfH;
      const endpoint = resolveCalloutLeaderEndpoint({
        startX: c.screenX,
        startY,
        targetScreenX: c.targetScreenX,
        targetScreenY: c.targetScreenY,
        targetPlayer: c.targetPlayerId
          ? repPlayerById.get(c.targetPlayerId)
          : undefined,
        uiScale: layout.uiScale,
      });
      return [{ x1: c.screenX, y1: startY, x2: endpoint.x, y2: endpoint.y }];
    });
    const repLayouts = resolveFocusBadgeLayouts(repPlayers, layout.uiScale, {
      canvasWidth: width,
      canvasHeight: height,
      ball: repBall,
      loftedArrows: loftedArrows.map((a) => ({
        startX: a.startX,
        startY: a.startY,
        headX: a.headX,
        headY: a.headY,
      })),
      areaZoneCenters: repZoneCenters,
      callouts: repCallouts,
      calloutLeaders: repCalloutLeaders,
    });
    for (const [playerId, box] of repLayouts)
      preferredBadgeSlots[playerId] = box.slot;
  }
  return { callouts, preferredBadgeSlots };
}
