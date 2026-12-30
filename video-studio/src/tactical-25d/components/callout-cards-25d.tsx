import type React from 'react';
import {
  CALLOUT_CARD_BORDER_RADIUS,
  CALLOUT_CARD_BORDER_WIDTH,
  CALLOUT_CARD_FONT_SIZE,
  CALLOUT_CARD_LINE_HEIGHT,
  CALLOUT_CARD_PADDING_X,
  CALLOUT_CARD_PADDING_Y,
  parseCalloutLineSegments,
} from '../callout-metrics';
import type { Tactical25DPalette } from '../palette';
import type { ResolvedCallout25D } from '../timeline-25d';

export interface CalloutCards25DProps {
  readonly callouts: readonly ResolvedCallout25D[];
  readonly palette: Tactical25DPalette;
  readonly uiScale: number;
  readonly fontFamily: string;
}

export function CalloutCards25D({
  callouts,
  palette,
  uiScale,
  fontFamily,
}: CalloutCards25DProps): React.JSX.Element {
  const paddingY = CALLOUT_CARD_PADDING_Y * uiScale;
  const paddingX = CALLOUT_CARD_PADDING_X * uiScale;
  const lineHeight = CALLOUT_CARD_LINE_HEIGHT * uiScale;
  const fontSize = CALLOUT_CARD_FONT_SIZE * uiScale;
  const borderWidth = CALLOUT_CARD_BORDER_WIDTH * uiScale;
  const borderRadius = CALLOUT_CARD_BORDER_RADIUS * uiScale;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
      }}
    >
      {callouts.map((callout) => {
        const isTrigger = callout.phase === 'trigger';
        const parsedLines = callout.lines.map((line) =>
          parseCalloutLineSegments(line),
        );
        const hasEmphasis = parsedLines.some((segments) =>
          segments.some((segment) => segment.highlighted),
        );
        const accentColor = isTrigger
          ? palette.cardAccentTrigger
          : palette.cardAccentStructure;
        const borderColor = isTrigger
          ? palette.triggerPrimary
          : palette.structurePrimary;
        const textColor =
          isTrigger && !hasEmphasis
            ? palette.triggerPrimary
            : palette.cardTextStructure;
        const glowColor = isTrigger
          ? palette.triggerGlow
          : palette.structureGlow;
        const accentBarWidth = 4 * uiScale;
        const accentBarInsetY = 6 * uiScale;

        return (
          <div
            key={callout.id}
            style={{
              position: 'absolute',
              left: callout.screenX,
              top: callout.screenY + callout.slideUpOffsetPx,
              transform: 'translate(-50%, -50%)',
              width: 'max-content',
              maxWidth: '82%',
              boxSizing: 'border-box',
              padding: `${paddingY}px ${paddingX}px`,
              backgroundColor: palette.cardBg,
              border: `${borderWidth}px solid ${borderColor}`,
              borderRadius,
              boxShadow: `0 0 ${20 * uiScale}px ${glowColor}`,
              color: textColor,
              fontFamily,
              fontSize,
              fontWeight: isTrigger ? 800 : 700,
              lineHeight: `${lineHeight}px`,
              textAlign: 'center',
              whiteSpace: 'pre-wrap',
              opacity: callout.opacity,
            }}
          >
            <div
              data-callout-accent-bar="true"
              style={{
                position: 'absolute',
                left: 0,
                top: accentBarInsetY,
                bottom: accentBarInsetY,
                width: accentBarWidth,
                borderRadius: 2 * uiScale,
                backgroundColor: accentColor,
              }}
            />
            {parsedLines.map((segments, index) => (
              <div
                key={`${callout.id}-line-${index}`}
                style={{
                  lineHeight: `${lineHeight}px`,
                }}
              >
                {segments.map((segment, segmentIndex) =>
                  segment.highlighted ? (
                    <span
                      key={`${callout.id}-line-${index}-seg-${segmentIndex}`}
                      data-callout-emphasis="true"
                      style={{
                        color: accentColor,
                        fontWeight: 900,
                      }}
                    >
                      {segment.text}
                    </span>
                  ) : (
                    <span
                      key={`${callout.id}-line-${index}-seg-${segmentIndex}`}
                    >
                      {segment.text}
                    </span>
                  ),
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
