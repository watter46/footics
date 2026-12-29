/**
 * 2.5D projection, inverse coordinate mapping, and FPS-independent camera sampling.
 * Pure TypeScript module with zero React/DOM dependencies.
 */

import {
  hasActiveDirectorCameraTrack,
  resolveSyntheticDirectorCamera,
} from '@/lib/tactical/engine/director-camera';
import { getScreenPitchBounds } from '@/lib/tactical/shared/pitch-geometry';
import type {
  DomainTacticalPhase,
  Tactical25DCameraKeyframeOverride,
} from '@/lib/types/tactical/domain-hierarchy';
import type { AspectRatio } from '@/lib/types/tactical/primitives';

export interface PitchLocalPoint {
  readonly x: number;
  readonly y: number;
}

export interface Camera25DState {
  readonly rotateX: number;
  readonly rotateZ: number;
  readonly scale: number;
  readonly tx: number;
  readonly ty: number;
}

export interface PitchLayout25D {
  readonly width: number;
  readonly height: number;
  readonly pitchW: number;
  readonly pitchH: number;
  readonly perspective: number;
  readonly uiScale: number;
  readonly isHorizontal: boolean;
  readonly defaultTyOffset: number;
}

export interface ProjectedPoint25D {
  readonly sx: number;
  readonly sy: number;
  readonly depthScale: number;
}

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

/**
 * Inverse-maps 16:9 screen-normalized coordinates (0..100) into
 * pitch-local coordinates (0..100) using getScreenPitchBounds(aspectRatio).
 */
export function screenNormToPitchLocal(
  point: { readonly x: number; readonly y: number },
  aspectRatio: AspectRatio,
): PitchLocalPoint {
  const bounds = getScreenPitchBounds(aspectRatio);
  return {
    x: ((point.x - bounds.xMin) / bounds.xSpan) * 100,
    y: ((point.y - bounds.yMin) / bounds.ySpan) * 100,
  };
}

/**
 * Scales screen-normalized zone dimensions into pitch-local dimensions (0..100).
 */
export function scaleZoneDimsToPitchLocal(
  dims: { readonly width: number; readonly height: number },
  aspectRatio: AspectRatio,
): { readonly width: number; readonly height: number } {
  const bounds = getScreenPitchBounds(aspectRatio);
  return {
    width: (dims.width / bounds.xSpan) * 100,
    height: (dims.height / bounds.ySpan) * 100,
  };
}

/**
 * Forward-maps pitch-local coordinates (0..100) into
 * screen-normalized coordinates (0..100) using getScreenPitchBounds(aspectRatio).
 */
export function pitchLocalToScreenNorm(
  point: PitchLocalPoint,
  aspectRatio: AspectRatio,
): { readonly x: number; readonly y: number } {
  const bounds = getScreenPitchBounds(aspectRatio);
  return {
    x: bounds.xMin + (point.x / 100) * bounds.xSpan,
    y: bounds.yMin + (point.y / 100) * bounds.ySpan,
  };
}

/**
 * Scales pitch-local zone dimensions (0..100) into screen-normalized dimensions.
 */
export function scaleZoneDimsFromPitchLocal(
  dims: { readonly width: number; readonly height: number },
  aspectRatio: AspectRatio,
): { readonly width: number; readonly height: number } {
  const bounds = getScreenPitchBounds(aspectRatio);
  return {
    width: (dims.width / 100) * bounds.xSpan,
    height: (dims.height / 100) * bounds.ySpan,
  };
}

/**
 * Computes resolution-proportional 2.5D pitch layout from output canvas dimensions.
 */
export function resolvePitchLayout25D(
  width: number,
  height: number,
  aspectRatio: AspectRatio,
): PitchLayout25D {
  const isHorizontal = aspectRatio === '16:9';
  const uiScale = isHorizontal
    ? Math.min(width / 1280, height / 720)
    : Math.min(width / 720, height / 1280);

  let pitchW: number;
  let pitchH: number;
  let defaultTyOffset = 16;

  if (isHorizontal) {
    pitchH = height * 0.58;
    pitchW = pitchH * 1.5;
  } else if (aspectRatio === '9:16') {
    pitchW = 520 * uiScale;
    pitchH = 780 * uiScale;
  } else if (aspectRatio === '4:5') {
    pitchH = height * 0.7;
    pitchW = pitchH * (2 / 3);
    defaultTyOffset = 72;
  } else {
    // '1:1'
    pitchH = height * 0.62;
    pitchW = pitchH * (2 / 3);
  }

  return {
    width,
    height,
    pitchW,
    pitchH,
    perspective: 1100 * uiScale,
    uiScale,
    isHorizontal,
    defaultTyOffset,
  };
}

/**
 * Builds CSS 3D transform string matching the exact operation order of projectPitchToScreen:
 * perspective -> translate3d -> scale -> rotateX -> rotateZ
 */
export function buildCssPitchTransform(
  cam: Camera25DState,
  layout: PitchLayout25D,
): string {
  return `perspective(${layout.perspective}px) translate3d(${cam.tx}px, ${cam.ty}px, 0px) scale(${cam.scale}) rotateX(${cam.rotateX}deg) rotateZ(${cam.rotateZ}deg)`;
}

/**
 * Projects a pitch-local coordinate (0..100) to canvas screen coordinates (px).
 * Operation order matches CSS 3D transform: rotateZ -> rotateX -> scale + translate -> perspective.
 */
export function projectPitchToScreen(
  p: PitchLocalPoint,
  cam: Camera25DState,
  layout: PitchLayout25D,
): ProjectedPoint25D {
  const lx = (p.x / 100 - 0.5) * layout.pitchW;
  const ly = (p.y / 100 - 0.5) * layout.pitchH;

  const radZ = (cam.rotateZ * Math.PI) / 180;
  const cosZ = Math.cos(radZ);
  const sinZ = Math.sin(radZ);
  const x1 = lx * cosZ - ly * sinZ;
  const y1 = lx * sinZ + ly * cosZ;

  const radX = (cam.rotateX * Math.PI) / 180;
  const cosX = Math.cos(radX);
  const sinX = Math.sin(radX);
  const x2 = x1;
  const y2 = y1 * cosX;
  const z2 = y1 * sinX;

  const x3 = x2 * cam.scale + cam.tx;
  const y3 = y2 * cam.scale + cam.ty;
  const z3 = z2 * cam.scale;

  const factor =
    layout.perspective /
    Math.max(100 * layout.uiScale, layout.perspective - z3);

  return {
    sx: layout.width / 2 + x3 * factor,
    sy: layout.height / 2 + y3 * factor,
    depthScale: factor * cam.scale,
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
