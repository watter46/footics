import { estimateCalloutCardBox } from './callout-metrics';

export const PIN_BASE_WIDTH = 18;
export const PIN_BASE_HEIGHT = 42;
export const FOCUS_BADGE_FONT_BASE = 19;
export const FOCUS_BADGE_HEIGHT_BASE = 26;
export const FOCUS_BADGE_MIN_WIDTH_BASE = 30;
export const FOCUS_BADGE_PAD_X_BASE = 18;

const FOCUS_BADGE_COLLIDE_PAD_X_BASE = 6;
const FOCUS_BADGE_COLLIDE_PAD_Y_BASE = 4;
const SCREEN_MARGIN_SIDE_BASE = 12;
const SCREEN_MARGIN_TOP_BASE = 24;
const SCREEN_MARGIN_BOTTOM_BASE = 12;
const BALL_OBSTACLE_RADIUS_BASE = 22;
const LOFTED_ARROW_OBSTACLE_RADIUS_BASE = 20;
const SLOT_GAP_BASE = 8;
const CONNECTOR_MIN_LEN_BASE = 8;
const CONNECTOR_MAX_LEN_BASE = 14;
const WEIGHT_CRITICAL = 1000;
const WEIGHT_HIGH = 500;
const WEIGHT_MEDIUM = 120;
const WEIGHT_LEADER_CROSS = 240;
const SCREEN_OVERFLOW_PER_PX = 20;
const BALL_BASE_RADIUS = 8.0;

export type FocusBadgeSlot25D =
  | 'top'
  | 'top_left'
  | 'top_right'
  | 'left'
  | 'right'
  | 'bottom'
  | 'bottom_left'
  | 'bottom_right';

export interface FocusBadgeConnector25D {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface FocusBadgeBox25D {
  readonly playerId: string;
  readonly label: string;
  readonly slot: FocusBadgeSlot25D;
  readonly cx: number;
  readonly cy: number;
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly connector?: FocusBadgeConnector25D;
}

export interface BadgeLayoutPlayerInput {
  readonly id: string;
  readonly screenX: number;
  readonly screenY: number;
  readonly depthScale: number;
  readonly focusLabel?: string;
  readonly isFocused?: boolean;
}

export interface BadgeLayoutBallInput {
  readonly screenX: number;
  readonly screenY: number;
  readonly depthScale: number;
  readonly sizeScale: number;
  readonly loftHeightPx: number;
  readonly landingScreenX?: number;
  readonly landingScreenY?: number;
}

export interface FocusBadgeLayoutOptions25D {
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly ball?: BadgeLayoutBallInput | null;
  readonly loftedArrows?: readonly {
    readonly startX?: number;
    readonly startY?: number;
    readonly headX: number;
    readonly headY: number;
  }[];
  readonly areaZoneCenters?: readonly {
    readonly cx: number;
    readonly cy: number;
    readonly rx: number;
    readonly ry: number;
  }[];
  readonly callouts?: readonly {
    readonly lines: readonly string[];
    readonly screenX: number;
    readonly screenY: number;
    readonly slideUpOffsetPx: number;
  }[];
  readonly calloutLeaders?: readonly {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  }[];
  readonly preferredSlots?: ReadonlyMap<string, FocusBadgeSlot25D>;
}

export interface PinMetrics {
  readonly pinScale: number;
  readonly w: number;
  readonly h: number;
  readonly headR: number;
  readonly headCy: number;
}

interface ObstacleRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly weight: number;
}

interface SlotSpec {
  readonly slot: FocusBadgeSlot25D;
  readonly bias: number;
}

const SLOT_SPECS: readonly SlotSpec[] = [
  { slot: 'top', bias: 0 },
  { slot: 'top_left', bias: 10 },
  { slot: 'top_right', bias: 10 },
  { slot: 'left', bias: 20 },
  { slot: 'right', bias: 20 },
  { slot: 'bottom', bias: 30 },
  { slot: 'bottom_left', bias: 30 },
  { slot: 'bottom_right', bias: 30 },
];

