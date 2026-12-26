import { describe, expect, it } from 'vitest';
import {
  type BadgeLayoutPlayerInput,
  type FocusBadgeSlot25D,
  getPinMetrics,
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

  it('prevents slot jitter via preferredSlots hysteresis', () => {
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

    // When a critical pin obstacle occupies the left slot, hysteresis (-80) does not override weight 1000
    const leftBox = held.get('p1');
    const blocker = makePlayer({
      id: 'blocker',
      screenX: leftBox?.cx ?? 900,
      screenY: (leftBox?.cy ?? 520) + 20,
      isFocused: true,
    });
    const shifted = resolveFocusBadgeLayouts([player, blocker], 1, {
      ...CANVAS,
      preferredSlots,
    });
    expect(shifted.get('p1')?.slot).not.toBe('left');
  });
});
