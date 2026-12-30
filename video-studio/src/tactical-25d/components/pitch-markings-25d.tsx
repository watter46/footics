import type React from 'react';
import type { Tactical25DPalette } from '../palette';
import type { ResolvedVideoBrandMark } from '../timeline-25d';

const STRIPE_COUNT = 12;

export interface PitchMarkingsLayer25DProps {
  readonly isHorizontal: boolean;
  readonly palette: Tactical25DPalette;
  readonly brand: ResolvedVideoBrandMark;
  readonly fontFamily: string;
}

function PitchMarkings({
  isHorizontal,
  stroke,
}: {
  readonly isHorizontal: boolean;
  readonly stroke: string;
}): React.JSX.Element {
  const sw = 0.42;
  if (isHorizontal) {
    return (
      <g fill="none" stroke={stroke} strokeWidth={sw}>
        <rect x={2} y={2} width={96} height={96} />
        <line x1={50} y1={2} x2={50} y2={98} />
        <circle cx={50} cy={50} r={11.5} />
        <circle cx={50} cy={50} r={0.8} fill={stroke} stroke="none" />
        {/* Left & Right penalty areas */}
        <rect x={2} y={22} width={16} height={56} />
        <rect x={2} y={36} width={6} height={28} />
        <circle cx={12.5} cy={50} r={0.65} fill={stroke} stroke="none" />
        <rect x={82} y={22} width={16} height={56} />
        <rect x={92} y={36} width={6} height={28} />
        <circle cx={87.5} cy={50} r={0.65} fill={stroke} stroke="none" />
      </g>
    );
  }
  return (
    <g fill="none" stroke={stroke} strokeWidth={sw}>
      <rect x={2} y={2} width={96} height={96} />
      <line x1={2} y1={50} x2={98} y2={50} />
      <circle cx={50} cy={50} r={11.5} />
      <circle cx={50} cy={50} r={0.8} fill={stroke} stroke="none" />
      {/* Top & Bottom penalty areas */}
      <rect x={22} y={2} width={56} height={16} />
      <rect x={36} y={2} width={28} height={6} />
      <circle cx={50} cy={12.5} r={0.65} fill={stroke} stroke="none" />
      <rect x={22} y={82} width={56} height={16} />
      <rect x={36} y={92} width={28} height={6} />
      <circle cx={50} cy={87.5} r={0.65} fill={stroke} stroke="none" />
    </g>
  );
}

export function PitchMarkingsLayer25D({
  isHorizontal,
  palette,
  brand,
  fontFamily,
}: PitchMarkingsLayer25DProps): React.JSX.Element {
  const stripeSize = 100 / STRIPE_COUNT;

  return (
    <>
      {/* 1. 12-stripe pitch base */}
      <rect x={0} y={0} width={100} height={100} fill={palette.pitchBase} />
      {Array.from({ length: STRIPE_COUNT }, (_, i) => {
        const fill = i % 2 === 0 ? palette.stripeA : palette.stripeB;
        return isHorizontal ? (
          <rect
            key={`stripe-${i}`}
            x={i * stripeSize}
            y={0}
            width={stripeSize + 0.05}
            height={100}
            fill={fill}
          />
        ) : (
          <rect
            key={`stripe-${i}`}
            x={0}
            y={i * stripeSize}
            width={100}
            height={stripeSize + 0.05}
            fill={fill}
          />
        );
      })}

      {/* 2. Pitch watermark brand logo */}
      {brand.showPitchWatermark ? (
        <text
          data-pitch-watermark="true"
          x={50}
          y={50}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily={fontFamily}
          fontWeight={800}
          fontSize={7.2}
          letterSpacing="0.06em"
          fill="rgba(226,232,240,0.06)"
        >
          {brand.prefix}
          {brand.rest}
        </text>
      ) : null}

      {/* 3. White pitch markings */}
      <PitchMarkings isHorizontal={isHorizontal} stroke={palette.pitchLine} />
    </>
  );
}
