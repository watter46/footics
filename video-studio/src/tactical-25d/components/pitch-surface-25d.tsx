import type React from 'react';
import type { Tactical25DPalette } from '../palette';
import type {
  Evaluated25DFrame,
  ResolvedVideoBrandMark,
} from '../timeline-25d';
import { PitchMarkingsLayer25D } from './pitch-markings-25d';
import { PitchTacticalLayers25D } from './pitch-tactical-layers-25d';

export interface PitchSurface25DProps {
  readonly frameData: Evaluated25DFrame;
  readonly palette: Tactical25DPalette;
  readonly brand: ResolvedVideoBrandMark;
  readonly fontFamily: string;
}

export function PitchSurface25D({
  frameData,
  palette,
  brand,
  fontFamily,
}: PitchSurface25DProps): React.JSX.Element {
  const { layout, cssPitchTransform } = frameData;
  const { width, height, pitchW, pitchH, isHorizontal } = layout;

  return (
    <div
      style={{
        position: 'absolute',
        left: (width - pitchW) / 2,
        top: (height - pitchH) / 2,
        width: pitchW,
        height: pitchH,
        transformOrigin: '50% 50%',
        transform: cssPitchTransform,
        willChange: 'transform',
        pointerEvents: 'none',
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        style={{ overflow: 'visible', display: 'block' }}
      >
        <defs>
          <radialGradient id="area-danger-grad" cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={palette.heatInner}
              stopOpacity={0.58}
            />
            <stop offset="52%" stopColor={palette.heatMid} stopOpacity={0.32} />
            <stop offset="100%" stopColor={palette.heatOuter} stopOpacity={0} />
          </radialGradient>
          <radialGradient id="area-exploited-grad" cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={palette.exploitedInner}
              stopOpacity={0.52}
            />
            <stop
              offset="52%"
              stopColor={palette.exploitedMid}
              stopOpacity={0.28}
            />
            <stop
              offset="100%"
              stopColor={palette.exploitedOuter}
              stopOpacity={0}
            />
          </radialGradient>
          <filter
            id="arrow-glow-25d"
            x="-40%"
            y="-40%"
            width="180%"
            height="180%"
          >
            <feGaussianBlur stdDeviation="0.9" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter
            id="manmark-glow-25d"
            x="-40%"
            y="-40%"
            width="180%"
            height="180%"
          >
            <feGaussianBlur stdDeviation="0.7" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {frameData.motionTrails.map((trail) => (
            <linearGradient
              key={`motion-trail-grad-${trail.id}`}
              id={`motion-trail-grad-${trail.id}`}
              gradientUnits="userSpaceOnUse"
              x1={trail.startX}
              y1={trail.startY}
              x2={trail.endX}
              y2={trail.endY}
            >
              <stop offset="0%" stopColor={trail.color} stopOpacity={0} />
              <stop offset="55%" stopColor={trail.color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={trail.color} stopOpacity={0.85} />
            </linearGradient>
          ))}
        </defs>

        <PitchMarkingsLayer25D
          isHorizontal={isHorizontal}
          palette={palette}
          brand={brand}
          fontFamily={fontFamily}
        />
        <PitchTacticalLayers25D
          frameData={frameData}
          palette={palette}
          fontFamily={fontFamily}
        />
      </svg>
    </div>
  );
}
