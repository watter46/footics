/**
 * FPS-independent 2.5D camera sampling and beat keyframe resolution.
 * Pure TypeScript module with zero React/DOM dependencies.
 */

import {
  hasActiveDirectorCameraTrack,
  resolveSyntheticDirectorCamera,
} from '@/lib/tactical/engine/director-camera';
import type {
  DomainTacticalPhase,
  Tactical25DCameraKeyframeOverride,
} from '@/lib/types/tactical/domain-hierarchy';
import type {
  Camera25DState,
  PitchLayout25D,
  PitchLocalPoint,
} from './pitch-projection';

function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - (-2 * clamped + 2) ** 3 / 2;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpCamera(
  a: Camera25DState,
  b: Camera25DState,
  t: number,
): Camera25DState {
  return {
    rotateX: lerp(a.rotateX, b.rotateX, t),
    rotateZ: lerp(a.rotateZ, b.rotateZ, t),
    scale: lerp(a.scale, b.scale, t),
    tx: lerp(a.tx, b.tx, t),
    ty: lerp(a.ty, b.ty, t),
  };
}

function interpolateKeyframes(
  keyframes: readonly Tactical25DCameraKeyframeOverride[],
  timeSec: number,
  uiScale: number,
): Camera25DState {
  const sorted = [...keyframes].sort((a, b) => a.timeSec - b.timeSec);
  const toScaled = (kf: Tactical25DCameraKeyframeOverride): Camera25DState => ({
    rotateX: kf.rotateX,
    rotateZ: kf.rotateZ,
    scale: kf.scale,
    tx: kf.tx * uiScale,
    ty: kf.ty * uiScale,
  });

  if (sorted.length === 1 || timeSec <= sorted[0].timeSec) {
    return toScaled(sorted[0]);
  }
  const last = sorted[sorted.length - 1];
  if (timeSec >= last.timeSec) {
    return toScaled(last);
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = b.timeSec - a.timeSec;
      const rawT = span > 0 ? (timeSec - a.timeSec) / span : 1;
      const easedT =
        b.easing === 'ease-out' ? easeOutCubic(rawT) : easeInOutCubic(rawT);
      return lerpCamera(toScaled(a), toScaled(b), easedT);
    }
  }

  return toScaled(last);
}

/**
 * Samples the 2.5D camera state at timeSec (FPS-independent).
 */
