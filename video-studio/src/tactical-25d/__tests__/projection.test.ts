import { describe, expect, it } from 'vitest';
import { getScreenPitchBounds } from '@/lib/tactical/shared/pitch-geometry';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import sampleProject25d from '../../sample-project-25d.json';
import { BLUE_CHARCOAL_V2_PALETTE, getTactical25DPalette } from '../palette';
import {
  buildCssPitchTransform,
  projectPitchToScreen,
  resolveBeatCameraKeyframe,
  resolvePitchLayout25D,
  sampleCamera25D,
  scaleZoneDimsToPitchLocal,
  screenNormToPitchLocal,
} from '../projection';

function makeMinimalPhase(
  aspectRatio: AspectRatio = '9:16',
): DomainTacticalPhase {
  return {
    id: 'phase-1',
    name: 'Test Phase',
    aspectRatio,
    boundaryBox: { enabled: true, x: 0, y: 0, width: 100, height: 100 },
    backgroundType: 'pitch',
    slides: [
      {
        id: 'slide-1',
        index: 0,
        players: [],
        arrows: [],
        zones: [],
        texts: [],
        ball: {
          x: clampToScreenNorm(50),
          y: clampToScreenNorm(50),
          visible: true,
        },
        transitionDurationMs: 1000,
        pauseMs: 500,
        easing: 'ease-in-out',
      },
    ],
  };
}

describe('palette', () => {
  it('returns BLUE_CHARCOAL_V2_PALETTE with expected core values', () => {
    const palette = getTactical25DPalette('blue_charcoal_v2');
    expect(palette).toBe(BLUE_CHARCOAL_V2_PALETTE);
    expect(palette.bg).toBe('#090A0E');
    expect(palette.homePlayer).toBe('#1D4ED8');
    expect(palette.triggerPrimary).toBe('#FBFF00');
    expect(palette.showSilhouette).toBe(false);
  });
});

