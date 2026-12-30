import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ProjectedOverlay25D,
  resolveCalloutLeaderEndpoint,
  resolveFocusBadgeLayouts,
} from '../components/projected-overlay-25d';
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
    focusBadgeOpacity: 1,
    preferredBadgeSlots: new Map(),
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
  it('separates lofted ball body upward from ground shadow ellipse with pentagons and spin', () => {
    const groundedHtml = renderToStaticMarkup(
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
            loftHeightPx: 0,
            loftNormalized: 0,
            spinAngleDeg: 0,
          },
        })}
      />,
    );
    const loftedHtml = renderToStaticMarkup(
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
            spinAngleDeg: 72,
          },
        })}
      />,
    );

    const groundedShadow = groundedHtml.match(
      /<ellipse[^>]*data-ball-shadow="true"[^>]*>/,
    );
    const loftedShadow = loftedHtml.match(
      /<ellipse[^>]*data-ball-shadow="true"[^>]*>/,
    );
    expect(groundedShadow).not.toBeNull();
    expect(loftedShadow).not.toBeNull();
    expect(groundedShadow?.[0]).toContain('fill-opacity="0.78"');
    expect(loftedShadow?.[0]).toContain('fill-opacity="0.5"');
    expect(loftedShadow?.[0]).toContain('stroke="rgba(226,232,240,0.28)"');
    expect(groundedShadow?.[0]).not.toContain('stroke=');

    const groundedRx = Number(groundedShadow?.[0].match(/rx="([^"]+)"/)?.[1]);
    const loftedRx = Number(loftedShadow?.[0].match(/rx="([^"]+)"/)?.[1]);
    expect(loftedRx).toBeLessThan(groundedRx);

    const ballGroupMatch = loftedHtml.match(
      /<g[^>]*data-ball-25d="true"[^>]*transform="translate\(0 ([^)]+)\)"/,
    );
    expect(ballGroupMatch).not.toBeNull();
    expect(Number(ballGroupMatch?.[1])).toBeLessThan(-45);

    expect(loftedHtml).toContain('r="8"');
    expect(loftedHtml).toContain('transform="rotate(72)"');
    const polygons = loftedHtml.match(/<polygon /g) ?? [];
    expect(polygons.length).toBe(6);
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
            pitchW: 1000,
            pitchH: 700,
            perspective: 1400,
            isHorizontal: false,
            defaultTyOffset: 0,
          },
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

  it('separates colliding focus badges in resolveFocusBadgeLayouts', () => {
    const uiScale = 1;
    const layouts = resolveFocusBadgeLayouts(
      [
        {
          id: 'p1',
          screenX: 500,
          screenY: 600,
          depthScale: 1,
          isFocused: true,
          focusLabel: 'Lavia',
        },
        {
          id: 'p2',
          screenX: 525,
          screenY: 600,
          depthScale: 1,
          isFocused: true,
          focusLabel: 'Palmer',
        },
      ],
      uiScale,
      { canvasWidth: 1920, canvasHeight: 1080 },
    );

    const box1 = layouts.get('p1');
    const box2 = layouts.get('p2');
    expect(box1).toBeDefined();
    expect(box2).toBeDefined();
    const disjoint =
      (box1?.bottom ?? 0) <= (box2?.top ?? 0) ||
      (box2?.bottom ?? 0) <= (box1?.top ?? 0) ||
      (box1?.right ?? 0) <= (box2?.left ?? 0) ||
      (box2?.right ?? 0) <= (box1?.left ?? 0);
    expect(disjoint).toBe(true);
  });

  it('stops callout leader on continuous player pin ellipse boundary independent of badge slot', () => {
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
    const w = 18 * player.depthScale * 0.95 * uiScale;
    const h = 42 * player.depthScale * 0.95 * uiScale;
    const cx = player.screenX;
    const cy = player.screenY - h * 0.52;
    const rx = w * 0.5 * 1.35;
    const ry = h * 0.62;

    const endpoint = resolveCalloutLeaderEndpoint({
      startX: 620,
      startY: 380,
      targetScreenX: 500,
      targetScreenY: 600,
      targetPlayer: player,
      uiScale,
    });

    const ellipseEq =
      ((endpoint.x - cx) / rx) ** 2 + ((endpoint.y - cy) / ry) ** 2;
    expect(ellipseEq).toBeCloseTo(1, 5);
  });

  it('keeps callout leader endpoint invariant across focusBadgeOpacity and all 8 preferredBadgeSlots', () => {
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
      focusBadgeLabel: 'Palmer',
      opacity: 1,
    };
    const callout = {
      id: 'c1',
      lines: ['Test'],
      screenX: 640,
      screenY: 320,
      slideUpOffsetPx: 0,
      targetScreenX: 500,
      targetScreenY: 600,
      targetPlayerId: 'p3',
      targetRing: false,
      phase: 'trigger' as const,
      opacity: 1,
    };
    const extractLeaderEnd = (
      focusBadgeOpacity: number,
      slot?:
        | 'top'
        | 'top_right'
        | 'right'
        | 'bottom_right'
        | 'bottom'
        | 'bottom_left'
        | 'left'
        | 'top_left',
    ) => {
      const html = renderToStaticMarkup(
        <ProjectedOverlay25D
          palette={BLUE_CHARCOAL_V2_PALETTE}
          frameData={createBaseFrame({
            players: [player],
            callouts: [callout],
            focusBadgeOpacity,
            preferredBadgeSlots: slot ? new Map([['p3', slot]]) : new Map(),
          })}
        />,
      );
      const match =
        html.match(
          /<line[^>]*data-callout-leader="[^"]*"[^>]*x2="([^"]+)"[^>]*y2="([^"]+)"/,
        ) ??
        html.match(
          /<line(?![^>]*data-focus-badge-connector)[^>]*x2="([^"]+)"[^>]*y2="([^"]+)"/,
        );
      expect(match).not.toBeNull();
      return { x2: match?.[1], y2: match?.[2] };
    };

    const baseline = extractLeaderEnd(0);
    expect(extractLeaderEnd(1)).toEqual(baseline);

    const slots = [
      'top',
      'top_right',
      'right',
      'bottom_right',
      'bottom',
      'bottom_left',
      'left',
      'top_left',
    ] as const;
    for (const slot of slots) {
      expect(extractLeaderEnd(1, slot)).toEqual(baseline);
    }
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
              startX: 100,
              startY: 300,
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
    expect(html).toContain('data-lofted-arrow-halo="true"');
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
              startX: 100,
              startY: 300,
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

  it('renders short connector line only when focus badge relocates away from top slot', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [
            {
              id: 'back',
              team: 'home',
              shirtNo: '6',
              pitchX: 50,
              pitchY: 45,
              screenX: 500,
              screenY: 540,
              depthScale: 1,
              highlightRing: true,
              focusBadgeLabel: 'Back',
              opacity: 1,
            },
            {
              id: 'front',
              team: 'home',
              shirtNo: '8',
              pitchX: 50,
              pitchY: 50,
              screenX: 500,
              screenY: 600,
              depthScale: 1,
              highlightRing: true,
              focusBadgeLabel: 'Front',
              opacity: 1,
            },
          ],
        })}
      />,
    );

    expect(html).not.toContain('data-focus-badge-connector="back"');
    expect(html).toContain('data-focus-badge-connector="front"');
  });

  it('applies focusBadgeOpacity dimming and hides badge layer when opacity is 0', () => {
    const player = {
      id: 'p-dim',
      team: 'home' as const,
      shirtNo: '20',
      pitchX: 50,
      pitchY: 50,
      screenX: 960,
      screenY: 540,
      depthScale: 1,
      highlightRing: true,
      focusBadgeLabel: 'Palmer',
      opacity: 1,
    };
    const dimmedHtml = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [player],
          focusBadgeOpacity: 0.3,
        })}
      />,
    );
    expect(dimmedHtml).toContain(
      'data-focus-badge="Palmer" data-focus-badge-team="home" opacity="0.3"',
    );

    const hiddenHtml = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [player],
          focusBadgeOpacity: 0,
        })}
      />,
    );
    expect(hiddenHtml).not.toContain('data-focus-badges-layer');
  });

  it('uses yellow/white for home badge and gray palette for away badge', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [
            {
              id: 'p-home',
              team: 'home',
              shirtNo: '10',
              pitchX: 40,
              pitchY: 50,
              screenX: 600,
              screenY: 540,
              depthScale: 1,
              highlightRing: true,
              focusBadgeLabel: 'Palmer',
              opacity: 1,
            },
            {
              id: 'p-away',
              team: 'away',
              shirtNo: '9',
              pitchX: 60,
              pitchY: 50,
              screenX: 1100,
              screenY: 540,
              depthScale: 1,
              highlightRing: true,
              focusBadgeLabel: 'Haaland',
              opacity: 1,
            },
          ],
        })}
      />,
    );

    const homeBadge = html.match(
      /<g data-focus-badge="Palmer"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(homeBadge).not.toBeNull();
    expect(homeBadge?.[0]).toContain('data-focus-badge-team="home"');
    expect(homeBadge?.[1]).toContain('stroke="#FBFF00"');
    expect(homeBadge?.[1]).toContain('fill="#F8FAFC"');

    const awayBadge = html.match(
      /<g data-focus-badge="Haaland"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(awayBadge).not.toBeNull();
    expect(awayBadge?.[0]).toContain('data-focus-badge-team="away"');
    expect(awayBadge?.[1]).toContain('stroke="#CBD5E1"');
    expect(awayBadge?.[1]).toContain('fill="#E2E8F0"');
  });

  it('uses away badge stroke color for away connector line when relocated off top slot', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [
            {
              id: 'away-relocated',
              team: 'away',
              shirtNo: '8',
              pitchX: 50,
              pitchY: 50,
              screenX: 900,
              screenY: 540,
              depthScale: 1,
              highlightRing: true,
              focusBadgeLabel: 'Vitinha',
              opacity: 1,
            },
          ],
          preferredBadgeSlots: new Map([['away-relocated', 'right']]),
        })}
      />,
    );

    const connectorMatch = html.match(
      /<line[^>]*data-focus-badge-connector="away-relocated"[^>]*>/,
    );
    expect(connectorMatch).not.toBeNull();
    expect(connectorMatch?.[0]).toContain('stroke="#CBD5E1"');
  });

  it('replaces SVG blur/drop-shadow filters with lightweight halos for home pin, lofted arrow, and ball', () => {
    const html = renderToStaticMarkup(
      <ProjectedOverlay25D
        palette={BLUE_CHARCOAL_V2_PALETTE}
        frameData={createBaseFrame({
          players: [
            {
              id: 'home-1',
              team: 'home',
              shirtNo: '10',
              pitchX: 40,
              pitchY: 50,
              screenX: 700,
              screenY: 540,
              depthScale: 1,
              highlightRing: false,
              opacity: 1,
            },
            {
              id: 'away-1',
              team: 'away',
              shirtNo: '4',
              pitchX: 60,
              pitchY: 50,
              screenX: 1100,
              screenY: 540,
              depthScale: 1,
              highlightRing: false,
              opacity: 1,
            },
          ],
          loftedArrows: [
            {
              id: 'a-loft-halo',
              d: 'M 700 540 L 900 420 L 1100 540',
              startX: 700,
              startY: 540,
              headX: 1100,
              headY: 540,
              headAngleDeg: 18,
              progress: 0.7,
              opacity: 1,
            },
          ],
          ball: {
            pitchX: 50,
            pitchY: 50,
            screenX: 900,
            screenY: 540,
            depthScale: 1,
            sizeScale: 1,
            loftHeightPx: 40,
            loftNormalized: 0.8,
            spinAngleDeg: 36,
          },
        })}
      />,
    );

    expect(html).not.toContain('feGaussianBlur');
    expect(html).not.toContain('feDropShadow');
    expect(html).not.toContain('home-pin-shadow-25d');
    expect(html).not.toContain('lofted-arrow-glow-25d');
    expect(html).not.toContain('ball-rim-glow-25d');

    expect(html).toContain('url(#ball-rim-halo-25d)');
    expect(html).toContain('data-ball-rim-halo="true"');
    expect(html).toContain('data-lofted-arrow-halo="true"');

    const homePinHaloCount = (html.match(/data-home-pin-halo="true"/g) ?? [])
      .length;
    expect(homePinHaloCount).toBe(1);
  });
});
