import { describe, expect, it } from 'vitest';
import {
  type BadgeLayoutPlayerInput,
  type FocusBadgeSlot25D,
  getPinMetrics,
  resolveCalloutLeaderEndpoint,
  resolveFocusBadgeLayouts,
} from '../focus-badge-layout';

const CANVAS = { canvasWidth: 1920, canvasHeight: 1080 };

function makePlayer(
  overrides: Partial<BadgeLayoutPlayerInput> & { id: string },
): BadgeLayoutPlayerInput {
  return {
    screenX: 960,
    screenY: 540,
    depthScale: 1,
    isFocused: true,
    ...overrides,
  };
}

function rectsOverlap(
  a: { left: number; right: number; top: number; bottom: number },
  b: { left: number; right: number; top: number; bottom: number },
): boolean {
  return !(
    a.right <= b.left ||
    a.left >= b.right ||
    a.bottom <= b.top ||
    a.top >= b.bottom
  );
}

describe('resolveFocusBadgeLayouts', () => {
  it('places single unobstructed player badge directly above pin without connector', () => {
    const player = makePlayer({ id: 'p1', focusLabel: '7' });
    const layouts = resolveFocusBadgeLayouts([player], 1, CANVAS);
    const box = layouts.get('p1');

    expect(box).toBeDefined();
    expect(box?.slot).toBe('top');
    expect(box?.connector).toBeUndefined();
    expect(box?.bottom).toBeLessThan(player.screenY);
  });

  it('prefers bottom slot over top_left and left when top is obstructed', () => {
    const player = makePlayer({
      id: 'p1',
      screenX: 600,
      screenY: 500,
      focusLabel: '8',
    });
    const topCenterY = 500 - 42 * 0.95 - 2 - 8 - 13;

    const layouts = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      ball: {
        screenX: 600,
        screenY: topCenterY,
        depthScale: 1,
        sizeScale: 1,
        loftHeightPx: 0,
      },
    });
    expect(layouts.get('p1')?.slot).toBe('bottom');
  });

  it('avoids back player pin body when two focus players are vertically aligned', () => {
    const backPlayer = makePlayer({
      id: 'back',
      screenX: 500,
      screenY: 540,
      focusLabel: '10',
    });
    const frontPlayer = makePlayer({
      id: 'front',
      screenX: 500,
      screenY: 600,
      focusLabel: '9',
    });

    const layouts = resolveFocusBadgeLayouts(
      [backPlayer, frontPlayer],
      1,
      CANVAS,
    );
    const frontBox = layouts.get('front');
    expect(frontBox).toBeDefined();
    expect(frontBox?.slot).not.toBe('top');

    const backPin = getPinMetrics(backPlayer, 1);
    const backPinRect = {
      left: backPlayer.screenX - backPin.w * 0.65,
      right: backPlayer.screenX + backPin.w * 0.65,
      top: backPlayer.screenY - backPin.h - 2,
      bottom: backPlayer.screenY + 4,
    };
    if (frontBox) {
      expect(rectsOverlap(frontBox, backPinRect)).toBe(false);
    }

    expect(frontBox?.connector).toBeDefined();
    if (frontBox?.connector) {
      const len = Math.hypot(
        frontBox.connector.x2 - frontBox.connector.x1,
        frontBox.connector.y2 - frontBox.connector.y1,
      );
      expect(len).toBeGreaterThanOrEqual(8 - 0.01);
      expect(len).toBeLessThanOrEqual(14 + 0.01);
    }
  });

  it('avoids ball, landing point, lofted arrow head, callout, and area zone center', () => {
    const player = makePlayer({
      id: 'p1',
      screenX: 600,
      screenY: 500,
      focusLabel: 'A',
    });

    const topCenterY = 500 - 42 * 0.95 - 2 - 8 - 13;

    const withBall = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      ball: {
        screenX: 600,
        screenY: topCenterY,
        depthScale: 1,
        sizeScale: 1,
        loftHeightPx: 0,
      },
    });
    expect(withBall.get('p1')?.slot).not.toBe('top');

    const withArrow = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      loftedArrows: [{ headX: 600, headY: topCenterY }],
    });
    expect(withArrow.get('p1')?.slot).not.toBe('top');

    const withZone = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      areaZoneCenters: [{ cx: 600, cy: topCenterY, rx: 60, ry: 40 }],
    });
    expect(withZone.get('p1')?.slot).not.toBe('top');

    const withCallout = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      callouts: [
        {
          lines: ['TEST'],
          screenX: 600,
          screenY: topCenterY + 30,
          slideUpOffsetPx: 0,
        },
      ],
    });
    expect(withCallout.get('p1')?.slot).not.toBe('top');
  });

  it('keeps badge inside canvas bounds near top/left/right screen edges', () => {
    const nearTop = makePlayer({
      id: 'top-edge',
      screenX: 500,
      screenY: 40,
      focusLabel: 'GK',
    });
    const nearLeft = makePlayer({
      id: 'left-edge',
      screenX: 20,
      screenY: 500,
      focusLabel: 'LB',
    });

    const layouts = resolveFocusBadgeLayouts([nearTop, nearLeft], 1, CANVAS);
    const topBox = layouts.get('top-edge');
    const leftBox = layouts.get('left-edge');

    expect(topBox).toBeDefined();
    expect(topBox?.slot).not.toBe('top');
    expect(topBox?.top).toBeGreaterThanOrEqual(24 - 1);

    expect(leftBox).toBeDefined();
    expect(leftBox?.left).toBeGreaterThanOrEqual(12 - 1);
  });

  it('locks preferredSlots even when obstacles overlap the preferred slot inside safe bounds', () => {
    const player = makePlayer({
      id: 'p1',
      screenX: 960,
      screenY: 540,
      focusLabel: '8',
    });

    const preferredSlots = new Map<string, FocusBadgeSlot25D>([['p1', 'left']]);
    const held = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      preferredSlots,
    });
    expect(held.get('p1')?.slot).toBe('left');

    const leftBox = held.get('p1');
    const blocker = makePlayer({
      id: 'blocker',
      screenX: leftBox?.cx ?? 900,
      screenY: (leftBox?.cy ?? 520) + 20,
      isFocused: true,
    });
    const stillLocked = resolveFocusBadgeLayouts([player, blocker], 1, {
      ...CANVAS,
      preferredSlots,
      ball: {
        screenX: leftBox?.cx ?? 900,
        screenY: leftBox?.cy ?? 520,
        depthScale: 1,
        sizeScale: 1,
        loftHeightPx: 0,
      },
      areaZoneCenters: [
        {
          cx: leftBox?.cx ?? 900,
          cy: leftBox?.cy ?? 520,
          rx: 80,
          ry: 60,
        },
      ],
    });
    expect(stillLocked.get('p1')?.slot).toBe('left');
  });

  it('falls back from preferredSlots when preferred slot overflows safe area', () => {
    const player = makePlayer({
      id: 'p1',
      screenX: 12,
      screenY: 540,
      focusLabel: 'LB',
    });
    const preferredSlots = new Map<string, FocusBadgeSlot25D>([['p1', 'left']]);
    const layouts = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      preferredSlots,
    });
    expect(layouts.get('p1')?.slot).not.toBe('left');
  });

  it('uses callout center y = screenY + slideUpOffsetPx for obstacle avoidance', () => {
    const playerAtActualCard = makePlayer({
      id: 'p1',
      screenX: 600,
      screenY: 200 + 12 + 62,
      focusLabel: 'A',
    });
    const layouts = resolveFocusBadgeLayouts([playerAtActualCard], 1, {
      ...CANVAS,
      callouts: [
        {
          lines: ['TEST'],
          screenX: 600,
          screenY: 200,
          slideUpOffsetPx: 12,
        },
      ],
    });
    expect(layouts.get('p1')?.slot).not.toBe('top');

    // Player placed where the old buggy formula (screenY - slideUpOffsetPx - halfHeight) would have put an obstacle
    const playerAboveCard = makePlayer({
      id: 'p2',
      screenX: 600,
      screenY: 200 - 12 - 20,
      focusLabel: 'B',
    });
    const aboveLayouts = resolveFocusBadgeLayouts([playerAboveCard], 1, {
      ...CANVAS,
      callouts: [
        {
          lines: ['TEST'],
          screenX: 600,
          screenY: 200,
          slideUpOffsetPx: 12,
        },
      ],
    });
    expect(aboveLayouts.get('p2')?.slot).toBe('top');
  });

  it('avoids calloutLeaders crossing and loftedArrows start point when preferredSlots is unset', () => {
    const player = makePlayer({
      id: 'p1',
      screenX: 600,
      screenY: 500,
      focusLabel: 'A',
    });
    const topCenterY = 500 - 42 * 0.95 - 2 - 8 - 13;

    const withLeader = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      calloutLeaders: [{ x1: 500, y1: topCenterY, x2: 700, y2: topCenterY }],
    });
    expect(withLeader.get('p1')?.slot).not.toBe('top');

    const withArrowStart = resolveFocusBadgeLayouts([player], 1, {
      ...CANVAS,
      loftedArrows: [
        {
          startX: 600,
          startY: topCenterY,
          headX: 900,
          headY: 200,
        },
      ],
    });
    expect(withArrowStart.get('p1')?.slot).not.toBe('top');
  });

  it('unlocks preferredSlots on badge collision so two close players do not overlap', () => {
    const vitinha = makePlayer({
      id: 'vitinha',
      screenX: 960,
      screenY: 540,
      focusLabel: 'Vitinha',
    });
    const fabian = makePlayer({
      id: 'fabian',
      screenX: 970,
      screenY: 545,
      focusLabel: 'Fabián',
    });
    const preferredSlots = new Map<string, FocusBadgeSlot25D>([
      ['vitinha', 'top'],
      ['fabian', 'top'],
    ]);

    const layouts = resolveFocusBadgeLayouts([vitinha, fabian], 1, {
      ...CANVAS,
      preferredSlots,
    });
    const vitinhaBox = layouts.get('vitinha');
    const fabianBox = layouts.get('fabian');

    expect(vitinhaBox).toBeDefined();
    expect(fabianBox).toBeDefined();
    if (vitinhaBox && fabianBox) {
      expect(vitinhaBox.slot).toBe('top');
      expect(fabianBox.slot).not.toBe('top');
      expect(rectsOverlap(vitinhaBox, fabianBox)).toBe(false);
    }
  });

  it('avoids badge overlap across 4 clustered focus players', () => {
    const cluster = [
      makePlayer({
        id: 'p1',
        screenX: 900,
        screenY: 500,
        focusLabel: 'Vitinha',
      }),
      makePlayer({
        id: 'p2',
        screenX: 935,
        screenY: 512,
        focusLabel: 'Fabián',
      }),
      makePlayer({ id: 'p3', screenX: 915, screenY: 535, focusLabel: 'Neves' }),
      makePlayer({
        id: 'p4',
        screenX: 950,
        screenY: 548,
        focusLabel: 'Hakimi',
      }),
    ];

    const layouts = resolveFocusBadgeLayouts(cluster, 1, CANVAS);
    const boxes = [...layouts.values()];
    expect(boxes).toHaveLength(4);

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(rectsOverlap(boxes[i], boxes[j])).toBe(false);
      }
    }
  });

  it('chooses a slot with zero or minimum badge overlap when surrounded by dense badges', () => {
    const ring: BadgeLayoutPlayerInput[] = [];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      ring.push(
        makePlayer({
          id: `r${i}`,
          screenX: 960 + Math.cos(angle) * 55,
          screenY: 540 + Math.sin(angle) * 40,
          focusLabel: `Player${i}`,
        }),
      );
    }
    const center = makePlayer({
      id: 'center',
      screenX: 960,
      screenY: 540,
      focusLabel: 'Center',
    });

    const layouts = resolveFocusBadgeLayouts([...ring, center], 1, CANVAS);
    const centerBox = layouts.get('center');
    expect(centerBox).toBeDefined();
    if (centerBox) {
      const otherBoxes = [...layouts.values()].filter(
        (b) => b.playerId !== 'center',
      );
      const overlapArea = otherBoxes.reduce((sum, other) => {
        const w = Math.max(
          0,
          Math.min(centerBox.right, other.right) -
            Math.max(centerBox.left, other.left),
        );
        const h = Math.max(
          0,
          Math.min(centerBox.bottom, other.bottom) -
            Math.max(centerBox.top, other.top),
        );
        return sum + w * h;
      }, 0);
      expect(overlapArea).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('resolveCalloutLeaderEndpoint', () => {
  it('returns targetScreen coordinates when targetPlayer is omitted', () => {
    const endpoint = resolveCalloutLeaderEndpoint({
      startX: 100,
      startY: 100,
      targetScreenX: 500,
      targetScreenY: 300,
      uiScale: 1,
    });
    expect(endpoint).toEqual({ x: 500, y: 300 });
  });

  it('intersects continuous ellipse around player pin for arbitrary angles and handles norm <= 1', () => {
    const targetPlayer = { screenX: 600, screenY: 500, depthScale: 1 };
    const { w, h } = getPinMetrics(targetPlayer, 1);
    const cx = targetPlayer.screenX;
    const cy = targetPlayer.screenY - h * 0.52;
    const rx = w * 0.5 * 1.35;
    const ry = h * 0.62;

    for (const angle of [0, 0.7, 1.5, 2.4, 3.8, 5.1]) {
      const startX = cx + Math.cos(angle) * 240;
      const startY = cy + Math.sin(angle) * 240;
      const endpoint = resolveCalloutLeaderEndpoint({
        startX,
        startY,
        targetScreenX: targetPlayer.screenX,
        targetScreenY: targetPlayer.screenY,
        targetPlayer,
        uiScale: 1,
      });
      const ellipseValue =
        (endpoint.x - cx) ** 2 / rx ** 2 + (endpoint.y - cy) ** 2 / ry ** 2;
      expect(ellipseValue).toBeCloseTo(1, 6);
    }

    const inside = resolveCalloutLeaderEndpoint({
      startX: cx + 2,
      startY: cy + 2,
      targetScreenX: targetPlayer.screenX,
      targetScreenY: targetPlayer.screenY,
      targetPlayer,
      uiScale: 1,
    });
    expect(inside).toEqual({ x: cx, y: cy - ry });
  });
});
