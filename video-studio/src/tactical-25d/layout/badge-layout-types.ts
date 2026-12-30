export const PIN_BASE_WIDTH = 18;
export const PIN_BASE_HEIGHT = 42;
export const FOCUS_BADGE_FONT_BASE = 19;
export const FOCUS_BADGE_HEIGHT_BASE = 26;
export const FOCUS_BADGE_MIN_WIDTH_BASE = 30;
export const FOCUS_BADGE_PAD_X_BASE = 18;

export const FOCUS_BADGE_COLLIDE_PAD_X_BASE = 6;
export const FOCUS_BADGE_COLLIDE_PAD_Y_BASE = 4;
export const SCREEN_MARGIN_SIDE_BASE = 12;
export const SCREEN_MARGIN_TOP_BASE = 24;
export const SCREEN_MARGIN_BOTTOM_BASE = 12;
export const BALL_OBSTACLE_RADIUS_BASE = 22;
export const LOFTED_ARROW_OBSTACLE_RADIUS_BASE = 20;
export const SLOT_GAP_BASE = 8;
export const CONNECTOR_MIN_LEN_BASE = 8;
export const CONNECTOR_MAX_LEN_BASE = 14;
export const WEIGHT_CRITICAL = 1000;
export const WEIGHT_HIGH = 500;
export const WEIGHT_MEDIUM = 120;
export const WEIGHT_LEADER_CROSS = 240;
export const SCREEN_OVERFLOW_PER_PX = 20;
export const BALL_BASE_RADIUS = 8.0;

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

export interface ObstacleRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly weight: number;
}

export interface SlotSpec {
  readonly slot: FocusBadgeSlot25D;
  readonly bias: number;
}

export const SLOT_SPECS: readonly SlotSpec[] = [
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

export function estimateBadgeWidth(label: string, uiScale: number): number {
  const charCount = [...label].length;
  const contentWidth = charCount * FOCUS_BADGE_FONT_BASE * 0.85 * uiScale;
  const minWidth = FOCUS_BADGE_MIN_WIDTH_BASE * uiScale;
  const padX = FOCUS_BADGE_PAD_X_BASE * uiScale;
  return Math.max(minWidth, contentWidth + padX);
}
