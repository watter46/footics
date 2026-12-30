import { estimateCalloutCardBox } from '../callout-metrics';
import {
  BALL_BASE_RADIUS,
  BALL_OBSTACLE_RADIUS_BASE,
  type BadgeLayoutPlayerInput,
  CONNECTOR_MAX_LEN_BASE,
  CONNECTOR_MIN_LEN_BASE,
  type FocusBadgeConnector25D,
  type FocusBadgeLayoutOptions25D,
  getPinMetrics,
  LOFTED_ARROW_OBSTACLE_RADIUS_BASE,
  type ObstacleRect,
  type PinMetrics,
  SCREEN_MARGIN_BOTTOM_BASE,
  SCREEN_MARGIN_SIDE_BASE,
  SCREEN_MARGIN_TOP_BASE,
  WEIGHT_CRITICAL,
  WEIGHT_HIGH,
  WEIGHT_MEDIUM,
} from './badge-layout-types';

export function makePinObstacle(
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

export function makeCircleObstacle(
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

export function computeOverlapArea(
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

export function computeScreenOverflow(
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

export function buildConnector(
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

export function buildStaticObstacles(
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

export function segmentIntersectsRect(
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
