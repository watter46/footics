import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProjectedOverlay25D } from '../ProjectedOverlay25D';
import { BLUE_CHARCOAL_V2_PALETTE } from '../palette';
import type { Evaluated25DFrame } from '../timeline-25d';

function createBaseFrame(
  overrides: Partial<Evaluated25DFrame> = {},
): Evaluated25DFrame {
  return {
    timeSec: 1.5,
    layout: {
      width: 1920,
      height: 1080,
      uiScale: 1,
      pitchRect: { x: 0, y: 0, width: 1200, height: 760 },
      centerX: 960,
      centerY: 540,
      perspectivePx: 1400,
    },
    camera: {
      panX: 0,
      panY: 0,
      zoom: 1,
      tiltDeg: 35,
      yawDeg: 0,
    },
    cssPitchTransform: '',
    ringRotationDeg: 18,
    heatPulseScale: 1.05,
    blockBoxes: [],
    lineGroups: [],
    areaZones: [],
    manMarks: [],
    arrows: [],
    players: [],
    ball: null,
    callouts: [],
    activeSlideLabel: undefined,
    activeSlideId: 's1',
    phaseProgress: 0.5,
    ...overrides,
  } as unknown as Evaluated25DFrame;
}

describe('ProjectedOverlay25D', () => {
  it('separates lofted ball body upward from ground shadow ellipse', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          ball: {
            pitchX: 50,
            pitchY: 50,
            screenX: 960,
            screenY: 540,
            depthScale: 1,
            sizeScale: 1,
            loftHeightPx: 45,
            loftNormalized: 1,
          },
        })}
      />,
    );

    const ellipseMatch = html.match(/<ellipse[^>]*cy="([^"]+)"[^>]*\/>/);
    expect(ellipseMatch).not.toBeNull();
    expect(Number(ellipseMatch?.[1])).toBeGreaterThan(0);

    const circleMatches = [
      ...html.matchAll(/<circle[^>]*cy="([^"]+)"[^>]*\/>/g),
    ];
    expect(circleMatches.length).toBeGreaterThanOrEqual(2);
    for (const match of circleMatches) {
      expect(Number(match[1])).toBeLessThan(-45);
    }
  });

  it('renders spotlight glow, thick pulse ring, and focus badge for highlighted player', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [
            {
              id: 'p1',
              team: 'home',
              shirtNo: '20',
              pitchX: 50,
              pitchY: 50,
              screenX: 960,
              screenY: 540,
              depthScale: 1,
              highlightRing: true,
              focusBadgeLabel: '20',
              opacity: 1,
            },
          ],
        })}
      />,
    );

    expect(html).toContain('url(#focus-spotlight-25d)');
    expect(html).toContain('data-focus-badge="20"');
    expect(html).toContain('>20</text>');

    const strokeWidths = [...html.matchAll(/stroke-width="([^"]+)"/g)].map(
      (m) => Number(m[1]),
    );
    expect(strokeWidths.some((w) => w >= 2.5)).toBe(true);
  });

  it('omits focus badge for non-highlighted player', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [
            {
              id: 'p2',
              team: 'home',
              shirtNo: '10',
              pitchX: 40,
              pitchY: 50,
              screenX: 800,
              screenY: 540,
              depthScale: 1,
              highlightRing: false,
              focusBadgeLabel: '10',
              opacity: 0.8,
            },
          ],
        })}
      />,
    );

    expect(html).not.toContain('data-focus-badge=');
    expect(html).not.toContain('url(#focus-spotlight-25d)');
  });
});