export function getPinMetrics(
  player: Pick<BadgeLayoutPlayerInput, 'depthScale'>,
  uiScale: number,
): PinMetrics {
  const pinScale = player.depthScale * 0.95 * uiScale;
  const w = PIN_BASE_WIDTH * pinScale;
  const h = PIN_BASE_HEIGHT * pinScale;
  const headR = w * 0.31;
  const headCy = -h + headR + 1.2 * pinScale;
  return { pinScale, w, h, headR, headCy };
}

function estimateBadgeWidth(label: string, uiScale: number): number {
  const charCount = [...label].length;
  const contentWidth = charCount * FOCUS_BADGE_FONT_BASE * 0.85 * uiScale;
  const minWidth = FOCUS_BADGE_MIN_WIDTH_BASE * uiScale;
  const padX = FOCUS_BADGE_PAD_X_BASE * uiScale;
  return Math.max(minWidth, contentWidth + padX);
}

function makePinObstacle(
  player: BadgeLayoutPlayerInput,
  uiScale: number,
  weight: number,
): ObstacleRect {
  const { w, h } = getPinMetrics(player, uiScale);
  return {
    left: player.screenX - w * 0.65,
    right: player.screenX + w * 0.65,
    top: player.screenY - h - 2 * uiScale,
    bottom: player.screenY + 4 * uiScale,
    weight,
  };
}

function makeCircleObstacle(
  cx: number,
  cy: number,
  radius: number,
  weight: number,
): ObstacleRect {
  return {
    left: cx - radius,
    right: cx + radius,
    top: cy - radius,
    bottom: cy + radius,
    weight,
  };
}

function computeCandidateCenter(
  slot: FocusBadgeSlot25D,
  player: BadgeLayoutPlayerInput,
  pin: PinMetrics,
  badgeW: number,
  badgeH: number,
  uiScale: number,
): { cx: number; cy: number } {
  const gap = SLOT_GAP_BASE * uiScale;
  const pinLeft = player.screenX - pin.w * 0.65;
  const pinRight = player.screenX + pin.w * 0.65;
  const pinTop = player.screenY - pin.h - 2 * uiScale;
  const pinBottom = player.screenY + 4 * uiScale;
  const pinMidY = player.screenY - pin.h * 0.5;
  const halfW = badgeW * 0.5;
  const halfH = badgeH * 0.5;

  switch (slot) {
    case 'top':
      return { cx: player.screenX, cy: pinTop - gap - halfH };
    case 'top_left':
      return {
        cx: pinLeft - gap - halfW,
        cy: pinTop - gap * 0.5 - halfH * 0.5,
      };
    case 'top_right':
      return {
        cx: pinRight + gap + halfW,
        cy: pinTop - gap * 0.5 - halfH * 0.5,
      };
    case 'left':
      return { cx: pinLeft - gap - halfW, cy: pinMidY };
    case 'right':
      return { cx: pinRight + gap + halfW, cy: pinMidY };
    case 'bottom':
      return { cx: player.screenX, cy: pinBottom + gap + halfH };
    case 'bottom_left':
      return {
        cx: pinLeft - gap - halfW,
        cy: pinBottom + gap * 0.5 + halfH * 0.5,
      };
    case 'bottom_right':
      return {
        cx: pinRight + gap + halfW,
        cy: pinBottom + gap * 0.5 + halfH * 0.5,
      };
  }
}

function computeOverlapArea(
  leftA: number,
  rightA: number,
  topA: number,
  bottomA: number,
  b: ObstacleRect,
): number {
  const ox = Math.max(0, Math.min(rightA, b.right) - Math.max(leftA, b.left));
  const oy = Math.max(0, Math.min(bottomA, b.bottom) - Math.max(topA, b.top));
  return ox * oy;
}