describe('projection', () => {
  it('case 1: screenNormToPitchLocal inverse-maps bounds to (0,0), (50,50), (100,100) for all aspect ratios', () => {
    const ratios: AspectRatio[] = ['4:5', '9:16', '1:1', '16:9'];
    for (const ar of ratios) {
      const b = getScreenPitchBounds(ar);
      const min = screenNormToPitchLocal({ x: b.xMin, y: b.yMin }, ar);
      const mid = screenNormToPitchLocal({ x: b.xMid, y: b.yMid }, ar);
      const max = screenNormToPitchLocal({ x: b.xMax, y: b.yMax }, ar);

      expect(Math.abs(min.x - 0)).toBeLessThan(1e-6);
      expect(Math.abs(min.y - 0)).toBeLessThan(1e-6);
      expect(Math.abs(mid.x - 50)).toBeLessThan(1e-6);
      expect(Math.abs(mid.y - 50)).toBeLessThan(1e-6);
      expect(Math.abs(max.x - 100)).toBeLessThan(1e-6);
      expect(Math.abs(max.y - 100)).toBeLessThan(1e-6);
    }
  });

  it('case 2: scaleZoneDimsToPitchLocal maps xSpan/ySpan to (100, 100)', () => {
    const ratios: AspectRatio[] = ['4:5', '9:16', '1:1', '16:9'];
    for (const ar of ratios) {
      const b = getScreenPitchBounds(ar);
      const scaled = scaleZoneDimsToPitchLocal(
        { width: b.xSpan, height: b.ySpan },
        ar,
      );
      expect(Math.abs(scaled.width - 100)).toBeLessThan(1e-6);
      expect(Math.abs(scaled.height - 100)).toBeLessThan(1e-6);
    }
  });

  it('case 3: resolvePitchLayout25D preserves normalized projected coordinates across resolutions', () => {
    const layout720 = resolvePitchLayout25D(720, 1280, '9:16');
    const layout1080 = resolvePitchLayout25D(1080, 1920, '9:16');
    const phase = makeMinimalPhase('9:16');

    const cam720 = sampleCamera25D({
      timeSec: 1.5,
      totalSec: 8,
      cameraPreset: 'auto_cinematic',
      layout: layout720,
      phase,
    });
    const cam1080 = sampleCamera25D({
      timeSec: 1.5,
      totalSec: 8,
      cameraPreset: 'auto_cinematic',
      layout: layout1080,
      phase,
    });

    const p = { x: 28, y: 73 };
    const s720 = projectPitchToScreen(p, cam720, layout720);
    const s1080 = projectPitchToScreen(p, cam1080, layout1080);

    expect(
      Math.abs(s720.sx / layout720.width - s1080.sx / layout1080.width),
    ).toBeLessThan(1e-4);
    expect(
      Math.abs(s720.sy / layout720.height - s1080.sy / layout1080.height),
    ).toBeLessThan(1e-4);
  });

  it('case 4: buildCssPitchTransform uses exact operation order and pitch center maps to (w/2+tx, h/2+ty)', () => {
    const layout = resolvePitchLayout25D(720, 1280, '9:16');
    const cam = { rotateX: 43, rotateZ: -10, scale: 0.98, tx: 12, ty: 18 };
    const css = buildCssPitchTransform(cam, layout);

    const pIdx = css.indexOf('perspective(');
    const tIdx = css.indexOf('translate3d(');
    const sIdx = css.indexOf('scale(');
    const rxIdx = css.indexOf('rotateX(');
    const rzIdx = css.indexOf('rotateZ(');

    expect(pIdx).toBe(0);
    expect(tIdx).toBeGreaterThan(pIdx);
    expect(sIdx).toBeGreaterThan(tIdx);
    expect(rxIdx).toBeGreaterThan(sIdx);
    expect(rzIdx).toBeGreaterThan(rxIdx);

    const center = projectPitchToScreen({ x: 50, y: 50 }, cam, layout);
    expect(Math.abs(center.sx - (layout.width / 2 + cam.tx))).toBeLessThan(
      1e-6,
    );
    expect(Math.abs(center.sy - (layout.height / 2 + cam.ty))).toBeLessThan(
      1e-6,
    );
  });

  it('case 5: sampleCamera25D matches auto_cinematic keyframes and keeps static_tilt invariant', () => {
    const layout = resolvePitchLayout25D(720, 1280, '9:16');
    const phase = makeMinimalPhase('9:16');
    const totalSec = 8;

    const c0 = sampleCamera25D({
      timeSec: 0,
      totalSec,
      cameraPreset: 'auto_cinematic',
      layout,
      phase,
    });
    expect(c0.rotateX).toBeCloseTo(54, 6);
    expect(c0.rotateZ).toBeCloseTo(-20, 6);
    expect(c0.scale).toBeCloseTo(1.08, 6);

    const cMid = sampleCamera25D({
      timeSec: 0.1875 * totalSec,
      totalSec,
      cameraPreset: 'auto_cinematic',
      layout,
      phase,
    });
    expect(cMid.rotateX).toBeCloseTo(43, 6);
    expect(cMid.rotateZ).toBeCloseTo(-1, 6);
    expect(cMid.scale).toBeCloseTo(0.98, 6);

    const cEnd = sampleCamera25D({
      timeSec: totalSec,
      totalSec,
      cameraPreset: 'auto_cinematic',
      layout,
      phase,
    });
    expect(cEnd.rotateX).toBeCloseTo(39, 6);
    expect(cEnd.rotateZ).toBeCloseTo(9, 6);
    expect(cEnd.scale).toBeCloseTo(0.96, 6);

    const st0 = sampleCamera25D({
      timeSec: 0,
      totalSec,
      cameraPreset: 'static_tilt',
      layout,
      phase,
    });
    const st1 = sampleCamera25D({
      timeSec: 4.5,
      totalSec,
      cameraPreset: 'static_tilt',
      layout,
      phase,
    });
    expect(st0).toEqual(st1);
    expect(st0.rotateX).toBe(43);
    expect(st0.rotateZ).toBe(0);
    expect(st0.scale).toBe(0.98);
  });

  it('case 6: sample-project-25d coordinates stay within pitch white lines after inverse mapping', () => {
    const phase = sampleProject25d.phases[0];
    const aspectRatio = phase.aspectRatio as AspectRatio;

    for (const slide of phase.slides) {
      for (const player of slide.players) {
        const local = screenNormToPitchLocal(
          { x: player.x, y: player.y },
          aspectRatio,
        );
        expect(local.x).toBeGreaterThanOrEqual(2);
        expect(local.x).toBeLessThanOrEqual(98);
        expect(local.y).toBeGreaterThanOrEqual(2);
        expect(local.y).toBeLessThanOrEqual(98);
      }

      if (slide.ball.visible) {
        const localBall = screenNormToPitchLocal(
          { x: slide.ball.x, y: slide.ball.y },
          aspectRatio,
        );
        expect(localBall.x).toBeGreaterThanOrEqual(2);
        expect(localBall.x).toBeLessThanOrEqual(98);
        expect(localBall.y).toBeGreaterThanOrEqual(2);
        expect(localBall.y).toBeLessThanOrEqual(98);
      }

      for (const arrow of slide.arrows) {
        for (const pt of arrow.points) {
          const localPt = screenNormToPitchLocal(
            { x: pt.x, y: pt.y },
            aspectRatio,
          );
          expect(localPt.x).toBeGreaterThanOrEqual(2);
          expect(localPt.x).toBeLessThanOrEqual(98);
          expect(localPt.y).toBeGreaterThanOrEqual(2);
          expect(localPt.y).toBeLessThanOrEqual(98);
        }
      }
    }
  });

  it('case 7: resolveBeatCameraKeyframe matches default static camera and pans focusPitch to center', () => {
    const layout = resolvePitchLayout25D(720, 1280, '9:16');
    const phase = makeMinimalPhase('9:16');

    const defaultKf = resolveBeatCameraKeyframe({ timeSec: 1.0, layout });
    expect(defaultKf.tx).toBe(0);
    expect(defaultKf.ty).toBe(16);
    expect(defaultKf.scale).toBe(0.98);
    expect(defaultKf.rotateX).toBe(43);
    expect(defaultKf.rotateZ).toBe(0);

    const focusPitch = { x: 20, y: 30 };
    const focusedKf = resolveBeatCameraKeyframe({
      timeSec: 2.0,
      camera: { focusPitch, zoom: 1.35 },
      layout,
    });
    const cam = sampleCamera25D({
      timeSec: 2.0,
      totalSec: 5,
      cameraPreset: 'static_tilt',
      layout,
      phase,
      cameraOverrides: [focusedKf],
    });
    const projected = projectPitchToScreen(focusPitch, cam, layout);

    expect(Math.abs(projected.sx - layout.width / 2)).toBeLessThan(15);
    expect(
      Math.abs(projected.sy - (layout.height / 2 + 16 * layout.uiScale)),
    ).toBeLessThan(15);
  });

  it('case 8: 4:5 vertical layout uses pitchH=0.70*height and defaultTyOffset=72 while other ratios keep 16', () => {
    const layout45 = resolvePitchLayout25D(1080, 1350, '4:5');
    expect(layout45.pitchH).toBeCloseTo(945, 5);
    expect(layout45.pitchW).toBeCloseTo(630, 5);
    expect(layout45.defaultTyOffset).toBe(72);

    const phase45 = makeMinimalPhase('4:5');
    const staticCam45 = sampleCamera25D({
      timeSec: 0,
      totalSec: 8,
      cameraPreset: 'static_tilt',
      layout: layout45,
      phase: phase45,
    });
    const top45 = projectPitchToScreen({ x: 50, y: 0 }, staticCam45, layout45);
    const bot45 = projectPitchToScreen(
      { x: 50, y: 100 },
      staticCam45,
      layout45,
    );
    expect(top45.sy / layout45.height).toBeGreaterThanOrEqual(0.3);
    expect(top45.sy / layout45.height).toBeLessThanOrEqual(0.38);
    expect(
      (layout45.height - bot45.sy) / layout45.height,
    ).toBeGreaterThanOrEqual(0.05);
    expect((layout45.height - bot45.sy) / layout45.height).toBeLessThanOrEqual(
      0.1,
    );

    const topDownKf = resolveBeatCameraKeyframe({
      timeSec: 0,
      camera: { tilt: 0 },
      layout: layout45,
    });
    const topDownCam = sampleCamera25D({
      timeSec: 0,
      totalSec: 8,
      cameraPreset: 'static_tilt',
      layout: layout45,
      phase: phase45,
      cameraOverrides: [topDownKf],
    });
    const tdTop = projectPitchToScreen({ x: 50, y: 0 }, topDownCam, layout45);
    const tdBot = projectPitchToScreen({ x: 50, y: 100 }, topDownCam, layout45);
    expect(tdTop.sy).toBeGreaterThanOrEqual(0);
    expect(tdBot.sy).toBeLessThanOrEqual(layout45.height);

    expect(resolvePitchLayout25D(720, 1280, '9:16').defaultTyOffset).toBe(16);
    expect(resolvePitchLayout25D(1280, 720, '16:9').defaultTyOffset).toBe(16);
    expect(resolvePitchLayout25D(1080, 1080, '1:1').defaultTyOffset).toBe(16);
  });

  it('case 9: ease-out keyframe interpolation uses easeOutCubic at midpoint', () => {
    const layout = resolvePitchLayout25D(720, 1280, '9:16');
    const phase = makeMinimalPhase('9:16');
    const cam = sampleCamera25D({
      timeSec: 0.5,
      totalSec: 1,
      cameraPreset: 'static_tilt',
      layout,
      phase,
      cameraOverrides: [
        { timeSec: 0, rotateX: 40, rotateZ: 0, scale: 1, tx: 0, ty: 0 },
        {
          timeSec: 1,
          rotateX: 0,
          rotateZ: 0,
          scale: 1,
          tx: 0,
          ty: 0,
          easing: 'ease-out',
        },
      ],
    });
    expect(cam.rotateX).toBeCloseTo(5, 6);
  });

  it('case 10: default keyframe interpolation keeps ease-in-out backwards compat', () => {
    const layout = resolvePitchLayout25D(720, 1280, '9:16');
    const phase = makeMinimalPhase('9:16');
    const cam = sampleCamera25D({
      timeSec: 0.5,
      totalSec: 1,
      cameraPreset: 'static_tilt',
      layout,
      phase,
      cameraOverrides: [
        { timeSec: 0, rotateX: 40, rotateZ: 0, scale: 1, tx: 0, ty: 0 },
        { timeSec: 1, rotateX: 0, rotateZ: 0, scale: 1, tx: 0, ty: 0 },
      ],
    });
    expect(cam.rotateX).toBeCloseTo(20, 6);
  });

  it('case 11: resolveBeatCameraKeyframe passes through easing only when specified', () => {
    const layout = resolvePitchLayout25D(720, 1280, '9:16');
    const withEasing = resolveBeatCameraKeyframe({
      timeSec: 1,
      layout,
      easing: 'ease-out',
    });
    expect(withEasing.easing).toBe('ease-out');

    const withoutEasing = resolveBeatCameraKeyframe({
      timeSec: 1,
      layout,
    });
    expect(withoutEasing.easing).toBeUndefined();
    expect('easing' in withoutEasing).toBe(false);
  });
});
