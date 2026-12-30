import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import { PitchSurface25D } from '../components/pitch-surface-25d';
import { BLUE_CHARCOAL_V2_PALETTE } from '../palette';
import { evaluate25DFrame } from '../timeline-25d';

function makePlayer(
  id: string,
  team: 'home' | 'away' | 'neutral',
  x: number,
  y: number,
): PitchPlayer {
  return {
    id,
    team,
    area: 'pitch',
    x: clampToScreenNorm(x),
    y: clampToScreenNorm(y),
    style: {
      markerType: 'circle',
      insideContent: 'number',
      bottomLabel: 'none',
      color: '#1D4ED8',
      strokeColor: '#60A5FA',
      strokeWidth: 2,
      sizeScale: 1,
      numberSizeScale: 1,
      labelSizeScale: 1,
    },
    connectLines: [],
    badges: [],
  };
}

function makePhase(
  arrows: DomainTacticalPhase['slides'][number]['arrows'],
): DomainTacticalPhase {
  return {
    id: 'phase-test',
    name: 'Semantic Arrows',
    aspectRatio: '9:16',
    boundaryBox: { x: 0, y: 0, width: 100, height: 100, enabled: true },
    backgroundType: 'pitch',
    slides: [
      {
        id: 's1',
        index: 0,
        label: 'Test Slide',
        players: [
          makePlayer('h1', 'home', 30, 40),
          makePlayer('h2', 'home', 70, 40),
          makePlayer('a1', 'away', 40, 60),
        ],
        arrows,
        zones: [],
        texts: [],
        ball: {
          x: clampToScreenNorm(30),
          y: clampToScreenNorm(40),
          visible: true,
        },
        transitionDurationMs: 0,
        pauseMs: 1000,
        easing: 'ease-in-out',
      },
    ],
  };
}

const TEST_BRAND = {
  prefix: 'FOOT',
  rest: 'ICS',
  visible: true,
  showCornerLogo: false,
  showPitchWatermark: false,
} as const;

