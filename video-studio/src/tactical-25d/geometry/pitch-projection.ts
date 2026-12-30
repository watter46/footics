/**
 * 2.5D pitch projection and inverse coordinate mapping.
 * Pure TypeScript module with zero React/DOM dependencies.
 */

import { getScreenPitchBounds } from '@/lib/tactical/shared/pitch-geometry';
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
