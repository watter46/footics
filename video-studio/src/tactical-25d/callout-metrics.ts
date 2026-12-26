export const CALLOUT_CARD_FONT_SIZE = 25;
export const CALLOUT_CARD_LINE_HEIGHT = 34;
export const CALLOUT_CARD_PADDING_X = 24;
export const CALLOUT_CARD_PADDING_Y = 14;
export const CALLOUT_CARD_BORDER_RADIUS = 14;
export const CALLOUT_CARD_BORDER_WIDTH = 2;
export const CALLOUT_LEADER_STROKE_WIDTH = 2.2;

export const CALLOUT_CARD_MAX_WIDTH_RATIO = 0.82;

export interface EstimatedCalloutCardBox {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly halfWidthPx: number;
  readonly halfHeightPx: number;
}

export function measureLineEmWidth(line: string): number {
  let widthEm = 0;
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0;
    const isHalfWidth = code <= 0x7f || (code >= 0xff61 && code <= 0xff9f);
    widthEm += isHalfWidth ? 0.58 : 1.0;
  }
  return widthEm;
}

export function computeCalloutCardHalfHeight(
  lineCount: number,
  uiScale: number,
): number {
  const safeLines = Math.max(1, lineCount);
  const totalHeight =
    (safeLines * CALLOUT_CARD_LINE_HEIGHT +
      CALLOUT_CARD_PADDING_Y * 2 +
      CALLOUT_CARD_BORDER_WIDTH * 2) *
    uiScale;
  return totalHeight * 0.5;
}

export function estimateCalloutCardBox(
  lines: readonly string[],
  uiScale: number,
  canvasWidth: number,
): EstimatedCalloutCardBox {
  const maxLineEm = lines.reduce(
    (max, line) => Math.max(max, measureLineEmWidth(line)),
    0,
  );
  const rawWidthPx =
    maxLineEm * CALLOUT_CARD_FONT_SIZE * uiScale +
    CALLOUT_CARD_PADDING_X * 2 * uiScale +
    CALLOUT_CARD_BORDER_WIDTH * 2 * uiScale;
  const maxWidthPx = canvasWidth * CALLOUT_CARD_MAX_WIDTH_RATIO;
  const widthPx = Math.min(rawWidthPx, maxWidthPx);
  const halfHeightPx = computeCalloutCardHalfHeight(lines.length, uiScale);
  const heightPx = halfHeightPx * 2;

  return {
    widthPx,
    heightPx,
    halfWidthPx: widthPx * 0.5,
    halfHeightPx,
  };
}
