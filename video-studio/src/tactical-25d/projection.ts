/**
 * 2.5D projection facade (permanent external contract path).
 * Re-exports pure calculation modules under geometry/ with explicit named exports.
 */

export {
  type BeatCameraSpec25D,
  resolveBeatCameraKeyframe,
  sampleCamera25D,
} from './geometry/camera-25d';
export {
  buildCssPitchTransform,
  type Camera25DState,
  type PitchLayout25D,
  type PitchLocalPoint,
  type ProjectedPoint25D,
  pitchLocalToScreenNorm,
  projectPitchToScreen,
  resolvePitchLayout25D,
  scaleZoneDimsFromPitchLocal,
  scaleZoneDimsToPitchLocal,
  screenNormToPitchLocal,
} from './geometry/pitch-projection';
