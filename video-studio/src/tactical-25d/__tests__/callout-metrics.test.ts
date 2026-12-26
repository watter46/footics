import { describe, expect, it } from 'vitest';
import {
  CALLOUT_CARD_FONT_SIZE,
  CALLOUT_CARD_LINE_HEIGHT,
  computeCalloutCardHalfHeight,
  estimateCalloutCardBox,
  parseCalloutLineSegments,
  stripCalloutEmphasisMarkers,
} from '../callout-metrics';

const CANVAS_WIDTH_4_5 = 1080;
const UI_SCALE_4_5 = 1.0547;

describe('callout-metrics', () => {
  it('scales font size into the 24-28px range for 4:5 portrait canvas', () => {
    const scaledFontSize = CALLOUT_CARD_FONT_SIZE * UI_SCALE_4_5;
    expect(scaledFontSize).toBeGreaterThanOrEqual(24);
    expect(scaledFontSize).toBeLessThanOrEqual(28);
  });

  it('estimates a 16-char Japanese single line within 40%-78% of 1080px width', () => {
    const box = estimateCalloutCardBox(
      ['サイドの数的優位を作り裏へ抜ける'],
      UI_SCALE_4_5,
      CANVAS_WIDTH_4_5,
    );
    const widthRatio = box.widthPx / CANVAS_WIDTH_4_5;
    expect(widthRatio).toBeGreaterThanOrEqual(0.4);
    expect(widthRatio).toBeLessThanOrEqual(0.78);
    expect(box.halfWidthPx).toBeCloseTo(box.widthPx * 0.5, 6);
    expect(box.halfHeightPx).toBeCloseTo(box.heightPx * 0.5, 6);
  });

  it('adds exactly one scaled line height when moving from 1 line to 2 lines', () => {
    const oneLine = estimateCalloutCardBox(
      ['一点目'],
      UI_SCALE_4_5,
      CANVAS_WIDTH_4_5,
    );
    const twoLines = estimateCalloutCardBox(
      ['一点目', '二点目'],
      UI_SCALE_4_5,
      CANVAS_WIDTH_4_5,
    );
    expect(twoLines.heightPx - oneLine.heightPx).toBeCloseTo(
      CALLOUT_CARD_LINE_HEIGHT * UI_SCALE_4_5,
      6,
    );
    expect(computeCalloutCardHalfHeight(2, UI_SCALE_4_5)).toBeCloseTo(
      twoLines.halfHeightPx,
      6,
    );
  });

  it('clamps excessively long lines to 82% of canvas width', () => {
    const box = estimateCalloutCardBox(
      [
        '非常に長い日本語の戦術解説テキストで画面幅上限のテストを行うための文字列です',
      ],
      UI_SCALE_4_5,
      CANVAS_WIDTH_4_5,
    );
    expect(box.widthPx).toBeCloseTo(CANVAS_WIDTH_4_5 * 0.82, 6);
  });

  it('parses emphasis markers into highlighted and plain segments', () => {
    expect(parseCalloutLineSegments('**ラヴィア**が中央で受ける')).toEqual([
      { text: 'ラヴィア', highlighted: true },
      { text: 'が中央で受ける', highlighted: false },
    ]);
    expect(parseCalloutLineSegments('**A**と**B**')).toEqual([
      { text: 'A', highlighted: true },
      { text: 'と', highlighted: false },
      { text: 'B', highlighted: true },
    ]);
    expect(parseCalloutLineSegments('**途中')).toEqual([
      { text: '**途中', highlighted: false },
    ]);
    expect(stripCalloutEmphasisMarkers('**ラヴィア**反転')).toBe(
      'ラヴィア反転',
    );
  });

  it('excludes emphasis markers from card width estimation', () => {
    const withMarkers = estimateCalloutCardBox(
      ['**ラヴィア**反転'],
      1.05,
      CANVAS_WIDTH_4_5,
    );
    const plain = estimateCalloutCardBox(
      ['ラヴィア反転'],
      1.05,
      CANVAS_WIDTH_4_5,
    );
    expect(withMarkers.widthPx).toBe(plain.widthPx);
  });
});