export function sampleCamera25D(params: {
  readonly timeSec: number;
  readonly totalSec: number;
  readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
  readonly layout: PitchLayout25D;
  readonly phase: DomainTacticalPhase;
  readonly cameraOverrides?: readonly Tactical25DCameraKeyframeOverride[];
}): Camera25DState {
  const { timeSec, totalSec, cameraPreset, layout, phase, cameraOverrides } =
    params;
  const { uiScale, isHorizontal } = layout;

  if (cameraOverrides && cameraOverrides.length > 0) {
    return interpolateKeyframes(cameraOverrides, timeSec, uiScale);
  }

  if (cameraPreset === 'static_tilt') {
    return {
      rotateX: 43,
      rotateZ: 0,
      scale: 0.98,
      tx: 0,
      ty: layout.defaultTyOffset * uiScale,
    };
  }

  if (
    cameraPreset === 'director_track' &&
    hasActiveDirectorCameraTrack(phase.directorCamera)
  ) {
    const dir = resolveSyntheticDirectorCamera(
      phase.directorCamera,
      timeSec * 1000,
    );
    return {
      rotateX: Math.max(0, Math.min(75, 43 + dir.tilt)),
      rotateZ: isHorizontal
        ? Math.max(-20, Math.min(20, (dir.yaw - 90) * 0.35))
        : dir.yaw - 90,
      scale: Math.max(0.4, Math.min(2.5, 0.98 * dir.zoom)),
      tx: dir.panX * uiScale,
      ty: (layout.defaultTyOffset + dir.panY) * uiScale,
    };
  }

  // auto_cinematic
  const safeTotal = Math.max(0.001, totalSec);
  const ratio = Math.max(0, Math.min(1, timeSec / safeTotal));
  const midRatio = 0.1875;

  const kf0: Camera25DState = isHorizontal
    ? {
        rotateX: 46,
        rotateZ: -8,
        scale: 1.08,
        tx: 0,
        ty: (layout.defaultTyOffset + 8) * uiScale,
      }
    : {
        rotateX: 54,
        rotateZ: -20,
        scale: 1.08,
        tx: 0,
        ty: (layout.defaultTyOffset + 8) * uiScale,
      };

  const kf1: Camera25DState = isHorizontal
    ? {
        rotateX: 38,
        rotateZ: 0,
        scale: 0.98,
        tx: 0,
        ty: (layout.defaultTyOffset + 2) * uiScale,
      }
    : {
        rotateX: 43,
        rotateZ: -1,
        scale: 0.98,
        tx: 0,
        ty: (layout.defaultTyOffset + 2) * uiScale,
      };

  const kf2: Camera25DState = isHorizontal
    ? {
        rotateX: 35,
        rotateZ: 4,
        scale: 0.96,
        tx: 0,
        ty: (layout.defaultTyOffset - 2) * uiScale,
      }
    : {
        rotateX: 39,
        rotateZ: 9,
        scale: 0.96,
        tx: 0,
        ty: (layout.defaultTyOffset - 2) * uiScale,
      };

  if (ratio <= midRatio) {
    const t = easeInOutCubic(ratio / midRatio);
    return lerpCamera(kf0, kf1, t);
  }
  const t = easeInOutCubic((ratio - midRatio) / (1 - midRatio));
  return lerpCamera(kf1, kf2, t);
}

export interface BeatCameraSpec25D {
  readonly zoom?: number;
  readonly focusPitch?: PitchLocalPoint;
  readonly tilt?: number;
  readonly yaw?: number;
}

/**
 * Converts a beat-level camera spec into an unscaled Tactical25DCameraKeyframeOverride.
 * interpolateKeyframes multiplies tx/ty by layout.uiScale during sampling.
 */
export function resolveBeatCameraKeyframe(params: {
  readonly timeSec: number;
  readonly camera?: BeatCameraSpec25D;
  readonly layout: PitchLayout25D;
  readonly easing?: 'ease-in-out' | 'ease-out';
}): Tactical25DCameraKeyframeOverride {
  const { timeSec, camera, layout, easing } = params;
  const zoom = camera?.zoom ?? 1.0;
  const focusPitch = camera?.focusPitch ?? { x: 50, y: 50 };
  const tilt = camera?.tilt ?? 43;
  const yaw = camera?.yaw ?? 0;
  const scale = 0.98 * zoom;

  const lx = (focusPitch.x / 100 - 0.5) * layout.pitchW;
  const ly = (focusPitch.y / 100 - 0.5) * layout.pitchH;

  const radZ = (yaw * Math.PI) / 180;
  const cosZ = Math.cos(radZ);
  const sinZ = Math.sin(radZ);
  const x1 = lx * cosZ - ly * sinZ;
  const y1 = lx * sinZ + ly * cosZ;

  const radX = (tilt * Math.PI) / 180;
  const cosX = Math.cos(radX);
  const x2 = x1;
  const y2 = y1 * cosX;

  const uiScale = layout.uiScale;
  const rawTx = -(x2 * scale) / uiScale;
  const rawTy = (layout.defaultTyOffset * uiScale - y2 * scale) / uiScale;

  return {
    timeSec,
    rotateX: tilt,
    rotateZ: yaw,
    scale,
    tx: Object.is(rawTx, -0) ? 0 : rawTx,
    ty: Object.is(rawTy, -0) ? 0 : rawTy,
    ...(easing !== undefined ? { easing } : {}),
  };
}
