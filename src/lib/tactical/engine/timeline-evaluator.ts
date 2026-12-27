import {
  type Milliseconds,
  toScreenNormCoord,
} from '@/lib/types/tactical/branded';
import type {
  DomainSlide,
  DomainTacticalPhase,
} from '@/lib/types/tactical/domain-hierarchy';
import { applyEasing } from './easing';
import {
  computeArrowEffectState,
  computeZonePulseOpacity,
} from './effect-geometry';
import { interpolateSlide } from './slide-interpolator';
import { resolveEffectiveSlideSegments } from './slide-timing';

export interface EvaluatedTimelineFrame {
  readonly slideIndex: number;
  readonly nextSlideIndex: number;
  readonly progress: number;
  readonly easedProgress: number;
  readonly isPaused: boolean;
  readonly isPreMove?: boolean;
  readonly timeInSlideMs: number;
  readonly slide: DomainSlide;
  readonly transitionSourceSlide?: DomainSlide | null;
  readonly transitionTargetSlide?: DomainSlide | null;
  readonly arrowProgressMap: Readonly<
    Record<
      string,
      {
        readonly progress: number;
        readonly dashOffset: number;
        readonly opacity: number;
        readonly visible: boolean;
      }
    >
  >;
  readonly zoneOpacityMap: Readonly<
    Record<string, { readonly opacity: number; readonly visible: boolean }>
  >;
  readonly playerOpacityMap: Readonly<
    Record<string, { readonly opacity: number; readonly visible: boolean }>
  >;
}

function applyEffectsToMaps(
  slide: DomainSlide,
  timeInSlideMs: number,
  baseArrowProgressMap: Record<
    string,
    { progress: number; dashOffset: number; opacity: number; visible: boolean }
  >,
  baseZoneOpacityMap: Record<string, { opacity: number; visible: boolean }>,
  basePlayerOpacityMap: Record<string, { opacity: number; visible: boolean }>,
) {
  const arrowProgressMap = { ...baseArrowProgressMap };
  for (const arrow of slide.arrows) {
    if (arrow.effect && arrow.effect.type !== 'none') {
      const effectState = computeArrowEffectState(timeInSlideMs, arrow.effect);
      const current = arrowProgressMap[arrow.id] ?? {
        progress: 1,
        dashOffset: 0,
        opacity: 1,
        visible: true,
      };
      arrowProgressMap[arrow.id] = {
        progress: effectState.progress,
        dashOffset: effectState.dashOffset ?? 0,
        opacity: current.opacity * effectState.opacity,
        visible: current.visible && effectState.visible,
      };
    }
  }

  const zoneOpacityMap = { ...baseZoneOpacityMap };
  for (const zone of slide.zones) {
    if (zone.effect && zone.effect.type !== 'none') {
      const current = zoneOpacityMap[zone.id] ?? {
        opacity: zone.opacity,
        visible: zone.opacity > 0,
      };
      const pulsedOpacity = computeZonePulseOpacity(
        timeInSlideMs,
        zone.effect,
        current.opacity,
      );
      zoneOpacityMap[zone.id] = {
        opacity: pulsedOpacity,
        visible: pulsedOpacity > 0,
      };
    }
  }

  return {
    arrowProgressMap,
    zoneOpacityMap,
    playerOpacityMap: basePlayerOpacityMap,
  };
}

export function evaluateStaticSlideFrame(
  slide: DomainSlide,
  slideIndex: number = slide.index ?? 0,
): EvaluatedTimelineFrame {
  const arrowProgressMap = Object.fromEntries(
    slide.arrows.map((a) => [
      a.id,
      { progress: 1, dashOffset: 0, opacity: 1, visible: true },
    ]),
  );
  const zoneOpacityMap = Object.fromEntries(
    slide.zones.map((z) => [
      z.id,
      { opacity: z.opacity, visible: z.opacity > 0 },
    ]),
  );
  const playerOpacityMap = Object.fromEntries(
    slide.players.map((p) => [
      p.id,
      { opacity: 1, visible: p.area === 'pitch' },
    ]),
  );

  return {
    slideIndex,
    nextSlideIndex: slideIndex,
    progress: 0,
    easedProgress: 0,
    isPaused: true,
    timeInSlideMs: 0,
    slide,
    transitionSourceSlide: null,
    transitionTargetSlide: null,
    arrowProgressMap,
    zoneOpacityMap,
    playerOpacityMap,
  };
}

