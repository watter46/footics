import {
  type BadgeLayoutPlayerInput,
  estimateBadgeWidth,
  FOCUS_BADGE_COLLIDE_PAD_X_BASE,
  FOCUS_BADGE_COLLIDE_PAD_Y_BASE,
  FOCUS_BADGE_HEIGHT_BASE,
  type FocusBadgeBox25D,
  type FocusBadgeLayoutOptions25D,
  type FocusBadgeSlot25D,
  getPinMetrics,
  type ObstacleRect,
  type PinMetrics,
  SCREEN_OVERFLOW_PER_PX,
  SLOT_GAP_BASE,
  SLOT_SPECS,
  WEIGHT_HIGH,
  WEIGHT_LEADER_CROSS,
} from './badge-layout-types';
import {
  buildConnector,
  buildStaticObstacles,
  computeOverlapArea,
  computeScreenOverflow,
  segmentIntersectsRect,
} from './badge-obstacles';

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
