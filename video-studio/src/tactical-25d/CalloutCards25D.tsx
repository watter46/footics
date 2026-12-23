import type React from 'react';
import {
  CALLOUT_CARD_BORDER_WIDTH,
  CALLOUT_CARD_LINE_HEIGHT,
  CALLOUT_CARD_PADDING_Y,
} from './geometry';
import type { Tactical25DPalette } from './palette';
import type { ResolvedCallout25D } from './timeline-25d';

export interface CalloutCards25DProps {
  readonly callouts: readonly ResolvedCallout25D[];
  readonly palette: Tactical25DPalette;
  readonly uiScale: number;
  readonly fontFamily: string;
}

const CALLOUT_CARD_PADDING_X = 14;
const CALLOUT_CARD_FONT_SIZE = 13;
const CALLOUT_CARD_BORDER_RADIUS = 8;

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
        const borderColor = isTrigger
          ? palette.triggerPrimary
          : palette.structurePrimary;
        const textColor = isTrigger
          ? palette.triggerPrimary
          : palette.cardTextStructure;
        const glowColor = isTrigger
          ? palette.triggerGlow
          : palette.structureGlow;

        return (
          <div
            key={callout.id}
            style={{
              position: 'absolute',
              left: callout.screenX,
              top: callout.screenY + callout.slideUpOffsetPx,
              transform: 'translate(-50%, -50%)',
              width: 'fit-content',
              maxWidth: '78%',
              boxSizing: 'border-box',
              padding: `${paddingY}px ${paddingX}px`,
              backgroundColor: palette.cardBg,
              border: `${borderWidth}px solid ${borderColor}`,
              borderRadius,
              boxShadow: `0 0 ${14 * uiScale}px ${glowColor}`,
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
            {callout.lines.map((line, index) => (
              <div
                key={`${callout.id}-line-${index}`}
                style={{
                  lineHeight: `${lineHeight}px`,
                }}
              >
                {line}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
