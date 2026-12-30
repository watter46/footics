import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BeatProgressBar25D } from '../../TacticalBoard25DComposition';
import { CalloutCards25D } from '../components/callout-cards-25d';
import { BLUE_CHARCOAL_V2_PALETTE } from '../palette';
import type { ResolvedCallout25D } from '../timeline-25d';

function createCallout(
  overrides: Partial<ResolvedCallout25D> = {},
): ResolvedCallout25D {
  return {
    id: 'c1',
    phase: 'structure',
    lines: ['**ラヴィア**が中央で受ける'],
    screenX: 540,
    screenY: 220,
    targetScreenX: 540,
    targetScreenY: 500,
    targetRing: false,
    opacity: 1,
    slideUpOffsetPx: 0,
    ...overrides,
  };
}

describe('CalloutCards25D emphasis and accent bar', () => {
  it('renders structure emphasis span in #38BDF8 with accent bar and strips ** markers', () => {
    const html = renderToStaticMarkup(
      <CalloutCards25D
        callouts={[createCallout()]}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        uiScale={1}
        fontFamily="sans-serif"
      />,
    );

    expect(html).toContain('data-callout-emphasis="true"');
    expect(html).toContain('data-callout-accent-bar="true"');
    expect(html).toContain('#38BDF8');
    expect(html).toContain('ラヴィア');
    expect(html).toContain('が中央で受ける');
    expect(html).not.toContain('**');
  });

  it('uses #F8FAFC base text and #FBFF00 emphasis for trigger callout with ** markers', () => {
    const html = renderToStaticMarkup(
      <CalloutCards25D
        callouts={[
          createCallout({
            id: 'c-trigger',
            phase: 'trigger',
            lines: ['**背後**へのスルーパス'],
          }),
        ]}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        uiScale={1}
        fontFamily="sans-serif"
      />,
    );

    expect(html).toContain('color:#F8FAFC');
    expect(html).toContain('data-callout-emphasis="true"');
    expect(html).toContain('color:#FBFF00');
    expect(html).toContain('data-callout-accent-bar="true"');
    expect(html).not.toContain('**');
  });

  it('keeps #FBFF00 base text for trigger callout without emphasis markers', () => {
    const html = renderToStaticMarkup(
      <CalloutCards25D
        callouts={[
          createCallout({
            id: 'c-trigger-plain',
            phase: 'trigger',
            lines: ['背後へのスルーパス'],
          }),
        ]}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        uiScale={1}
        fontFamily="sans-serif"
      />,
    );

    expect(html).toContain('color:#FBFF00');
    expect(html).not.toContain('data-callout-emphasis="true"');
  });

  it('uses max-content width with 82% maxWidth to prevent premature line wrapping near screen edges', () => {
    const html = renderToStaticMarkup(
      <CalloutCards25D
        callouts={[
          createCallout({
            id: 'c-right-edge',
            screenX: 920,
            lines: ['右端でも語中改行せず表示する'],
          }),
        ]}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        uiScale={1}
        fontFamily="sans-serif"
      />,
    );

    expect(html).toContain('width:max-content');
    expect(html).toContain('max-width:82%');
    expect(html).not.toContain('width:fit-content');
  });
});

describe('BeatProgressBar25D', () => {
  it('renders 4 segments with 50% fill width on active segment', () => {
    const html = renderToStaticMarkup(
      <BeatProgressBar25D
        beatProgress={{
          totalBeats: 4,
          activeBeatIndex: 1,
          activeBeatProgress: 0.5,
        }}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        uiScale={1}
      />,
    );

    expect(html).toContain('data-beat-progress-bar="true"');
    expect(html.match(/data-beat-segment="/g)?.length).toBe(4);
    expect(html).toContain('data-beat-segment="completed"');
    expect(html).toContain('data-beat-segment="active"');
    expect(html.match(/data-beat-segment="upcoming"/g)?.length).toBe(2);
    expect(html).toContain('width:50%');
  });

  it('returns null when totalBeats is 0', () => {
    const html = renderToStaticMarkup(
      <BeatProgressBar25D
        beatProgress={{
          totalBeats: 0,
          activeBeatIndex: 0,
          activeBeatProgress: 0,
        }}
        palette={BLUE_CHARCOAL_V2_PALETTE}
        uiScale={1}
      />,
    );

    expect(html).toBe('');
  });
});
