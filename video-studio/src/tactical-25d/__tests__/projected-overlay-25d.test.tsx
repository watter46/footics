import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ProjectedOverlay25D,
  resolveCalloutLeaderEndpoint,
  resolveFocusBadgeLayouts,
} from '../ProjectedOverlay25D';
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
    loftedArrows: [],
    players: [],
    ball: null,
    callouts: [],
    activeSlideLabel: undefined,
    activeSlideId: 's1',
    phaseProgress: 0.5,
    beatProgress: {
      totalBeats: 1,
      activeBeatIndex: 0,
      activeBeatProgress: 0.5,
    },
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

  it('scales focus badge font-size and height with uiScale', () => {
    const uiScale = 1.0547;
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          layout: {
            width: 1080,
            height: 1350,
            uiScale,
            pitchRect: { x: 0, y: 0, width: 1000, height: 700 },
            centerX: 540,
            centerY: 675,
            perspectivePx: 1400,
          } as Evaluated25DFrame['layout'],
          players: [
            {
              id: 'p-lavia',
              team: 'home',
              shirtNo: '45',
              pitchX: 50,
              pitchY: 50,
              screenX: 540,
              screenY: 600,
              depthScale: 1,
              highlightRing: true,
              focusBadgeLabel: 'ラヴィア',
              opacity: 1,
            },
          ],
        })}
      />,
    );

    const badgeMatch = html.match(
      /<g data-focus-badge="ラヴィア"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(badgeMatch).not.toBeNull();
    const rectHMatch = badgeMatch?.[1].match(/height="([^"]+)"/);
    const fontSizeMatch = badgeMatch?.[1].match(/font-size="([^"]+)"/);
    expect(Number(fontSizeMatch?.[1])).toBeCloseTo(19 * uiScale, 3);
    expect(Number(rectHMatch?.[1])).toBeCloseTo(26 * uiScale, 3);
  });

  it('separates colliding focus badges vertically in resolveFocusBadgeLayouts', () => {
    const uiScale = 1;
    const layouts = resolveFocusBadgeLayouts(
      [
        {
          id: 'p1',
          team: 'home',
          shirtNo: '45',
          pitchX: 50,
          pitchY: 50,
          screenX: 500,
          screenY: 600,
          depthScale: 1,
          highlightRing: true,
          focusBadgeLabel: 'Lavia',
          opacity: 1,
        },
        {
          id: 'p2',
          team: 'home',
          shirtNo: '20',
          pitchX: 52,
          pitchY: 50,
          screenX: 525,
          screenY: 600,
          depthScale: 1,
          highlightRing: true,
          focusBadgeLabel: 'Palmer',
          opacity: 1,
        },
      ],
      uiScale,
      1080,
    );

    const box1 = layouts.get('p1');
    const box2 = layouts.get('p2');
    expect(box1).toBeDefined();
    expect(box2).toBeDefined();
    const verticallyDisjoint =
      (box1?.bottom ?? 0) <= (box2?.top ?? 0) ||
      (box2?.bottom ?? 0) <= (box1?.top ?? 0);
    expect(verticallyDisjoint).toBe(true);
  });

  it('stops upper callout leader outside focus badge box with clearance', () => {
    const uiScale = 1;
    const player = {
      id: 'p1',
      team: 'home' as const,
      shirtNo: '45',
      pitchX: 50,
      pitchY: 50,
      screenX: 500,
      screenY: 600,
      depthScale: 1,
      highlightRing: true,
      focusBadgeLabel: 'Lavia',
      opacity: 1,
    };
    const layouts = resolveFocusBadgeLayouts([player], uiScale, 1080);
    const badgeBox = layouts.get('p1');
    expect(badgeBox).toBeDefined();

    const endpoint = resolveCalloutLeaderEndpoint({
      startX: 500,
      startY: 200,
      targetScreenX: 500,
      targetScreenY: 600,
      targetPlayer: player,
      badgeBox,
      uiScale,
    });

    expect(endpoint.y).toBeLessThanOrEqual(
      (badgeBox?.top ?? 0) - 8 * uiScale + 0.1,
    );
  });

  it('stops leader outside pin top when target player has no focus badge', () => {
    const uiScale = 1;
    const player = {
      id: 'p3',
      team: 'home' as const,
      shirtNo: '10',
      pitchX: 50,
      pitchY: 50,
      screenX: 500,
      screenY: 600,
      depthScale: 1,
      highlightRing: true,
      focusBadgeLabel: undefined,
      opacity: 1,
    };
    const pinTop = player.screenY - 42 * player.depthScale * 0.95 * uiScale;

    const endpoint = resolveCalloutLeaderEndpoint({
      startX: 500,
      startY: 200,
      targetScreenX: 500,
      targetScreenY: 600,
      targetPlayer: player,
      badgeBox: undefined,
      uiScale,
    });

    expect(endpoint.y).toBeLessThanOrEqual(pinTop - 8 * uiScale + 0.1);
  });

  it('renders lofted 3D arc arrow with stroke and arrowhead polygon when progress > 0.04', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          loftedArrows: [
            {
              id: 'a-loft',
              d: 'M 100 300 L 200 220 L 300 250',
              headX: 300,
              headY: 250,
              headAngleDeg: 18,
              progress: 0.6,
              opacity: 1,
            },
          ],
        })}
      />,
    );

    expect(html).toContain('data-lofted-arrow="a-loft"');
    expect(html).toContain('stroke="#F8FAFC"');
    expect(html).toContain('<polygon');
    expect(html).toContain('url(#lofted-arrow-glow-25d)');
  });

  it('hides lofted arrow head polygon when progress is <= 0.04', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          loftedArrows: [
            {
              id: 'a-loft-start',
              d: 'M 100 300 L 105 296',
              headX: 105,
              headY: 296,
              headAngleDeg: -38,
              progress: 0.02,
              opacity: 1,
            },
          ],
        })}
      />,
    );

    expect(html).toContain('data-lofted-arrow="a-loft-start"');
    expect(html).not.toContain('<polygon');
  });
});