export function evaluateTimelineFrame(
  phase: DomainTacticalPhase,
  timeMs: Milliseconds,
): EvaluatedTimelineFrame {
  const slides = phase.slides;
  if (!slides || slides.length === 0) {
    const dummySlide: DomainSlide = {
      id: 'empty',
      index: 0,
      players: [],
      arrows: [],
      zones: [],
      texts: [],
      ball: {
        x: toScreenNormCoord(50),
        y: toScreenNormCoord(50),
        visible: true,
      },
      transitionDurationMs: 1000,
      pauseMs: 500,
      easing: 'linear',
    };
    return evaluateStaticSlideFrame(dummySlide, 0);
  }

  if (slides.length === 1) {
    const staticFrame = evaluateStaticSlideFrame(slides[0], 0);
    const timeInSlideMs = Math.max(0, timeMs as number);
    const effects = applyEffectsToMaps(
      slides[0],
      timeInSlideMs,
      staticFrame.arrowProgressMap,
      staticFrame.zoneOpacityMap,
      staticFrame.playerOpacityMap,
    );
    return { ...staticFrame, timeInSlideMs, ...effects };
  }

  const segments = resolveEffectiveSlideSegments(slides);
  const totalDurationMs = segments.reduce(
    (sum, s) => sum + s.effectiveDurationMs,
    0,
  );
  const currentTimeMs = Math.max(0, timeMs as number);

  if (currentTimeMs >= totalDurationMs) {
    const lastIndex = slides.length - 1;
    const lastSlide = slides[lastIndex];
    const lastSeg = segments[segments.length - 1];
    const staticFrame = evaluateStaticSlideFrame(lastSlide, lastIndex);
    const timeInSlideMs = Math.max(0, currentTimeMs - lastSeg.startTimeMs);
    const effects = applyEffectsToMaps(
      lastSlide,
      timeInSlideMs,
      staticFrame.arrowProgressMap,
      staticFrame.zoneOpacityMap,
      staticFrame.playerOpacityMap,
    );

    return {
      slideIndex: lastIndex,
      nextSlideIndex: lastIndex,
      progress: 1,
      easedProgress: 1,
      isPaused: true,
      timeInSlideMs,
      slide: lastSlide,
      transitionSourceSlide: null,
      transitionTargetSlide: null,
      ...effects,
    };
  }

  let activeSeg = segments[0];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const isLast = i === segments.length - 1;
    if (currentTimeMs < seg.startTimeMs + seg.effectiveDurationMs || isLast) {
      activeSeg = seg;
      break;
    }
  }

  const elapsedInSeg = Math.max(0, currentTimeMs - activeSeg.startTimeMs);
  const timeInSlideMs = elapsedInSeg;

  if (
    activeSeg.slideIndex === 0 ||
    elapsedInSeg >= activeSeg.playerPreMoveMs + activeSeg.playerMoveMs
  ) {
    const activeSlide = slides[activeSeg.slideIndex];
    const staticFrame = evaluateStaticSlideFrame(
      activeSlide,
      activeSeg.slideIndex,
    );
    const effects = applyEffectsToMaps(
      activeSlide,
      timeInSlideMs,
      staticFrame.arrowProgressMap,
      staticFrame.zoneOpacityMap,
      staticFrame.playerOpacityMap,
    );

    return {
      slideIndex: activeSeg.slideIndex,
      nextSlideIndex: activeSeg.slideIndex,
      progress: 1,
      easedProgress: 1,
      isPaused: true,
      isPreMove: false,
      timeInSlideMs,
      slide: activeSlide,
      transitionSourceSlide: null,
      transitionTargetSlide: null,
      ...effects,
    };
  }

  const slideA = slides[activeSeg.slideIndex - 1];
  const slideB = slides[activeSeg.slideIndex];
  const isPreMove = elapsedInSeg < activeSeg.playerPreMoveMs;
  const moveElapsed = elapsedInSeg - activeSeg.playerPreMoveMs;
  const rawT = isPreMove
    ? 0
    : activeSeg.playerMoveMs > 0
      ? Math.min(1, Math.max(0, moveElapsed / activeSeg.playerMoveMs))
      : 1;
  const ease = isPreMove ? 0 : applyEasing(rawT, slideB.easing ?? 'linear');
  const interpolated = interpolateSlide(slideA, slideB, ease);
  const effects = applyEffectsToMaps(
    interpolated.slide,
    timeInSlideMs,
    interpolated.arrowProgressMap,
    interpolated.zoneOpacityMap,
    interpolated.playerOpacityMap,
  );

  return {
    slideIndex: activeSeg.slideIndex - 1,
    nextSlideIndex: activeSeg.slideIndex,
    progress: rawT,
    easedProgress: ease,
    isPaused: false,
    isPreMove,
    timeInSlideMs,
    slide: interpolated.slide,
    transitionSourceSlide: slideA,
    transitionTargetSlide: slideB,
    ...effects,
  };
}
