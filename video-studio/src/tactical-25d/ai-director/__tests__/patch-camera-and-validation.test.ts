import { describe, expect, it } from 'vitest';
import { resolvePitchLayout25D } from '../../projection';
import {
  buildBeatCameraKeyframes,
  formatNormalizeError,
  hasSignificantCameraDelta,
  isInsidePitchBounds,
  resolveCanvasDims,
} from '../patch-camera-and-validation';

describe('patch-camera-and-validation', () => {
  describe('isInsidePitchBounds', () => {
    it('returns true for 0..100 and false for out-of-range or NaN', () => {
      expect(isInsidePitchBounds(0)).toBe(true);
      expect(isInsidePitchBounds(50)).toBe(true);
      expect(isInsidePitchBounds(100)).toBe(true);
      expect(isInsidePitchBounds(-0.1)).toBe(false);
      expect(isInsidePitchBounds(100.1)).toBe(false);
      expect(isInsidePitchBounds(Number.NaN)).toBe(false);
      expect(isInsidePitchBounds(Number.POSITIVE_INFINITY)).toBe(false);
    });
  });

  describe('hasSignificantCameraDelta', () => {
    it('detects zoom, tilt, yaw, or focus deltas above thresholds', () => {
      expect(hasSignificantCameraDelta({ zoom: 1.0 }, { zoom: 1.02 })).toBe(
        false,
      );
      expect(hasSignificantCameraDelta({ zoom: 1.0 }, { zoom: 1.1 })).toBe(
        true,
      );
      expect(hasSignificantCameraDelta({ tilt: 43 }, { tilt: 47 })).toBe(true);
      expect(hasSignificantCameraDelta({ yaw: 0 }, { yaw: 4 })).toBe(true);
      expect(
        hasSignificantCameraDelta(
          { focusPitch: { x: 50, y: 50 } },
          { focusPitch: { x: 53, y: 50 } },
        ),
      ).toBe(true);
    });
  });

  describe('buildBeatCameraKeyframes', () => {
    it('emits an adaptive ease-in-out keyframe for camera changes between hold beats', () => {
      const layout = resolvePitchLayout25D(1920, 1080, '16:9');
      const keyframes = buildBeatCameraKeyframes({
        beats: [
          {
            beatId: 'beat-1',
            sourceSlideIndex: 0,
            mode: 'hold',
            pauseMs: 2000,
            arrows: [],
            zones: [],
            callouts: [],
            focusPlayerIds: [],
            camera: {
              zoom: 1.0,
              tilt: 43,
              yaw: 0,
              focusPitch: { x: 50, y: 50 },
            },
          },
          {
            beatId: 'beat-2',
            sourceSlideIndex: 0,
            mode: 'hold',
            pauseMs: 2000,
            arrows: [],
            zones: [],
            callouts: [],
            focusPlayerIds: [],
            camera: {
              zoom: 1.3,
              tilt: 50,
              yaw: 5,
              focusPitch: { x: 60, y: 40 },
            },
          },
        ],
        segments: [
          {
            slideIndex: 0,
            startTimeMs: 0,
            effectiveDurationMs: 2000,
            playerPreMoveMs: 0,
            playerMoveMs: 0,
            playerPauseMs: 2000,
            cameraSpanStartSlideIdx: 0,
            cameraSpanEndSlideIdx: 0,
            cameraSpanStartTimeMs: 0,
            cameraSpanDurationMs: 2000,
            cameraMode: 'sync',
          },
          {
            slideIndex: 1,
            startTimeMs: 2000,
            effectiveDurationMs: 2000,
            playerPreMoveMs: 0,
            playerMoveMs: 0,
            playerPauseMs: 2000,
            cameraSpanStartSlideIdx: 1,
            cameraSpanEndSlideIdx: 1,
            cameraSpanStartTimeMs: 2000,
            cameraSpanDurationMs: 2000,
            cameraMode: 'sync',
          },
        ],
        layout,
      });

      const easeInOutKf = keyframes.find((kf) => kf.easing === 'ease-in-out');
      expect(easeInOutKf).toBeDefined();
      expect(easeInOutKf?.timeSec).toBeCloseTo(2.78, 5);
    });
  });

  describe('resolveCanvasDims', () => {
    it('returns expected dimensions per aspect ratio', () => {
      expect(resolveCanvasDims('16:9')).toEqual({ width: 1920, height: 1080 });
      expect(resolveCanvasDims('9:16')).toEqual({ width: 1080, height: 1920 });
      expect(resolveCanvasDims('1:1')).toEqual({ width: 1080, height: 1080 });
      expect(resolveCanvasDims('4:5')).toEqual({ width: 1080, height: 1350 });
    });
  });

  describe('formatNormalizeError', () => {
    it('formats zod-like issues, Error, and unknown values', () => {
      expect(
        formatNormalizeError({
          issues: [{ path: ['project', 'id'], message: 'Required' }],
        }),
      ).toEqual(['normalize:project.id: Required']);
      expect(formatNormalizeError(new Error('boom'))).toEqual([
        'normalize: boom',
      ]);
      expect(formatNormalizeError('raw')).toEqual(['normalize: raw']);
    });
  });
});
