/**
 * Deterministic representative badge slot resolver for 2.5D tactical timelines.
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
  type PitchLayout25D,
  type PitchLocalPoint,
  projectPitchToScreen,
  sampleCamera25D,
  scaleZoneDimsToPitchLocal,
  screenNormToPitchLocal,
} from '../projection';
import { resolveFocusBadgeLabel } from './resolve-players-and-ball';
import type {
  ResolvedCallout25D,
  ResolvedLoftedArrow25D,
  SlideSpan,
} from './timeline-types';

export interface ResolvePreferredBadgeSlotsParams {
  readonly phase: DomainTacticalPhase;
  readonly spans: readonly SlideSpan[];
  readonly activeSpan: SlideSpan;
  readonly totalSec: number;
  readonly width: number;
  readonly height: number;
  readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
  readonly aspectRatio: DomainTacticalPhase['aspectRatio'];
  readonly layout: PitchLayout25D;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  readonly callouts: readonly ResolvedCallout25D[];
  readonly loftedArrows: readonly ResolvedLoftedArrow25D[];
  readonly highlightedIds: ReadonlySet<string>;
  readonly showFocusBadge: boolean;
  readonly labeledPlayerIdSet: ReadonlySet<string> | null;
  readonly focusBadgeMode: FocusBadgeMode;
}

export function computeSpanRepSlots(
  params: ResolvePreferredBadgeSlotsParams,
  span: SlideSpan,
  priorSlots?: ReadonlyMap<string, FocusBadgeSlot25D>,
  includeCallouts = true,
) {
  const {
    phase,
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
  } = params;
  const pauseSec = Math.max(
    0,
    span.endSec - span.startSec - span.preMoveSec - span.transitionSec,
  );
  const repTimeSec =
    pauseSec > 0
      ? span.startSec + span.preMoveSec + span.transitionSec + pauseSec * 0.5
      : span.startSec + (span.endSec - span.startSec) * 0.5;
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
  const repPlayers = span.slide.players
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
  const repBall = span.slide.ball.visible
    ? (() => {
        const p = projRep(screenNormToPitchLocal(span.slide.ball, aspectRatio));
        return {
          screenX: p.sx,
          screenY: p.sy,
          depthScale: p.depthScale,
          sizeScale: span.slide.ball.sizeScale ?? 1,
          loftHeightPx: 0,
        };
      })()
    : null;
  const repPlayerById = new Map(repPlayers.map((p) => [p.id, p]));
  const repZoneCenters = span.slide.zones
    .filter(
      (z): z is EllipseZone =>
        z.shapeType === 'ellipse' &&
        ['danger', 'pressing', 'space', 'highlight'].includes(z.zoneType),
    )
    .map((z) => {
      const tp = z.targetPlayerId
        ? span.slide.players.find(
            (p) => p.id === z.targetPlayerId && p.area === 'pitch',
          )
        : undefined;
      const zp = screenNormToPitchLocal(tp ?? z, aspectRatio);
      const zProj = projRep(zp);
      const d = scaleZoneDimsToPitchLocal(
        { width: z.width, height: z.height },
        aspectRatio,
      );
      return {
        cx: zProj.sx,
        cy: zProj.sy,
        rx: Math.abs(
          projRep({ x: zp.x + d.width * 0.5, y: zp.y }).sx - zProj.sx,
        ),
        ry: Math.abs(
          projRep({ x: zp.x, y: zp.y + d.height * 0.5 }).sy - zProj.sy,
        ),
      };
    });
  const repCallouts = includeCallouts
    ? callouts
        .filter((c) => c.lines.length > 0)
        .map((c) => ({
          lines: c.lines,
          screenX: c.screenX,
          screenY: c.screenY,
          slideUpOffsetPx: 0,
        }))
    : [];
  const repCalloutLeaders = includeCallouts
    ? callouts.flatMap((c) => {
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
        const ep = resolveCalloutLeaderEndpoint({
          startX: c.screenX,
          startY,
          targetScreenX: c.targetScreenX,
          targetScreenY: c.targetScreenY,
          targetPlayer: c.targetPlayerId
            ? repPlayerById.get(c.targetPlayerId)
            : undefined,
          uiScale: layout.uiScale,
        });
        return [{ x1: c.screenX, y1: startY, x2: ep.x, y2: ep.y }];
      })
    : [];
  return resolveFocusBadgeLayouts(repPlayers, layout.uiScale, {
    canvasWidth: width,
    canvasHeight: height,
    ball: repBall,
    loftedArrows: includeCallouts
      ? loftedArrows.map(({ startX, startY, headX, headY }) => ({
          startX,
          startY,
          headX,
          headY,
        }))
      : [],
    areaZoneCenters: repZoneCenters,
    callouts: repCallouts,
    calloutLeaders: repCalloutLeaders,
    ...(priorSlots && priorSlots.size > 0
      ? { preferredSlots: priorSlots }
      : {}),
  });
}

export function resolvePreferredBadgeSlots(
  params: ResolvePreferredBadgeSlotsParams,
): Readonly<Record<string, FocusBadgeSlot25D>> {
  const { spans, activeSpan } = params;
  const preferredBadgeSlots: Record<string, FocusBadgeSlot25D> = {};
  const prevSpan =
    activeSpan.slideIndex > 0 ? spans[activeSpan.slideIndex - 1] : undefined;
  const prevPreferred = new Map<string, FocusBadgeSlot25D>(
    prevSpan
      ? Array.from(computeSpanRepSlots(params, prevSpan, undefined, false)).map(
          ([id, b]) => [id, b.slot] as const,
        )
      : [],
  );
  for (const [id, b] of computeSpanRepSlots(
    params,
    activeSpan,
    prevPreferred,
    true,
  )) {
    preferredBadgeSlots[id] = b.slot;
  }
  return preferredBadgeSlots;
}
