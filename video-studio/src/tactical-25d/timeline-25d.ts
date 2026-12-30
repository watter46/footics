/**
 * Slide timeline -> 2.5D evaluated frame state compiler (FPS-independent).
 * Pure TypeScript module with zero React/DOM dependencies.
 */

import { resolveEffectiveSlideSegments } from '@/lib/tactical/engine/slide-timing';
import { evaluateTimelineFrame } from '@/lib/tactical/engine/timeline-evaluator';
import { calculateBezierPoint } from '@/lib/tactical/engine/trajectory';
import {
  clampToScreenNorm,
  toMilliseconds,
} from '@/lib/types/tactical/branded';
import type {
  DomainArrowAnnotation,
  DomainBallState,
  DomainCalloutPhase,
  EllipseZone,
  PitchPlayer,
  RectZone,
} from '@/lib/types/tactical/domain-entities';
import type {
  DomainSlide,
  DomainTacticalPhase,
  FocusBadgeBehavior,
  FocusBadgeMode,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import { computeCalloutCardHalfHeight } from './callout-metrics';
import {
  type FocusBadgeSlot25D,
  resolveCalloutLeaderEndpoint,
  resolveFocusBadgeLayouts,
} from './focus-badge-layout';
import {
  type ArrowStyleKind25D,
  buildArrowPath25D,
  buildCatmullRomPath,
  extractConnectedPlayerGroups,
  type ManMarkGeometry25D,
  resolveManMarkGeometry,
} from './geometry';
import { BLUE_CHARCOAL_V2_PALETTE } from './palette';
import {
  buildCssPitchTransform,
  type Camera25DState,
  type PitchLayout25D,
  type PitchLocalPoint,
  projectPitchToScreen,
  resolvePitchLayout25D,
  sampleCamera25D,
  scaleZoneDimsToPitchLocal,
  screenNormToPitchLocal,
} from './projection';

export interface Evaluate25DFrameParams {
  readonly phase: DomainTacticalPhase;
  readonly timeSec: number;
  readonly totalSec: number;
  readonly width: number;
  readonly height: number;
  readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
  readonly autoSlideLabelCard: boolean;
  readonly teamVisibility: 'both' | 'home' | 'away';
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
}

export interface ResolvedBlockBox25D {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly label?: string;
  readonly opacity: number;
}

export interface ResolvedLineGroup25D {
  readonly id: string;
  readonly playerIds: readonly string[];
  readonly pathD: string;
  readonly opacity: number;
}

export interface ResolvedAreaZone25D {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly rotation: number;
  readonly variant: 'danger' | 'exploited';
  readonly opacity: number;
}

export interface ResolvedManMark25D {
  readonly id: string;
  readonly geometry: ManMarkGeometry25D;
  readonly opacity: number;
}

export const FLOW_DASH_LEN_PITCH = 1.6;
export const FLOW_DASH_GAP_PITCH = 1.1;
export const DEFAULT_FLOW_DASH_SPEED_PX = 48;

export function computeFlowDashOffset(
  elapsedSec: number,
  speedPxPerSec: number,
  pitchW: number,
  uiScale: number,
): number {
  const cycle = FLOW_DASH_LEN_PITCH + FLOW_DASH_GAP_PITCH;
  const speedPitchUnitsPerSec =
    (speedPxPerSec * uiScale) / Math.max(1, pitchW / 100);
  const shift = (Math.max(0, elapsedSec) * speedPitchUnitsPerSec) % cycle;
  return shift === 0 ? 0 : -shift;
}

export interface ResolvedMotionTrail25D {
  readonly id: string;
  readonly playerId: string;
  readonly team: 'home' | 'away' | 'neutral';
  readonly d: string;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly color: string;
  readonly opacity: number;
}

export interface ResolvedArrow25D {
  readonly id: string;
  readonly arrowType: DomainArrowAnnotation['arrowType'];
  readonly styleKind: ArrowStyleKind25D;
  readonly d: string;
  readonly headX: number;
  readonly headY: number;
  readonly headAngleDeg: number;
  readonly dashArray: string | undefined;
  readonly dashOffset?: number;
  readonly flowDash?: boolean;
  readonly useGlow: boolean;
  readonly color?: string;
  readonly isLofted: boolean;
  readonly progress: number;
  readonly opacity: number;
}

export interface ResolvedLoftedArrow25D {
  readonly id: string;
  readonly d: string;
  readonly startX: number;
  readonly startY: number;
  readonly headX: number;
  readonly headY: number;
  readonly headAngleDeg: number;
  readonly color?: string;
  readonly progress: number;
  readonly opacity: number;
}

export interface ResolvedPlayerPin25D {
  readonly id: string;
  readonly team: 'home' | 'away' | 'neutral';
  readonly shirtNo?: string;
  readonly name?: string;
  readonly position?: string;
  readonly pitchX: number;
  readonly pitchY: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly depthScale: number;
  readonly highlightRing: boolean;
  readonly focusBadgeLabel?: string;
  readonly opacity: number;
}

export interface ResolvedBall25D {
  readonly pitchX: number;
  readonly pitchY: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly depthScale: number;
  readonly sizeScale: number;
  readonly loftHeightPx: number;
  readonly loftNormalized: number;
  readonly spinAngleDeg: number;
  readonly landingScreenX?: number;
  readonly landingScreenY?: number;
}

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
  if (mode === 'shirtNo') {
    return shirtNo ?? lastName;
  }
  if (mode === 'number_and_name') {
    if (shirtNo && lastName) return `#${shirtNo} ${lastName}`;
    return lastName ?? shirtNo;
  }
  return lastName ?? shirtNo;
}

export interface ResolvedBeatProgress25D {
  readonly totalBeats: number;
  readonly activeBeatIndex: number;
  readonly activeBeatProgress: number;
}