function computeScreenOverflow(
  left: number,
  right: number,
  top: number,
  bottom: number,
  options: FocusBadgeLayoutOptions25D,
  uiScale: number,
): number {
  const sideMargin = SCREEN_MARGIN_SIDE_BASE * uiScale;
  const topMargin = SCREEN_MARGIN_TOP_BASE * uiScale;
  const bottomMargin = SCREEN_MARGIN_BOTTOM_BASE * uiScale;

  const ovLeft = Math.max(0, sideMargin - left);
  const ovRight = Math.max(0, right - (options.canvasWidth - sideMargin));
  const ovTop = Math.max(0, topMargin - top);
  const ovBottom = Math.max(0, bottom - (options.canvasHeight - bottomMargin));
  return ovLeft + ovRight + ovTop + ovBottom;
}

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function buildConnector(
  box: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  },
  player: BadgeLayoutPlayerInput,
  pin: PinMetrics,
  uiScale: number,
): FocusBadgeConnector25D {
  const pinCenterX = player.screenX;
  const pinCenterY = player.screenY - pin.h * 0.5;
  const x1 = clampValue(pinCenterX, box.left, box.right);
  const y1 = clampValue(pinCenterY, box.top, box.bottom);
  const dx = pinCenterX - x1;
  const dy = pinCenterY - y1;
  const dist = Math.hypot(dx, dy);
  const minLen = CONNECTOR_MIN_LEN_BASE * uiScale;
  const maxLen = CONNECTOR_MAX_LEN_BASE * uiScale;
  const pinClearance = pin.w * 0.45;
  const length = clampValue(dist - pinClearance, minLen, maxLen);

  if (dist <= 0.001) {
    return { x1, y1, x2: x1, y2: y1 + minLen };
  }

  const ux = dx / dist;
  const uy = dy / dist;
  return {
    x1,
    y1,
    x2: x1 + ux * length,
    y2: y1 + uy * length,
  };
}

function buildStaticObstacles(
  players: readonly BadgeLayoutPlayerInput[],
  uiScale: number,
  options: FocusBadgeLayoutOptions25D,
): ObstacleRect[] {
  const obstacles: ObstacleRect[] = [];

  for (const player of players) {
    const isFocused = Boolean(player.isFocused || player.focusLabel);
    obstacles.push(
      makePinObstacle(
        player,
        uiScale,
        isFocused ? WEIGHT_CRITICAL : WEIGHT_MEDIUM,
      ),
    );
  }

  if (options.ball) {
    const ball = options.ball;
    const ballR = BALL_BASE_RADIUS * ball.depthScale * ball.sizeScale * uiScale;
    const obstacleR = BALL_OBSTACLE_RADIUS_BASE * uiScale;
    const ballCy = ball.screenY - ballR * 0.6 - ball.loftHeightPx;
    obstacles.push(
      makeCircleObstacle(ball.screenX, ballCy, obstacleR, WEIGHT_CRITICAL),
    );
    obstacles.push(
      makeCircleObstacle(
        ball.screenX,
        ball.screenY,
        obstacleR,
        WEIGHT_CRITICAL,
      ),
    );
    if (
      ball.landingScreenX !== undefined &&
      ball.landingScreenY !== undefined
    ) {
      obstacles.push(
        makeCircleObstacle(
          ball.landingScreenX,
          ball.landingScreenY,
          obstacleR,
          WEIGHT_CRITICAL,
        ),
      );
    }
  }

  if (options.loftedArrows) {
    const arrowR = LOFTED_ARROW_OBSTACLE_RADIUS_BASE * uiScale;
    for (const arrow of options.loftedArrows) {
      if (arrow.startX !== undefined && arrow.startY !== undefined) {
        obstacles.push(
          makeCircleObstacle(arrow.startX, arrow.startY, arrowR, WEIGHT_HIGH),
        );
      }
      obstacles.push(
        makeCircleObstacle(arrow.headX, arrow.headY, arrowR, WEIGHT_CRITICAL),
      );
    }
  }

  if (options.callouts) {
    for (const callout of options.callouts) {
      const card = estimateCalloutCardBox(
        callout.lines,
        uiScale,
        options.canvasWidth,
      );
      const cy = callout.screenY + callout.slideUpOffsetPx;
      obstacles.push({
        left: callout.screenX - card.halfWidthPx,
        right: callout.screenX + card.halfWidthPx,
        top: cy - card.halfHeightPx,
        bottom: cy + card.halfHeightPx,
        weight: WEIGHT_HIGH,
      });
    }
  }

  if (options.areaZoneCenters) {
    for (const zone of options.areaZoneCenters) {
      const halfRx = zone.rx * 0.5;
      const halfRy = zone.ry * 0.5;
      obstacles.push({
        left: zone.cx - halfRx,
        right: zone.cx + halfRx,
        top: zone.cy - halfRy,
        bottom: zone.cy + halfRy,
        weight: WEIGHT_HIGH,
      });
    }
  }

  return obstacles;
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  left: number,
  right: number,
  top: number,
  bottom: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  return (
    clip(-dx, x1 - left) &&
    clip(dx, right - x1) &&
    clip(-dy, y1 - top) &&
    clip(dy, bottom - y1)
  );
}

