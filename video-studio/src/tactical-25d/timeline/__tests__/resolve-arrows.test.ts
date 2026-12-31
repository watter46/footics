import { describe, expect, it } from 'vitest';
import type { DomainSlide } from '@/lib/types/tactical/domain-hierarchy';
import {
  projectPitchToScreen,
  resolvePitchLayout25D,
  sampleCamera25D,
  screenNormToPitchLocal,
} from '../../projection';
import { computeLoftHeightPx, resolveArrows25D } from '../resolve-arrows';
import {
  computeBallCenterOffsetY,
  evaluateBallPitchPointAt,
} from '../resolve-arrows-loft';
import { buildSlideSpans } from '../timeline-spans';

describe('computeLoftHeightPx', () => {
  it('returns loftHeightPx=0 at progress 0 and 1, and maxLoftPx at progress 0.5', () => {
    const start = computeLoftHeightPx(0, 40, 1, 1);
    expect(start.loftHeightPx).toBeCloseTo(0, 6);

    const end = computeLoftHeightPx(1, 40, 1, 1);
    expect(end.loftHeightPx).toBeCloseTo(0, 6);

    const mid = computeLoftHeightPx(0.5, 40, 1, 1);
    expect(mid.loftHeightPx).toBeCloseTo(mid.maxLoftPx, 6);
    expect(mid.maxLoftPx).toBeGreaterThan(0);
  });
});