export interface ResolvedCallout25D {
  readonly id: string;
  readonly lines: readonly string[];
  readonly phase: DomainCalloutPhase;
  readonly screenX: number;
  readonly screenY: number;
  readonly slideUpOffsetPx: number;
  readonly targetScreenX?: number;
  readonly targetScreenY?: number;
  readonly targetPlayerId?: string;
  readonly targetRing: boolean;
  readonly opacity: number;
}

export function computeLoftHeightPx(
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

function evaluateBallPitchPointAt(
  srcBall: DomainBallState,
  dstBall: DomainBallState,
  t: number,
  aspectRatio: DomainTacticalPhase['aspectRatio'],
): PitchLocalPoint {
  let x: number;
  let y: number;
  if (dstBall.trajectory && dstBall.trajectory.type !== 'straight') {
    const pt = calculateBezierPoint(
      { x: srcBall.x, y: srcBall.y },
      { x: dstBall.x, y: dstBall.y },
      t,
      dstBall.trajectory,
    );
    x = clampToScreenNorm(pt.x);
    y = clampToScreenNorm(pt.y);
  } else {
    x = clampToScreenNorm(srcBall.x + (dstBall.x - srcBall.x) * t);
    y = clampToScreenNorm(srcBall.y + (dstBall.y - srcBall.y) * t);
  }
  return screenNormToPitchLocal({ x, y }, aspectRatio);
}

export function computeFocusBadgeOpacity(params: {
  readonly behavior: FocusBadgeBehavior;
  readonly isMoveBeat: boolean;
  readonly isPaused: boolean;
  readonly elapsedMoveSec: number;
  readonly elapsedPauseSec: number;
}): number {
  const { behavior, isMoveBeat, isPaused, elapsedMoveSec, elapsedPauseSec } =
    params;
  if (behavior === 'always' || !isMoveBeat) {
    return 1;
  }
  if (behavior === 'dim_during_move') {
    if (!isPaused) {
      return Math.max(0.3, 1 - 0.7 * Math.min(1, elapsedMoveSec / 0.15));
    }
    return Math.min(1, 0.3 + 0.7 * Math.min(1, elapsedPauseSec / 0.2));
  }
  // hide_during_move
  if (!isPaused) {
    return Math.max(0, 1 - Math.min(1, elapsedMoveSec / 0.15));
  }
  return Math.min(1, elapsedPauseSec / 0.2);
}

export interface Evaluated25DFrame {
  readonly timeSec: number;
  readonly layout: PitchLayout25D;
  readonly camera: Camera25DState;
  readonly cssPitchTransform: string;
  readonly ringRotationDeg: number;
  readonly heatPulseScale: number;
  readonly blockBoxes: readonly ResolvedBlockBox25D[];
  readonly lineGroups: readonly ResolvedLineGroup25D[];
  readonly areaZones: readonly ResolvedAreaZone25D[];
  readonly manMarks: readonly ResolvedManMark25D[];
  readonly arrows: readonly ResolvedArrow25D[];
  readonly loftedArrows: readonly ResolvedLoftedArrow25D[];
  readonly motionTrails: readonly ResolvedMotionTrail25D[];
  readonly players: readonly ResolvedPlayerPin25D[];
  readonly ball: ResolvedBall25D | null;
  readonly callouts: readonly ResolvedCallout25D[];
  readonly beatProgress: ResolvedBeatProgress25D;
  readonly focusBadgeOpacity: number;
  readonly preferredBadgeSlots: ReadonlyMap<string, FocusBadgeSlot25D>;
}

function resolveBeatProgress25D(
  spans: readonly SlideSpan[],
  timeSec: number,
): ResolvedBeatProgress25D {
  if (spans.length === 0) {
    return {
      totalBeats: 0,
      activeBeatIndex: 0,
      activeBeatProgress: 0,
    };
  }
  const first = spans[0];
  if (timeSec < first.startSec) {
    return {
      totalBeats: spans.length,
      activeBeatIndex: 0,
      activeBeatProgress: 0,
    };
  }
  const lastIndex = spans.length - 1;
  const last = spans[lastIndex];
  if (timeSec >= last.endSec) {
    return {
      totalBeats: spans.length,
      activeBeatIndex: lastIndex,
      activeBeatProgress: 1,
    };
  }
  const activeIdx = spans.findIndex(
    (s) => timeSec >= s.startSec && timeSec < s.endSec,
  );
  const idx = activeIdx >= 0 ? activeIdx : lastIndex;
  const span = spans[idx];
  const duration = Math.max(0.001, span.endSec - span.startSec);
  const progress = Math.max(
    0,
    Math.min(1, (timeSec - span.startSec) / duration),
  );
  return {
    totalBeats: spans.length,
    activeBeatIndex: idx,
    activeBeatProgress: progress,
  };
}

interface SlideSpan {
  readonly slideIndex: number;
  readonly slide: DomainSlide;
  readonly startSec: number;
  readonly endSec: number;
  readonly preMoveSec: number;
  readonly transitionSec: number;
}

const FADE_BLOCK_SEC = 0.45;
const FADE_LINE_GROUP_SEC = 0.2;
const FADE_AREA_SEC = 0.35;
const FADE_MAN_MARK_SEC = 0.25;
const FADE_ARROW_SEC = 0.25;
const FADE_CALLOUT_SEC = 0.25;
const CALLOUT_SLIDE_UP_DURATION_SEC = 0.3;
const CALLOUT_SLIDE_UP_PX = 12;
const ARROW_START_MARGIN = 2.8;
const ARROW_SHORTEN_DIST = 3.2;
const ARROW_NEAR_PLAYER_DIST = 5.0;

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function parseSvgPolyline(d: string): PitchLocalPoint[] {
  const pts: PitchLocalPoint[] = [];
  const regex = /[ML]\s*([-\d.eE+]+)\s+([-\d.eE+]+)/g;
  for (let match = regex.exec(d); match !== null; match = regex.exec(d)) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pts.push({ x, y });
    }
  }
  return pts;
}

