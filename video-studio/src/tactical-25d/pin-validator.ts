import type {
  DomainTacticalPhase,
  Tactical25DCameraKeyframeOverride,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  projectPitchToScreen,
  resolvePitchLayout25D,
  sampleCamera25D,
  screenNormToPitchLocal,
} from './projection';

export interface PinOverlapWarning {
  readonly slideIndex: number;
  readonly slideId: string;
  readonly playerAId: string;
  readonly playerBId: string;
  readonly screenDistance: number;
  readonly dx: number;
  readonly dy: number;
}

const MIN_EUCLIDEAN_DIST_BASE = 18;
const MIN_VERTICAL_STACK_DX_BASE = 12;
const MIN_VERTICAL_STACK_DY_BASE = 28;

export function detectPinOverlaps(
  projectedPins: ReadonlyArray<{
    readonly id: string;
    readonly sx: number;
    readonly sy: number;
  }>,
  uiScale: number,
  slideIndex: number,
  slideId: string,
): PinOverlapWarning[] {
  const warnings: PinOverlapWarning[] = [];
  const minDist = MIN_EUCLIDEAN_DIST_BASE * uiScale;
  const minDx = MIN_VERTICAL_STACK_DX_BASE * uiScale;
  const minDy = MIN_VERTICAL_STACK_DY_BASE * uiScale;

  for (let i = 0; i < projectedPins.length; i++) {
    const a = projectedPins[i];
    for (let j = i + 1; j < projectedPins.length; j++) {
      const b = projectedPins[j];
      const dx = b.sx - a.sx;
      const dy = b.sy - a.sy;
      const screenDistance = Math.hypot(dx, dy);

      if (
        screenDistance < minDist ||
        (Math.abs(dx) < minDx && Math.abs(dy) < minDy)
      ) {
        warnings.push({
          slideIndex,
          slideId,
          playerAId: a.id,
          playerBId: b.id,
          screenDistance,
          dx,
          dy,
        });
      }
    }
  }

  return warnings;
}

export function validatePhasePinDistances(params: {
  readonly phase: DomainTacticalPhase;
  readonly width: number;
  readonly height: number;
  readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
  readonly cameraOverrides?: readonly Tactical25DCameraKeyframeOverride[];
}): PinOverlapWarning[] {
  const { phase, width, height, cameraPreset, cameraOverrides } = params;
  const layout = resolvePitchLayout25D(width, height, phase.aspectRatio);

  const slideDurationsSec = phase.slides.map(
    (slide) => (slide.transitionDurationMs + slide.pauseMs) / 1000,
  );
  const totalSec = Math.max(
    0.1,
    slideDurationsSec.reduce((sum, d) => sum + d, 0),
  );

  const warnings: PinOverlapWarning[] = [];
  let cursorSec = 0;

  for (let i = 0; i < phase.slides.length; i++) {
    const slide = phase.slides[i];
    const durationSec = slideDurationsSec[i];
    const repTimeSec = cursorSec + durationSec / 2;
    cursorSec += durationSec;

    const camera = sampleCamera25D({
      timeSec: repTimeSec,
      totalSec,
      cameraPreset,
      layout,
      phase,
      cameraOverrides,
    });

    const projectedPins = slide.players
      .filter((p) => p.area === 'pitch')
      .map((p) => {
        const local = screenNormToPitchLocal(
          { x: p.x, y: p.y },
          phase.aspectRatio,
        );
        const projected = projectPitchToScreen(local, camera, layout);
        return {
          id: p.id,
          sx: projected.sx,
          sy: projected.sy,
        };
      });

    warnings.push(
      ...detectPinOverlaps(projectedPins, layout.uiScale, i, slide.id),
    );
  }

  return warnings;
}