describe('resolveArrows25D', () => {
  it('places ground pass arrows in arrows only and not in loftedArrows', () => {
    const slide = {
      id: 'slide-1',
      players: [],
      ball: { x: 0.2, y: 0.5 },
      arrows: [
        {
          id: 'arrow-ground',
          arrowType: 'pass',
          points: [
            { x: 0.2, y: 0.5 },
            { x: 0.7, y: 0.5 },
          ],
          lofted: false,
        },
      ],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 2000,
    } as unknown as DomainSlide;

    const spans = buildSlideSpans([slide], 2);
    const layout = resolvePitchLayout25D(1280, 720, '16:9');
    const camera = sampleCamera25D({
      timeSec: 1.0,
      totalSec: 2,
      cameraPreset: 'static_tilt',
      layout,
      phase: { id: 'p1', aspectRatio: '16:9', slides: [slide] } as never,
      cameraOverrides: undefined,
    });

    const result = resolveArrows25D({
      spans,
      slides: [slide],
      aspectRatio: '16:9',
      timeSec: 1.0,
      isPaused: false,
      isPreMove: false,
      nextSlideIndex: 0,
      easedProgress: 0.5,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides: null,
    });

    expect(result.arrows).toHaveLength(1);
    expect(result.arrows[0].id).toBe('arrow-ground');
    expect(result.arrows[0].isLofted).toBe(false);
    expect(result.loftedArrows).toHaveLength(0);
  });

  it('animates 2-stage lofted pass during preMove and fades out without shrinking on move start', () => {
    const slide0 = {
      id: 'slide-0',
      players: [],
      ball: { x: 0.2, y: 0.5 },
      arrows: [],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 1000,
    } as unknown as DomainSlide;

    const slide1 = {
      id: 'slide-1',
      players: [],
      ball: { x: 0.75, y: 0.5, lofted: true },
      arrows: [
        {
          id: 'arrow-loft-2stage',
          arrowType: 'pass',
          points: [
            { x: 0.2, y: 0.5 },
            { x: 0.75, y: 0.5 },
          ],
          lofted: true,
        },
      ],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 2000,
      preMoveMs: 600,
    } as unknown as DomainSlide;

    const slides = [slide0, slide1];
    const spans = buildSlideSpans(slides, 4);
    const layout = resolvePitchLayout25D(1280, 720, '16:9');
    const segStartSec = spans[1].startSec;
    const moveStartSec = segStartSec + spans[1].preMoveSec;
    const camera = sampleCamera25D({
      timeSec: segStartSec,
      totalSec: 4,
      cameraPreset: 'static_tilt',
      layout,
      phase: { id: 'p1', aspectRatio: '16:9', slides } as never,
      cameraOverrides: undefined,
    });
    const overlayOverrides = {
      arrowTimings: {
        'arrow-loft-2stage': {
          startSec: segStartSec,
          endSec: moveStartSec + 0.18,
          fadeInSec: 0.09,
          fadeOutSec: 0.18,
          drawDurationSec: 0.39,
          hideOnMoveStart: true,
        },
      },
    };

    const atPreEarly = resolveArrows25D({
      spans,
      slides,
      aspectRatio: '16:9',
      timeSec: segStartSec + 0.15,
      isPaused: false,
      isPreMove: true,
      nextSlideIndex: 1,
      easedProgress: 0,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides,
    });
    expect(atPreEarly.loftedArrows).toHaveLength(1);
    expect(atPreEarly.loftedArrows[0].progress).toBeGreaterThan(0);
    expect(atPreEarly.loftedArrows[0].progress).toBeLessThan(1);

    const atPreLate = resolveArrows25D({
      spans,
      slides,
      aspectRatio: '16:9',
      timeSec: segStartSec + 0.5,
      isPaused: false,
      isPreMove: true,
      nextSlideIndex: 1,
      easedProgress: 0,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides,
    });
    expect(atPreLate.loftedArrows).toHaveLength(1);
    expect(atPreLate.loftedArrows[0].progress).toBe(1);

    const atFadeMid = resolveArrows25D({
      spans,
      slides,
      aspectRatio: '16:9',
      timeSec: segStartSec + 0.68,
      isPaused: false,
      isPreMove: false,
      nextSlideIndex: 1,
      easedProgress: 0.1,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides,
    });
    expect(atFadeMid.loftedArrows).toHaveLength(1);
    expect(atFadeMid.loftedArrows[0].progress).toBe(1);
    expect(atFadeMid.loftedArrows[0].opacity).toBeGreaterThan(0);
    expect(atFadeMid.loftedArrows[0].opacity).toBeLessThan(1);

    const atFadeEnd = resolveArrows25D({
      spans,
      slides,
      aspectRatio: '16:9',
      timeSec: segStartSec + 0.85,
      isPaused: false,
      isPreMove: false,
      nextSlideIndex: 1,
      easedProgress: 0.35,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides,
    });
    expect(atFadeEnd.loftedArrows).toHaveLength(0);
  });

  it('skips sync lofted pass during preMove and aligns headY with ball center during move', () => {
    const slide0 = {
      id: 'slide-0',
      players: [],
      ball: { x: 0.2, y: 0.5 },
      arrows: [],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 1000,
    } as unknown as DomainSlide;

    const slide1 = {
      id: 'slide-1',
      players: [],
      ball: { x: 0.75, y: 0.5, lofted: true },
      arrows: [
        {
          id: 'arrow-loft-sync',
          arrowType: 'pass',
          points: [
            { x: 0.2, y: 0.5 },
            { x: 0.75, y: 0.5 },
          ],
          lofted: true,
        },
      ],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 2000,
      preMoveMs: 600,
    } as unknown as DomainSlide;

    const slides = [slide0, slide1];
    const spans = buildSlideSpans(slides, 4);
    const layout = resolvePitchLayout25D(1280, 720, '16:9');
    const segStartSec = spans[1].startSec;
    const moveStartSec = segStartSec + spans[1].preMoveSec;
    const camera = sampleCamera25D({
      timeSec: moveStartSec,
      totalSec: 4,
      cameraPreset: 'static_tilt',
      layout,
      phase: { id: 'p1', aspectRatio: '16:9', slides } as never,
      cameraOverrides: undefined,
    });

    const atPre = resolveArrows25D({
      spans,
      slides,
      aspectRatio: '16:9',
      timeSec: segStartSec + 0.3,
      isPaused: false,
      isPreMove: true,
      nextSlideIndex: 1,
      easedProgress: 0,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides: null,
    });
    expect(atPre.loftedArrows).toHaveLength(0);

    const bSrc = slide0.ball;
    const bDst = slide1.ball;
    const srcPitch = screenNormToPitchLocal(bSrc, '16:9');
    const dstPitch = screenNormToPitchLocal(bDst, '16:9');
    const bDist = Math.hypot(dstPitch.x - srcPitch.x, dstPitch.y - srcPitch.y);

    for (const ep of [0.25, 0.5, 0.75]) {
      const res = resolveArrows25D({
        spans,
        slides,
        aspectRatio: '16:9',
        timeSec: moveStartSec + 0.5,
        isPaused: false,
        isPreMove: false,
        nextSlideIndex: 1,
        easedProgress: ep,
        pitchPlayersById: new Map(),
        camera,
        layout,
        overlayOverrides: null,
      });
      expect(res.loftedArrows).toHaveLength(1);
      const ballPt = evaluateBallPitchPointAt(bSrc, bDst, ep, '16:9');
      const proj = projectPitchToScreen(ballPt, camera, layout);
      const loft = computeLoftHeightPx(
        ep,
        bDist,
        proj.depthScale,
        layout.uiScale,
      );
      const expectedHeadY =
        proj.sy -
        computeBallCenterOffsetY(proj.depthScale, 1, layout.uiScale) -
        loft.loftHeightPx;
      expect(Math.abs(res.loftedArrows[0].headX - proj.sx)).toBeLessThanOrEqual(
        0.5,
      );
      expect(
        Math.abs(res.loftedArrows[0].headY - expectedHeadY),
      ).toBeLessThanOrEqual(0.5);
    }
  });

  it('clamps ground pass drawDurationSec within preMoveMs when hideOnMoveStart is true', () => {
    const slide0 = {
      id: 'slide-0',
      players: [],
      ball: { x: 0.2, y: 0.5 },
      arrows: [],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 1000,
    } as unknown as DomainSlide;

    const slide1 = {
      id: 'slide-1',
      players: [],
      ball: { x: 0.7, y: 0.5 },
      arrows: [
        {
          id: 'arrow-ground-clamp',
          arrowType: 'pass',
          points: [
            { x: 0.2, y: 0.5 },
            { x: 0.7, y: 0.5 },
          ],
          lofted: false,
        },
      ],
      blockBoxes: [],
      areaZones: [],
      lineGroups: [],
      callouts: [],
      durationMs: 2000,
      preMoveMs: 500,
    } as unknown as DomainSlide;

    const slides = [slide0, slide1];
    const spans = buildSlideSpans(slides, 4);
    const layout = resolvePitchLayout25D(1280, 720, '16:9');
    const segStartSec = spans[1].startSec;
    const camera = sampleCamera25D({
      timeSec: segStartSec,
      totalSec: 4,
      cameraPreset: 'static_tilt',
      layout,
      phase: { id: 'p1', aspectRatio: '16:9', slides } as never,
      cameraOverrides: undefined,
    });

    const res = resolveArrows25D({
      spans,
      slides,
      aspectRatio: '16:9',
      timeSec: segStartSec + 0.46,
      isPaused: false,
      isPreMove: true,
      nextSlideIndex: 1,
      easedProgress: 0,
      pitchPlayersById: new Map(),
      camera,
      layout,
      overlayOverrides: {
        arrowTimings: {
          'arrow-ground-clamp': {
            startSec: segStartSec,
            endSec: segStartSec + 0.68,
            fadeInSec: 0.1,
            fadeOutSec: 0.18,
            drawDurationSec: 2.0,
            hideOnMoveStart: true,
          },
        },
      },
    });
    expect(res.arrows).toHaveLength(1);
    expect(res.arrows[0].progress).toBe(1);
  });
});
