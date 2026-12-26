import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import { PitchSurface25D } from '../PitchSurface25D';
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
  manMarks: DomainTacticalPhase['slides'][number]['manMarks'],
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
        manMarks,
        lines: [],
        texts: [],
        ball: {
          x: clampToScreenNorm(30),
          y: clampToScreenNorm(40),
          visible: true,
        },
        durationMs: 2000,
        transitionDurationMs: 0,
      },
    ],
  };
}

const TEST_BRAND = {
  prefix: 'FOOT',
  rest: 'ICS',
  showPitchWatermark: false,
} as const;

describe('PitchSurface25D', () => {
  it('renders semantic colors for pass, move, dribble arrows and man-marks', () => {
    const phase = makePhase(
      [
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
          curveType: 'wavy',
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
      ],
      [
        {
          id: 'mm-1',
          annotationType: 'man_mark',
          player1Id: 'h1',
          player2Id: 'a1',
          color: '#ffffff',
          lineStyle: 'solid',
          opacity: 1,
        },
      ],
    );

    const frameData = evaluate25DFrame({
      phase,
      tSec: 1.0,
      width: 1080,
      height: 1920,
      aspect: '9:16',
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

    expect(html).toContain('stroke="#F59E0B"');
  });

  it('renders only a ground shadow curve without an arrowhead polygon for lofted pass arrows', () => {
    const phase = makePhase(
      [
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
      ],
      [],
    );

    const frameData = evaluate25DFrame({
      phase,
      tSec: 1.0,
      width: 1080,
      height: 1920,
      aspect: '9:16',
    });

    const html = renderToStaticMarkup(
      <PitchSurface25D
        frameData={frameData}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        brand={TEST_BRAND}
        fontFamily="sans-serif"
      />,
    );

    expect(html).toContain('data-lofted-arrow-shadow="arr-lofted"');
    expect(html).toContain('stroke="#F8FAFC"');
    expect(html).toContain('stroke-opacity="0.26"');
    expect(html).toContain('stroke-dasharray="1.8 1.4"');
    expect(html).not.toContain('stroke="#000000"');
    expect(html).not.toContain('<polygon');
  });
});