describe('PitchSurface25D', () => {
  it('renders semantic colors for pass, move, dribble arrows and man-marks', () => {
    const phase = makePhase([
      {
        id: 'arr-pass',
        annotationType: 'arrow',
        arrowType: 'pass',
        curveType: 'straight',
        points: [
          { x: clampToScreenNorm(20), y: clampToScreenNorm(30) },
          { x: clampToScreenNorm(50), y: clampToScreenNorm(30) },
        ],
        color: '#ffffff',
        strokeWidth: 3,
        dashArray: [],
        startMarker: 'none',
        endMarker: 'arrow',
      },
      {
        id: 'arr-move',
        annotationType: 'arrow',
        arrowType: 'move',
        curveType: 'straight',
        points: [
          { x: clampToScreenNorm(20), y: clampToScreenNorm(50) },
          { x: clampToScreenNorm(50), y: clampToScreenNorm(50) },
        ],
        color: '#ffffff',
        strokeWidth: 3,
        dashArray: [4, 4],
        startMarker: 'none',
        endMarker: 'arrow',
      },
      {
        id: 'arr-dribble',
        annotationType: 'arrow',
        arrowType: 'dribble',
        curveType: 'curved',
        points: [
          { x: clampToScreenNorm(20), y: clampToScreenNorm(70) },
          { x: clampToScreenNorm(50), y: clampToScreenNorm(70) },
        ],
        color: '#ffffff',
        strokeWidth: 3,
        dashArray: [],
        startMarker: 'none',
        endMarker: 'arrow',
      },
    ]);

    const frameData = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 2,
      width: 1080,
      height: 1920,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const html = renderToStaticMarkup(
      <PitchSurface25D
        frameData={frameData}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        brand={TEST_BRAND}
        fontFamily="sans-serif"
      />,
    );

    const passMatch = html.match(/data-arrow-kind="pass"[\s\S]*?<\/g>/);
    expect(passMatch?.[0]).toContain('stroke="#F8FAFC"');

    const moveMatch = html.match(/data-arrow-kind="move"[\s\S]*?<\/g>/);
    expect(moveMatch?.[0]).toContain('stroke="#FDE047"');
    expect(moveMatch?.[0]).toContain('stroke-dasharray=');

    const dribbleMatch = html.match(/data-arrow-kind="dribble"[\s\S]*?<\/g>/);
    expect(dribbleMatch?.[0]).toContain('stroke="#38BDF8"');
  });

  it('does not render ground dashed shadow or polygon for lofted pass arrows', () => {
    const phase = makePhase([
      {
        id: 'arr-lofted',
        annotationType: 'arrow',
        arrowType: 'pass',
        curveType: 'straight',
        points: [
          { x: clampToScreenNorm(30), y: clampToScreenNorm(40) },
          { x: clampToScreenNorm(70), y: clampToScreenNorm(40) },
        ],
        color: '#F8FAFC',
        strokeWidth: 3,
        dashArray: [],
        startMarker: 'none',
        endMarker: 'arrow',
        lofted: true,
      },
    ]);

    const frameData = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 2,
      width: 1080,
      height: 1920,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const html = renderToStaticMarkup(
      <PitchSurface25D
        frameData={frameData}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        brand={TEST_BRAND}
        fontFamily="sans-serif"
      />,
    );

    expect(html).not.toContain('data-lofted-arrow-shadow');
    expect(html).not.toContain('stroke-dasharray="1.8 1.4"');
    expect(html).not.toContain('<polygon');
  });

  it('renders flowDash marching-ants offset deterministically across frames with fixed polygon head', () => {
    const phase = makePhase([
      {
        id: 'arr-flow',
        annotationType: 'arrow',
        arrowType: 'move',
        curveType: 'straight',
        points: [
          { x: clampToScreenNorm(20), y: clampToScreenNorm(50) },
          { x: clampToScreenNorm(60), y: clampToScreenNorm(50) },
        ],
        color: '#FDE047',
        strokeWidth: 3,
        dashArray: [],
        startMarker: 'none',
        endMarker: 'arrow',
      },
    ]);

    const frameA = evaluate25DFrame({
      phase,
      timeSec: 0.4,
      totalSec: 2,
      width: 1080,
      height: 1920,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: {
        arrowTimings: {
          'arr-flow': {
            startSec: 0,
            endSec: 2,
            flowDash: true,
          },
        },
      },
    });
    const frameB = evaluate25DFrame({
      phase,
      timeSec: 0.42,
      totalSec: 2,
      width: 1080,
      height: 1920,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: {
        arrowTimings: {
          'arr-flow': {
            startSec: 0,
            endSec: 2,
            flowDash: true,
          },
        },
      },
    });

    const htmlA = renderToStaticMarkup(
      <PitchSurface25D
        frameData={frameA}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        brand={TEST_BRAND}
        fontFamily="sans-serif"
      />,
    );
    const htmlB = renderToStaticMarkup(
      <PitchSurface25D
        frameData={frameB}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        brand={TEST_BRAND}
        fontFamily="sans-serif"
      />,
    );

    const offsetA = frameA.arrows[0]?.dashOffset;
    const offsetB = frameB.arrows[0]?.dashOffset;
    expect(offsetA).toBeDefined();
    expect(offsetB).toBeDefined();
    expect(offsetA).toBeLessThan(0);
    expect(offsetB).toBeLessThan(offsetA ?? 0);

    const flowMatchA = htmlA.match(/data-flow-dash="true"[\s\S]*?<\/g>/);
    const flowMatchB = htmlB.match(/data-flow-dash="true"[\s\S]*?<\/g>/);
    expect(flowMatchA?.[0]).toContain(`stroke-dashoffset="${offsetA}"`);
    expect(flowMatchB?.[0]).toContain(`stroke-dashoffset="${offsetB}"`);
    expect(flowMatchA?.[0]).toContain('<polygon');
    expect(flowMatchA?.[0]).not.toMatch(/<polygon[^>]*stroke-dashoffset/);
  });

  it('renders motionTrails with userSpaceOnUse linearGradient and without arrow polygon', () => {
    const phase: DomainTacticalPhase = {
      id: 'phase-trail',
      name: 'Motion Trail Test',
      aspectRatio: '9:16',
      boundaryBox: { x: 0, y: 0, width: 100, height: 100, enabled: true },
      backgroundType: 'pitch',
      slides: [
        {
          id: 's0',
          index: 0,
          label: 'Start',
          players: [makePlayer('h1', 'home', 20, 50)],
          arrows: [],
          zones: [],
          texts: [],
          ball: {
            x: clampToScreenNorm(20),
            y: clampToScreenNorm(50),
            visible: true,
          },
          transitionDurationMs: 0,
          pauseMs: 1000,
          easing: 'ease-in-out',
        },
        {
          id: 's1',
          index: 1,
          label: 'Move',
          players: [makePlayer('h1', 'home', 50, 50)],
          arrows: [],
          zones: [],
          texts: [],
          ball: {
            x: clampToScreenNorm(50),
            y: clampToScreenNorm(50),
            visible: true,
          },
          transitionDurationMs: 1000,
          pauseMs: 1000,
          easing: 'ease-in-out',
        },
      ],
    };

    const frameData = evaluate25DFrame({
      phase,
      timeSec: 1.5,
      totalSec: 2,
      width: 1080,
      height: 1920,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: {
        motionTrail: 'moving',
      },
    });

    expect(frameData.motionTrails.length).toBe(1);

    const html = renderToStaticMarkup(
      <PitchSurface25D
        frameData={frameData}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        brand={TEST_BRAND}
        fontFamily="sans-serif"
      />,
    );

    expect(html).toContain('gradientUnits="userSpaceOnUse"');
    expect(html).toContain('stop-opacity="0"');
    expect(html).toContain('stop-opacity="0.35"');
    expect(html).toContain('stop-opacity="0.85"');
    expect(html).toContain('data-motion-trail="h1"');
    expect(html).not.toContain('<polygon');
  });

  it('renders lightweight halo layers instead of SVG blur filters for glowing arrows and man-marks', () => {
    const phase = makePhase([
      {
        id: 'arr-glow',
        annotationType: 'arrow',
        arrowType: 'pass',
        curveType: 'straight',
        points: [
          { x: clampToScreenNorm(20), y: clampToScreenNorm(30) },
          { x: clampToScreenNorm(60), y: clampToScreenNorm(30) },
        ],
        color: '#F8FAFC',
        strokeWidth: 3,
        dashArray: [],
        startMarker: 'none',
        endMarker: 'arrow',
      },
    ]);

    const baseFrame = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 2,
      width: 1080,
      height: 1920,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const frameData = {
      ...baseFrame,
      arrows: baseFrame.arrows.map((arrow) => ({ ...arrow, useGlow: true })),
      manMarks: [
        {
          id: 'mm-capsule',
          opacity: 1,
          geometry: {
            kind: 'capsule' as const,
            cx: 40,
            cy: 50,
            length: 12,
            thickness: 4,
            angleDeg: 0,
          },
        },
        {
          id: 'mm-link',
          opacity: 1,
          geometry: {
            kind: 'link' as const,
            x1: 25,
            y1: 65,
            x2: 45,
            y2: 65,
            dotRadius: 1.2,
          },
        },
      ],
    };

    const html = renderToStaticMarkup(
      <PitchSurface25D
        frameData={frameData}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        brand={TEST_BRAND}
        fontFamily="sans-serif"
      />,
    );

    expect(html).not.toContain('feGaussianBlur');
    expect(html).not.toContain('arrow-glow-25d');
    expect(html).not.toContain('manmark-glow-25d');

    const arrowHaloCount = (html.match(/data-arrow-halo="true"/g) ?? []).length;
    expect(arrowHaloCount).toBe(2);

    const manMarkHaloCount = (html.match(/data-manmark-halo="true"/g) ?? [])
      .length;
    expect(manMarkHaloCount).toBe(2);
  });
});