function computeCumulativeU(points: readonly PitchLocalPoint[]): number[] {
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y,
    );
    cumLen.push(total);
  }
  if (total <= 1e-6) {
    return points.map((_, i) =>
      points.length <= 1 ? 0 : i / (points.length - 1),
    );
  }
  return cumLen.map((l) => l / total);
}

function resamplePolyline24(
  points: readonly PitchLocalPoint[],
): PitchLocalPoint[] {
  if (points.length < 2) return [...points];
  const segments = 24;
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

function computeFadeAlpha(
  timeSec: number,
  startSec: number,
  endSec: number,
  fadeInSec: number,
  fadeOutSec: number = fadeInSec,
): number {
  if (timeSec < startSec || timeSec > endSec) return 0;
  const half = (endSec - startSec) / 2;
  const safeFadeIn = Math.max(0.001, Math.min(fadeInSec, half));
  const safeFadeOut = Math.max(0.001, Math.min(fadeOutSec, half));
  const fadeIn = Math.min(1, (timeSec - startSec) / safeFadeIn);
  const fadeOut = Math.min(1, (endSec - timeSec) / safeFadeOut);
  return Math.max(0, Math.min(fadeIn, fadeOut));
}

function isManMarkArrow(arrow: DomainArrowAnnotation): boolean {
  return (
    arrow.arrowType === 'defend' ||
    (arrow.startMarker === 'dot' && arrow.endMarker === 'dot')
  );
}

function buildSlideSpans(
  slides: readonly DomainSlide[],
  totalSec: number,
): SlideSpan[] {
  if (slides.length === 0) return [];

  const segs = resolveEffectiveSlideSegments(slides);
  const spans: SlideSpan[] = segs.map((seg) => ({
    slideIndex: seg.slideIndex,
    slide: slides[seg.slideIndex],
    startSec: seg.startTimeMs / 1000,
    endSec: Math.min(
      totalSec,
      (seg.startTimeMs + seg.effectiveDurationMs) / 1000,
    ),
    preMoveSec: seg.playerPreMoveMs / 1000,
    transitionSec: seg.playerMoveMs / 1000,
  }));

  if (spans.length > 0 && spans[spans.length - 1].endSec < totalSec) {
    const last = spans[spans.length - 1];
    spans[spans.length - 1] = {
      ...last,
      endSec: totalSec,
    };
  }

  return spans;
}

interface MergedItem<T> {
  readonly id: string;
  readonly item: T;
  readonly startSec: number;
  readonly endSec: number;
  readonly preMoveSec: number;
  readonly transitionSec: number;
  readonly ballLofted?: boolean;
  readonly firstSlideIndex: number;
  lastSlideIndex: number;
}

function mergeAcrossConsecutiveSlides<T extends { readonly id: string }>(
  spans: readonly SlideSpan[],
  extract: (slide: DomainSlide) => readonly T[],
): MergedItem<T>[] {
  const result: MergedItem<T>[] = [];
  const activeById = new Map<string, MergedItem<T>>();

  for (const span of spans) {
    const items = extract(span.slide);
    const seenThisSlide = new Set<string>();

    for (const item of items) {
      seenThisSlide.add(item.id);
      const existing = activeById.get(item.id);
      if (existing && existing.lastSlideIndex === span.slideIndex - 1) {
        activeById.set(item.id, {
          ...existing,
          endSec: span.endSec,
          lastSlideIndex: span.slideIndex,
        });
        const idx = result.findIndex(
          (r) => r.id === item.id && r.lastSlideIndex === span.slideIndex - 1,
        );
        if (idx >= 0) {
          result[idx] = {
            ...existing,
            endSec: span.endSec,
            lastSlideIndex: span.slideIndex,
          };
        }
      } else {
        const entry: MergedItem<T> = {
          id: item.id,
          item,
          startSec: span.startSec,
          endSec: span.endSec,
          preMoveSec: span.preMoveSec,
          transitionSec: span.transitionSec,
          ballLofted:
            span.slide.ball.trajectory?.lofted === true ? true : undefined,
          firstSlideIndex: span.slideIndex,
          lastSlideIndex: span.slideIndex,
        };
        activeById.set(item.id, entry);
        result.push(entry);
      }
    }

    for (const key of activeById.keys()) {
      if (!seenThisSlide.has(key)) {
        activeById.delete(key);
      }
    }
  }

  return result;
}

function shouldShortenArrowStart(
  arrow: DomainArrowAnnotation,
  startPitch: PitchLocalPoint,
  pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>,
): boolean {
  if (arrow.sourcePlayerId && pitchPlayersById.has(arrow.sourcePlayerId)) {
    return true;
  }
  for (const pos of pitchPlayersById.values()) {
    if (
      Math.hypot(startPitch.x - pos.x, startPitch.y - pos.y) <=
      ARROW_NEAR_PLAYER_DIST
    ) {
      return true;
    }
  }
  return false;
}

function shouldShortenArrowEnd(
  arrow: DomainArrowAnnotation,
  endPitch: PitchLocalPoint,
  pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>,
): boolean {
  if (arrow.targetPlayerId && pitchPlayersById.has(arrow.targetPlayerId)) {
    return true;
  }
  for (const pos of pitchPlayersById.values()) {
    if (
      Math.hypot(endPitch.x - pos.x, endPitch.y - pos.y) <=
      ARROW_NEAR_PLAYER_DIST
    ) {
      return true;
    }
  }
  return false;
}

function resolveArrowPoints(
  arrow: DomainArrowAnnotation,
  aspectRatio: DomainTacticalPhase['aspectRatio'],
  pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>,
): PitchLocalPoint[] {
  const pts = arrow.points.map((p) =>
    screenNormToPitchLocal({ x: p.x, y: p.y }, aspectRatio),
  );
  if (pts.length >= 2) {
    if (arrow.sourcePlayerId) {
      const src = pitchPlayersById.get(arrow.sourcePlayerId);
      if (src) pts[0] = src;
    }
    if (arrow.targetPlayerId) {
      const dst = pitchPlayersById.get(arrow.targetPlayerId);
      if (dst) pts[pts.length - 1] = dst;
    }
  }
  return pts;
}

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
  const rawPlayerMap = new Map<string, PitchPlayer>();
  for (const p of pitchPlayers) {
    rawPlayerMap.set(p.id, p);
    pitchPlayersById.set(
      p.id,
      screenNormToPitchLocal({ x: p.x, y: p.y }, aspectRatio),
    );
  }

  // Callouts (auto-generated from slide.label when slide.callouts is absent)
  const mergedCallouts = mergeAcrossConsecutiveSlides(spans, (slide) => {
    if (slide.callouts && slide.callouts.length > 0) {
      return slide.callouts;
    }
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

  const ringTargetPlayerIds = new Set<string>();
  const callouts: ResolvedCallout25D[] = [];
  for (const entry of mergedCallouts) {
    const timingOverride = overlayOverrides?.calloutTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(
      timeSec,
      startSec,
      endSec,
      FADE_CALLOUT_SEC,
    );
    if (opacity <= 0) continue;

    const c = entry.item;
    const slideUpT = easeOutCubic(
      (timeSec - startSec) / CALLOUT_SLIDE_UP_DURATION_SEC,
    );
    const slideUpOffsetPx =
      (1 - slideUpT) * CALLOUT_SLIDE_UP_PX * layout.uiScale;

    let targetScreenX: number | undefined;
    let targetScreenY: number | undefined;
    if (c.targetPlayerId) {
      const pPos = pitchPlayersById.get(c.targetPlayerId);
      if (pPos) {
        const proj = projectPitchToScreen(pPos, camera, layout);
        targetScreenX = proj.sx;
        targetScreenY = proj.sy;
      }
      if (c.targetRing) {
        ringTargetPlayerIds.add(c.targetPlayerId);
      }
    } else if (c.targetPitch) {
      const pPos = screenNormToPitchLocal(c.targetPitch, aspectRatio);
      const proj = projectPitchToScreen(pPos, camera, layout);
      targetScreenX = proj.sx;
      targetScreenY = proj.sy;
    }

    callouts.push({
      id: c.id,
      lines: c.lines,
      phase: c.phase,
      screenX: c.screenX * width,
      screenY: c.screenY * height,
      slideUpOffsetPx,
      targetScreenX,
      targetScreenY,
      targetPlayerId: c.targetPlayerId,
      targetRing: c.targetRing,
      opacity,
    });
  }

  // Block boxes (RectZone: buildup | generic)
  const mergedBlocks = mergeAcrossConsecutiveSlides(spans, (slide) =>
    slide.zones.filter(
      (z): z is RectZone =>
        z.shapeType === 'rect' &&
        (z.zoneType === 'buildup' || z.zoneType === 'generic'),
    ),
  );
  const blockBoxes: ResolvedBlockBox25D[] = [];
  for (const entry of mergedBlocks) {
    const timingOverride = overlayOverrides?.zoneTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(timeSec, startSec, endSec, FADE_BLOCK_SEC);
    if (opacity <= 0) continue;

    const z = entry.item;
    const pos = screenNormToPitchLocal({ x: z.x, y: z.y }, aspectRatio);
    const dims = scaleZoneDimsToPitchLocal(
      { width: z.width, height: z.height },
      aspectRatio,
    );
    blockBoxes.push({
      id: z.id,
      x: pos.x,
      y: pos.y,
      width: dims.width,
      height: dims.height,
      rotation: z.rotation ?? 0,
      label: z.label,
      opacity,
    });
  }

  // Area zones (EllipseZone: danger | pressing | space | highlight)
  const mergedAreas = mergeAcrossConsecutiveSlides(spans, (slide) =>
    slide.zones.filter(
      (z): z is EllipseZone =>
        z.shapeType === 'ellipse' &&
        (z.zoneType === 'danger' ||
          z.zoneType === 'pressing' ||
          z.zoneType === 'space' ||
          z.zoneType === 'highlight'),
    ),
  );
  const areaZones: ResolvedAreaZone25D[] = [];
  for (const entry of mergedAreas) {
    const timingOverride = overlayOverrides?.zoneTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(timeSec, startSec, endSec, FADE_AREA_SEC);
    if (opacity <= 0) continue;

    const z = entry.item;
    const targetPos = z.targetPlayerId
      ? pitchPlayersById.get(z.targetPlayerId)
      : undefined;
    const center =
      targetPos ?? screenNormToPitchLocal({ x: z.x, y: z.y }, aspectRatio);
    const dims = scaleZoneDimsToPitchLocal(
      { width: z.width, height: z.height },
      aspectRatio,
    );
    const variant =
      z.zoneType === 'danger' || z.zoneType === 'pressing'
        ? 'danger'
        : 'exploited';

    areaZones.push({
      id: z.id,
      cx: center.x,
      cy: center.y,
      rx: dims.width / 2,
      ry: dims.height / 2,
      rotation: z.rotation ?? 0,
      variant,
      opacity,
    });
  }

  // Line groups (connectLines or overrides)
  const lineGroups: ResolvedLineGroup25D[] = [];
  if (overlayOverrides?.lineGroups && overlayOverrides.lineGroups.length > 0) {
    for (const lg of overlayOverrides.lineGroups) {
      const opacity = computeFadeAlpha(
        timeSec,
        lg.startSec,
        lg.endSec,
        FADE_LINE_GROUP_SEC,
      );
      if (opacity <= 0) continue;
      const pts = lg.playerIds
        .map((id) => pitchPlayersById.get(id))
        .filter((p): p is PitchLocalPoint => p !== undefined);
      if (pts.length < 2) continue;
      lineGroups.push({
        id: lg.id,
        playerIds: lg.playerIds,
        pathD: buildCatmullRomPath(pts),
        opacity,
      });
    }
  } else {
    const mergedLineGroups = mergeAcrossConsecutiveSlides(spans, (slide) => {
      const slidePitchPlayers = slide.players.filter(
        (p): p is PitchPlayer => p.area === 'pitch',
      );
      return extractConnectedPlayerGroups(slidePitchPlayers).map((group) => ({
        id: group.join('__'),
        playerIds: group,
      }));
    });
    for (const entry of mergedLineGroups) {
      const opacity = computeFadeAlpha(
        timeSec,
        entry.startSec,
        entry.endSec,
        FADE_LINE_GROUP_SEC,
      );
      if (opacity <= 0) continue;
      const pts = entry.item.playerIds
        .map((id) => pitchPlayersById.get(id))
        .filter((p): p is PitchLocalPoint => p !== undefined);
      if (pts.length < 2) continue;
      lineGroups.push({
        id: entry.id,
        playerIds: entry.item.playerIds,
        pathD: buildCatmullRomPath(pts),
        opacity,
      });
    }
  }

  // ManMarks
  const mergedManMarks = mergeAcrossConsecutiveSlides(spans, (slide) =>
    slide.arrows.filter(isManMarkArrow),
  );
  const manMarks: ResolvedManMark25D[] = [];
  const manMarkPlayerIds = new Set<string>();
  for (const entry of mergedManMarks) {
    const timingOverride = overlayOverrides?.arrowTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(
      timeSec,
      startSec,
      endSec,
      FADE_MAN_MARK_SEC,
    );
    if (opacity <= 0) continue;

    const pts = resolveArrowPoints(entry.item, aspectRatio, pitchPlayersById);
    if (pts.length < 2) continue;
    if (entry.item.sourcePlayerId) {
      manMarkPlayerIds.add(entry.item.sourcePlayerId);
    }
    if (entry.item.targetPlayerId) {
      manMarkPlayerIds.add(entry.item.targetPlayerId);
    }
    manMarks.push({
      id: entry.id,
      geometry: resolveManMarkGeometry(pts[0], pts[pts.length - 1]),
      opacity,
    });
  }

  // Arrows (non-manMark)
  const mergedArrows = mergeAcrossConsecutiveSlides(spans, (slide) =>
    slide.arrows.filter((a) => !isManMarkArrow(a)),
  );
  const arrows: ResolvedArrow25D[] = [];
  const loftedArrows: ResolvedLoftedArrow25D[] = [];
  for (const entry of mergedArrows) {
    const a = entry.item;
    const timingOverride = overlayOverrides?.arrowTimings?.[a.id];
    const delaySec = a.effect?.delay ?? 0.15;
    const isLofted =
      a.lofted === true ||
      (a.arrowType === 'pass' &&
        a.lofted !== false &&
        entry.ballLofted === true);

    const prevSlide =
      entry.firstSlideIndex > 0
        ? phase.slides[entry.firstSlideIndex - 1]
        : undefined;
    const currSlide = phase.slides[entry.firstSlideIndex];
    const ballSyncSrc = prevSlide?.ball;
    const ballSyncDst = currSlide?.ball;
    const ballDistPitch =
      isLofted && a.arrowType === 'pass' && ballSyncSrc && ballSyncDst
        ? (() => {
            const p0 = screenNormToPitchLocal(
              { x: ballSyncSrc.x, y: ballSyncSrc.y },
              aspectRatio,
            );
            const p1 = screenNormToPitchLocal(
              { x: ballSyncDst.x, y: ballSyncDst.y },
              aspectRatio,
            );
            return Math.hypot(p1.x - p0.x, p1.y - p0.y);
          })()
        : 0;
    const isBallSyncMode =
      isLofted &&
      a.arrowType === 'pass' &&
      ballSyncSrc !== undefined &&
      ballSyncDst !== undefined &&
      ballDistPitch > 1e-3;
    const isBallSyncTransition =
      isBallSyncMode &&
      !timelineFrame.isPaused &&
      !timelineFrame.isPreMove &&
      timelineFrame.nextSlideIndex === entry.firstSlideIndex;

    const startSec = isBallSyncTransition
      ? (timingOverride?.startSec ?? entry.startSec)
      : (timingOverride?.startSec ?? entry.startSec + delaySec);
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const fadeInSec = timingOverride?.fadeInSec ?? FADE_ARROW_SEC;
    const fadeOutSec = timingOverride?.fadeOutSec ?? FADE_ARROW_SEC;
    const opacity = computeFadeAlpha(
      timeSec,
      startSec,
      endSec,
      fadeInSec,
      fadeOutSec,
    );
    if (opacity <= 0) continue;

    const drawDurationSec =
      timingOverride?.drawDurationSec ??
      Math.min(0.65, entry.transitionSec * 0.65);
    const rawProgress =
      drawDurationSec > 0 ? (timeSec - startSec) / drawDurationSec : 1;
    const progress = easeOutCubic(rawProgress);

    const pts = resolveArrowPoints(a, aspectRatio, pitchPlayersById);
    if (pts.length < 2) continue;
    const cp = a.controlPoint
      ? screenNormToPitchLocal(a.controlPoint, aspectRatio)
      : undefined;
    const shortenStartDist = shouldShortenArrowStart(
      a,
      pts[0],
      pitchPlayersById,
    )
      ? ARROW_START_MARGIN
      : 0;
    const shortenEndDist = shouldShortenArrowEnd(
      a,
      pts[pts.length - 1],
      pitchPlayersById,
    )
      ? ARROW_SHORTEN_DIST
      : 0;

    const built = buildArrowPath25D({
      points: pts,
      controlPoint: cp,
      curveType: a.curveType,
      arrowType: a.arrowType,
      progress,
      shortenEndDist,
      shortenStartDist,
    });

    const isFlowDash = timingOverride?.flowDash === true;
    const dashArray = isFlowDash
      ? `${FLOW_DASH_LEN_PITCH} ${FLOW_DASH_GAP_PITCH}`
      : built.dashArray;
    const dashOffset = isFlowDash
      ? computeFlowDashOffset(
          timeSec - startSec,
          timingOverride?.flowDashSpeedPxPerSec ?? DEFAULT_FLOW_DASH_SPEED_PX,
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
      dashArray,
      ...(dashOffset !== undefined ? { dashOffset } : {}),
      ...(isFlowDash ? { flowDash: true } : {}),
      useGlow: built.useGlow,
      color: a.color,
      isLofted,
      progress,
      opacity,
    });

    if (isLofted) {
      let screenPts: { readonly x: number; readonly y: number }[] = [];
      let clampedProgress = Math.max(0, Math.min(1, progress));

      if (isBallSyncMode && ballSyncSrc && ballSyncDst) {
        const isAfterArrival =
          timelineFrame.isPaused ||
          timeSec >= entry.startSec + entry.preMoveSec + entry.transitionSec;
        let endT: number;
        if (isBallSyncTransition) {
          clampedProgress = Math.max(
            0,
            Math.min(1, timelineFrame.easedProgress),
          );
          endT = clampedProgress;
        } else if (isAfterArrival) {
          clampedProgress = 1;
          endT =
            ballDistPitch > 4 ? Math.max(0.92, 1 - 1.5 / ballDistPitch) : 1;
        } else {
          endT = clampedProgress;
        }

        if (endT <= 1e-6) {
          const pt0 = evaluateBallPitchPointAt(
            ballSyncSrc,
            ballSyncDst,
            0,
            aspectRatio,
          );
          const proj0 = projectPitchToScreen(pt0, camera, layout);
          const { loftHeightPx } = computeLoftHeightPx(
            0,
            ballDistPitch,
            proj0.depthScale,
            layout.uiScale,
          );
          screenPts = [{ x: proj0.sx, y: proj0.sy - loftHeightPx }];
        } else {
          const steps = 24;
          for (let i = 0; i <= steps; i++) {
            const t = (endT * i) / steps;
            const pt = evaluateBallPitchPointAt(
              ballSyncSrc,
              ballSyncDst,
              t,
              aspectRatio,
            );
            const proj = projectPitchToScreen(pt, camera, layout);
            const { loftHeightPx } = computeLoftHeightPx(
              t,
              ballDistPitch,
              proj.depthScale,
              layout.uiScale,
            );
            screenPts.push({ x: proj.sx, y: proj.sy - loftHeightPx });
          }
        }
      } else {
        const fullBuilt = buildArrowPath25D({
          points: pts,
          controlPoint: cp,
          curveType: a.curveType,
          arrowType: a.arrowType,
          progress: 1,
          shortenEndDist,
          shortenStartDist,
        });
        const fullPoly = parseSvgPolyline(fullBuilt.d);
        if (fullPoly.length >= 2) {
          const sampled = resamplePolyline24(fullPoly);
          const cumU = computeCumulativeU(sampled);
          const distPitch = Math.hypot(
            pts[pts.length - 1].x - pts[0].x,
            pts[pts.length - 1].y - pts[0].y,
          );
          for (let i = 0; i < sampled.length; i++) {
            const u = cumU[i];
            if (u > clampedProgress) {
              if (i > 0) {
                const prevU = cumU[i - 1];
                const spanU = u - prevU;
                const t = spanU > 1e-6 ? (clampedProgress - prevU) / spanU : 0;
                const interpPt: PitchLocalPoint = {
                  x: sampled[i - 1].x + (sampled[i].x - sampled[i - 1].x) * t,
                  y: sampled[i - 1].y + (sampled[i].y - sampled[i - 1].y) * t,
                };
                const proj = projectPitchToScreen(interpPt, camera, layout);
                const { loftHeightPx } = computeLoftHeightPx(
                  clampedProgress,
                  distPitch,
                  proj.depthScale,
                  layout.uiScale,
                );
                screenPts.push({
                  x: proj.sx,
                  y: proj.sy - loftHeightPx,
                });
              }
              break;
            }
            const proj = projectPitchToScreen(sampled[i], camera, layout);
            const { loftHeightPx } = computeLoftHeightPx(
              u,
              distPitch,
              proj.depthScale,
              layout.uiScale,
            );
            screenPts.push({
              x: proj.sx,
              y: proj.sy - loftHeightPx,
            });
          }
        }
      }

      if (screenPts.length >= 1) {
        const head = screenPts[screenPts.length - 1];
        const prev = screenPts[Math.max(0, screenPts.length - 2)];
        const dx = head.x - prev.x;
        const dy = head.y - prev.y;
        const headAngleDeg =
          Math.hypot(dx, dy) > 1e-6 ? (Math.atan2(dy, dx) * 180) / Math.PI : 0;
        let d = `M ${head.x.toFixed(3)} ${head.y.toFixed(3)}`;
        if (screenPts.length > 1) {
          d = `M ${screenPts[0].x.toFixed(3)} ${screenPts[0].y.toFixed(3)}`;
          for (let i = 1; i < screenPts.length; i++) {
            d += ` L ${screenPts[i].x.toFixed(3)} ${screenPts[i].y.toFixed(3)}`;
          }
        }
        loftedArrows.push({
          id: a.id,
          d,
          startX: screenPts[0].x,
          startY: screenPts[0].y,
          headX: head.x,
          headY: head.y,
          headAngleDeg,
          color: a.color,
          progress: clampedProgress,
          opacity,
        });
      }
    }
  }

  // Players (screenY ascending Z-sort)
  const activeSpan =
    spans.find((s) => timeSec >= s.startSec && timeSec <= s.endSec) ??
    spans[spans.length - 1];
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
    timelineFrame.isPreMove === true
      ? 1
      : computeFocusBadgeOpacity({
          behavior: focusBadgeBehavior,
          isMoveBeat,
          isPaused: timelineFrame.isPaused,
          elapsedMoveSec,
          elapsedPauseSec,
        });

  const highlightedIds = new Set<string>();
  for (const p of pitchPlayers) {
    if (p.focus?.enabled === true || ringTargetPlayerIds.has(p.id)) {
      highlightedIds.add(p.id);
    }
  }
  const focusCount = highlightedIds.size;
  const explicitDim =
    slideOverride?.dimOthersOpacity ?? overlayOverrides?.dimOthersOpacity;
  const shouldDimNonFocus =
    focusCount >= 1 && (explicitDim !== undefined || focusCount <= 3);
  const dimFactor = explicitDim ?? BLUE_CHARCOAL_V2_PALETTE.nonFocusDimOpacity;
  const awayMinPinOpacity =
    BLUE_CHARCOAL_V2_PALETTE.awayDimMinOpacity /
    BLUE_CHARCOAL_V2_PALETTE.awayOpacity;

  const motionTrailMode =
    slideOverride?.motionTrail ?? overlayOverrides?.motionTrail ?? 'none';
  const fadeAfterMove =
    slideOverride?.motionTrailFadeAfterMove ??
    overlayOverrides?.motionTrailFadeAfterMove ??
    false;
  const motionTrails: ResolvedMotionTrail25D[] = [];
  if (
    motionTrailMode !== 'none' &&
    activeSpan &&
    activeSpan.slideIndex > 0 &&
    activeSpan.transitionSec > 0 &&
    timelineFrame.isPreMove !== true
  ) {
    const prevSlide = phase.slides[activeSpan.slideIndex - 1];
    const currSlide = activeSpan.slide;
    const trailProgress = timelineFrame.isPaused
      ? 1
      : timelineFrame.easedProgress;
    const trailOpacity = timelineFrame.isPaused
      ? fadeAfterMove
        ? Math.max(0, 1 - elapsedPauseSec / 0.6)
        : 1 - 0.4 * Math.min(1, elapsedPauseSec / 0.25)
      : 1;

    if (prevSlide && trailProgress > 0.01 && trailOpacity > 0) {
      const prevById = new Map<string, PitchPlayer>();
      for (const p of prevSlide.players) {
        if (p.area === 'pitch') {
          prevById.set(p.id, p);
        }
      }
      const currById = new Map<string, PitchPlayer>();
      for (const p of currSlide.players) {
        if (p.area === 'pitch') {
          currById.set(p.id, p);
        }
      }
      const minDist = motionTrailMode === 'focus' ? 4.0 : 6.0;
      const steps = 20;

      for (const framePlayer of pitchPlayers) {
        const prevPlayer = prevById.get(framePlayer.id);
        const currPlayer = currById.get(framePlayer.id);
        if (!prevPlayer || !currPlayer) continue;
        if (motionTrailMode === 'focus' && !highlightedIds.has(currPlayer.id)) {
          continue;
        }
        const p0 = screenNormToPitchLocal(
          { x: prevPlayer.x, y: prevPlayer.y },
          aspectRatio,
        );
        const p1 = screenNormToPitchLocal(
          { x: currPlayer.x, y: currPlayer.y },
          aspectRatio,
        );
        const distPitch = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (distPitch < minDist) continue;

        const hasCurve =
          currPlayer.trajectory !== undefined &&
          currPlayer.trajectory.type !== 'straight';
        let startPt: PitchLocalPoint | undefined;
        let endPt: PitchLocalPoint | undefined;
        let d = '';
        for (let i = 0; i <= steps; i++) {
          const t = (trailProgress * i) / steps;
          let sxNorm: number;
          let syNorm: number;
          if (hasCurve && currPlayer.trajectory) {
            const pt = calculateBezierPoint(
              { x: prevPlayer.x, y: prevPlayer.y },
              { x: currPlayer.x, y: currPlayer.y },
              t,
              currPlayer.trajectory,
            );
            sxNorm = clampToScreenNorm(pt.x);
            syNorm = clampToScreenNorm(pt.y);
          } else {
            sxNorm = clampToScreenNorm(
              prevPlayer.x + (currPlayer.x - prevPlayer.x) * t,
            );
            syNorm = clampToScreenNorm(
              prevPlayer.y + (currPlayer.y - prevPlayer.y) * t,
            );
          }
          const pitchPt = screenNormToPitchLocal(
            { x: sxNorm, y: syNorm },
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
          id: `${currSlide.id}-${currPlayer.id}`,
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
    }
  }

  const players: ResolvedPlayerPin25D[] = pitchPlayers
    .map((p) => {
      const pitchPos = pitchPlayersById.get(p.id)!;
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
        opacity,
      };
    })
    .sort((a, b) => a.screenY - b.screenY);

  // Ball
  const rawBall = timelineFrame.slide.ball;
  let ball: ResolvedBall25D | null = null;
  if (rawBall.visible) {
    const pitchPos = screenNormToPitchLocal(
      { x: rawBall.x, y: rawBall.y },
      aspectRatio,
    );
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
      const srcBallPitch = screenNormToPitchLocal(
        { x: srcBall.x, y: srcBall.y },
        aspectRatio,
      );
      const dstBallPitch = screenNormToPitchLocal(
        { x: dstBall.x, y: dstBall.y },
        aspectRatio,
      );
      const distPitch = Math.hypot(
        dstBallPitch.x - srcBallPitch.x,
        dstBallPitch.y - srcBallPitch.y,
      );
      spinAngleDeg = (distPitch * timelineFrame.easedProgress * 12) % 360;
      const landingProj = projectPitchToScreen(dstBallPitch, camera, layout);
      landingScreenX = landingProj.sx;
      landingScreenY = landingProj.sy;
      const isLofted =
        dstBall.trajectory?.lofted === true ||
        (distPitch >= 28 &&
          dstBall.trajectory?.type !== undefined &&
          dstBall.trajectory.type !== 'straight');
      if (isLofted) {
        const loft = computeLoftHeightPx(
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
        const prevBallPitch = screenNormToPitchLocal(
          { x: prevSlide.ball.x, y: prevSlide.ball.y },
          aspectRatio,
        );
        const curBallPitch = screenNormToPitchLocal(
          { x: activeSpan.slide.ball.x, y: activeSpan.slide.ball.y },
          aspectRatio,
        );
        const prevDistPitch = Math.hypot(
          curBallPitch.x - prevBallPitch.x,
          curBallPitch.y - prevBallPitch.y,
        );
        spinAngleDeg = (prevDistPitch * 12) % 360;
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

  // Deterministic beat-midpoint preferred badge slots (zero jitter across camera drift)
  const preferredBadgeSlots = new Map<string, FocusBadgeSlot25D>();
  const hasFocusBadges = players.some(
    (p) =>
      typeof p.focusBadgeLabel === 'string' && p.focusBadgeLabel.length > 0,
  );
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
    const repPlayers = activeSpan.slide.players
      .filter((p) => p.area === 'pitch')
      .map((p) => {
        const pitchPos = screenNormToPitchLocal(
          { x: p.x, y: p.y },
          aspectRatio,
        );
        const proj = projectPitchToScreen(pitchPos, repCamera, layout);
        const isFocused = highlightedIds.has(p.id);
        const shouldShowLabel =
          isFocused &&
          showFocusBadge &&
          (labeledPlayerIdSet === null || labeledPlayerIdSet.has(p.id));
        const focusLabel = shouldShowLabel
          ? resolveFocusBadgeLabel(p, focusBadgeMode)
          : undefined;
        return {
          id: p.id,
          screenX: proj.sx,
          screenY: proj.sy,
          depthScale: proj.depthScale,
          focusLabel,
          isFocused,
        };
      });
    const repBall = activeSpan.slide.ball.visible
      ? (() => {
          const bPitch = screenNormToPitchLocal(
            { x: activeSpan.slide.ball.x, y: activeSpan.slide.ball.y },
            aspectRatio,
          );
          const bProj = projectPitchToScreen(bPitch, repCamera, layout);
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
        const targetPlayer = z.targetPlayerId
          ? activeSpan.slide.players.find(
              (p) => p.id === z.targetPlayerId && p.area === 'pitch',
            )
          : undefined;
        const zPitch = targetPlayer
          ? screenNormToPitchLocal(
              { x: targetPlayer.x, y: targetPlayer.y },
              aspectRatio,
            )
          : screenNormToPitchLocal({ x: z.x, y: z.y }, aspectRatio);
        const zProj = projectPitchToScreen(zPitch, repCamera, layout);
        const dims = scaleZoneDimsToPitchLocal(
          { width: z.width, height: z.height },
          aspectRatio,
        );
        const edgeX = projectPitchToScreen(
          { x: zPitch.x + dims.width * 0.5, y: zPitch.y },
          repCamera,
          layout,
        );
        const edgeY = projectPitchToScreen(
          { x: zPitch.x, y: zPitch.y + dims.height * 0.5 },
          repCamera,
          layout,
        );
        return {
          cx: zProj.sx,
          cy: zProj.sy,
          rx: Math.abs(edgeX.sx - zProj.sx),
          ry: Math.abs(edgeY.sy - zProj.sy),
        };
      });
    const repCallouts: {
      readonly lines: readonly string[];
      readonly screenX: number;
      readonly screenY: number;
      readonly slideUpOffsetPx: number;
    }[] = [];
    const repCalloutLeaders: {
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }[] = [];
    for (const c of callouts) {
      if (c.lines.length === 0) continue;
      repCallouts.push({
        lines: c.lines,
        screenX: c.screenX,
        screenY: c.screenY,
        slideUpOffsetPx: 0,
      });
      if (c.targetScreenX !== undefined && c.targetScreenY !== undefined) {
        const halfH = computeCalloutCardHalfHeight(
          c.lines.length,
          layout.uiScale,
        );
        const startX = c.screenX;
        const startY =
          c.targetScreenY >= c.screenY ? c.screenY + halfH : c.screenY - halfH;
        const targetPlayer = c.targetPlayerId
          ? repPlayerById.get(c.targetPlayerId)
          : undefined;
        const endpoint = resolveCalloutLeaderEndpoint({
          startX,
          startY,
          targetScreenX: c.targetScreenX,
          targetScreenY: c.targetScreenY,
          targetPlayer,
          uiScale: layout.uiScale,
        });
        repCalloutLeaders.push({
          x1: startX,
          y1: startY,
          x2: endpoint.x,
          y2: endpoint.y,
        });
      }
    }
    const repLoftedArrows = loftedArrows.map((a) => ({
      startX: a.startX,
      startY: a.startY,
      headX: a.headX,
      headY: a.headY,
    }));
    const repLayouts = resolveFocusBadgeLayouts(repPlayers, layout.uiScale, {
      canvasWidth: width,
      canvasHeight: height,
      ball: repBall,
      loftedArrows: repLoftedArrows,
      areaZoneCenters: repZoneCenters,
      callouts: repCallouts,
      calloutLeaders: repCalloutLeaders,
    });
    for (const [playerId, box] of repLayouts) {
      preferredBadgeSlots.set(playerId, box.slot);
    }
  }

  const beatProgress = resolveBeatProgress25D(spans, timeSec);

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
    beatProgress,
    focusBadgeOpacity,
    preferredBadgeSlots,
  };
}