export function resolveCalloutLeaderEndpoint(params: {
  readonly startX: number;
  readonly startY: number;
  readonly targetScreenX: number;
  readonly targetScreenY: number;
  readonly targetPlayer?: Pick<
    BadgeLayoutPlayerInput,
    'screenX' | 'screenY' | 'depthScale'
  >;
  readonly uiScale: number;
}): { readonly x: number; readonly y: number } {
  const {
    startX,
    startY,
    targetScreenX,
    targetScreenY,
    targetPlayer,
    uiScale,
  } = params;
  if (!targetPlayer) {
    return { x: targetScreenX, y: targetScreenY };
  }
  const { w, h } = getPinMetrics(targetPlayer, uiScale);
  const cx = targetPlayer.screenX;
  const cy = targetPlayer.screenY - h * 0.52;
  const rx = w * 0.5 * 1.35;
  const ry = h * 0.62;
  const vx = startX - cx;
  const vy = startY - cy;
  const norm = Math.hypot(vx / rx, vy / ry);
  if (norm <= 1) {
    return { x: cx, y: cy - ry };
  }
  return { x: cx + vx / norm, y: cy + vy / norm };
}

export function resolveFocusBadgeLayouts(
  players: readonly BadgeLayoutPlayerInput[],
  uiScale: number,
  options: FocusBadgeLayoutOptions25D,
): ReadonlyMap<string, FocusBadgeBox25D> {
  const focusPlayers = players.filter(
    (p): p is BadgeLayoutPlayerInput & { readonly focusLabel: string } =>
      typeof p.focusLabel === 'string' && p.focusLabel.length > 0,
  );
  if (focusPlayers.length === 0) {
    return new Map();
  }

  const staticObstacles = buildStaticObstacles(players, uiScale, options);
  const placedObstacles: ObstacleRect[] = [];
  const result = new Map<string, FocusBadgeBox25D>();

  const badgeH = FOCUS_BADGE_HEIGHT_BASE * uiScale;
  const collidePadX = FOCUS_BADGE_COLLIDE_PAD_X_BASE * uiScale;
  const collidePadY = FOCUS_BADGE_COLLIDE_PAD_Y_BASE * uiScale;

  // Back-to-front (smaller screenY first) for deterministic placement order
  const sortedPlayers = [...focusPlayers].sort(
    (a, b) => a.screenY - b.screenY || a.screenX - b.screenX,
  );

  for (const player of sortedPlayers) {
    const pin = getPinMetrics(player, uiScale);
    const badgeW = estimateBadgeWidth(player.focusLabel, uiScale);
    const badgeArea = Math.max(1, badgeW * badgeH);
    const preferredSlot = options.preferredSlots?.get(player.id);

    let bestSlot: FocusBadgeSlot25D = 'top';
    let bestCx = player.screenX;
    let bestCy = player.screenY;
    let bestBadgeOverlapArea = Number.POSITIVE_INFINITY;
    let bestStaticCost = Number.POSITIVE_INFINITY;
    let locked = false;

    if (preferredSlot) {
      const { cx, cy } = computeCandidateCenter(
        preferredSlot,
        player,
        pin,
        badgeW,
        badgeH,
        uiScale,
      );
      const left = cx - badgeW * 0.5;
      const right = cx + badgeW * 0.5;
      const top = cy - badgeH * 0.5;
      const bottom = cy + badgeH * 0.5;
      const overflowPx = computeScreenOverflow(
        left,
        right,
        top,
        bottom,
        options,
        uiScale,
      );
      let badgeOverlapArea = 0;
      for (const obs of placedObstacles) {
        badgeOverlapArea += computeOverlapArea(left, right, top, bottom, obs);
      }
      if (overflowPx === 0 && badgeOverlapArea === 0) {
        bestSlot = preferredSlot;
        bestCx = cx;
        bestCy = cy;
        locked = true;
      }
    }

    if (!locked) {
      for (const spec of SLOT_SPECS) {
        const { cx, cy } = computeCandidateCenter(
          spec.slot,
          player,
          pin,
          badgeW,
          badgeH,
          uiScale,
        );
        const left = cx - badgeW * 0.5;
        const right = cx + badgeW * 0.5;
        const top = cy - badgeH * 0.5;
        const bottom = cy + badgeH * 0.5;

        let staticCost = spec.bias;

        const overflowPx = computeScreenOverflow(
          left,
          right,
          top,
          bottom,
          options,
          uiScale,
        );
        if (overflowPx > 0) {
          staticCost += WEIGHT_HIGH + overflowPx * SCREEN_OVERFLOW_PER_PX;
        }

        for (const obs of staticObstacles) {
          const area = computeOverlapArea(left, right, top, bottom, obs);
          if (area > 0) {
            staticCost += obs.weight * (1 + 0.5 * (area / badgeArea));
          }
        }

        if (options.calloutLeaders) {
          for (const leader of options.calloutLeaders) {
            if (
              segmentIntersectsRect(
                leader.x1,
                leader.y1,
                leader.x2,
                leader.y2,
                left,
                right,
                top,
                bottom,
              )
            ) {
              staticCost += WEIGHT_LEADER_CROSS;
            }
          }
        }

        let badgeOverlapArea = 0;
        for (const obs of placedObstacles) {
          badgeOverlapArea += computeOverlapArea(left, right, top, bottom, obs);
        }

        const overlapDiff = badgeOverlapArea - bestBadgeOverlapArea;
        const isBetter =
          overlapDiff < -1e-6 ||
          (Math.abs(overlapDiff) <= 1e-6 && staticCost < bestStaticCost);

        if (isBetter) {
          bestBadgeOverlapArea = badgeOverlapArea;
          bestStaticCost = staticCost;
          bestSlot = spec.slot;
          bestCx = cx;
          bestCy = cy;
        }
      }
    }

    const left = bestCx - badgeW * 0.5;
    const right = bestCx + badgeW * 0.5;
    const top = bestCy - badgeH * 0.5;
    const bottom = bestCy + badgeH * 0.5;

    const connector =
      bestSlot === 'top'
        ? undefined
        : buildConnector({ left, right, top, bottom }, player, pin, uiScale);

    result.set(player.id, {
      playerId: player.id,
      label: player.focusLabel,
      slot: bestSlot,
      cx: bestCx,
      cy: bestCy,
      width: badgeW,
      height: badgeH,
      top,
      bottom,
      left,
      right,
      ...(connector ? { connector } : {}),
    });

    placedObstacles.push({
      left: left - collidePadX,
      right: right + collidePadX,
      top: top - collidePadY,
      bottom: bottom + collidePadY,
      weight: WEIGHT_HIGH,
    });
  }

  return result;
}
