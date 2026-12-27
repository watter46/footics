import type React from 'react';
import type { ResolvedVideoBrandMark } from '../tactical-video-adapter';
import type { Tactical25DPalette } from './palette';
import type {
  Evaluated25DFrame,
  ResolvedArrow25D,
  ResolvedBlockBox25D,
  ResolvedManMark25D,
} from './timeline-25d';

export interface PitchSurface25DProps {
  readonly frameData: Evaluated25DFrame;
  readonly palette: Tactical25DPalette;
  readonly brand: ResolvedVideoBrandMark;
  readonly fontFamily: string;
}

const STRIPE_COUNT = 12;

function renderBlockCorners(
  box: ResolvedBlockBox25D,
  stroke: string,
  opacity: number,
): React.JSX.Element {
  const halfW = box.width / 2;
  const halfH = box.height / 2;
  const arm = Math.min(3.6, box.width * 0.22, box.height * 0.22);
  const corners = [
    `M ${-halfW} ${-halfH + arm} L ${-halfW} ${-halfH} L ${-halfW + arm} ${-halfH}`,
    `M ${halfW - arm} ${-halfH} L ${halfW} ${-halfH} L ${halfW} ${-halfH + arm}`,
    `M ${-halfW} ${halfH - arm} L ${-halfW} ${halfH} L ${-halfW + arm} ${halfH}`,
    `M ${halfW - arm} ${halfH} L ${halfW} ${halfH} L ${halfW} ${halfH - arm}`,
  ];
  return (
    <path
      d={corners.join(' ')}
      fill="none"
      stroke={stroke}
      strokeOpacity={opacity}
      strokeWidth={0.55}
      strokeLinecap="square"
    />
  );
}

function renderManMark(
  mark: ResolvedManMark25D,
  palette: Tactical25DPalette,
): React.JSX.Element {
  const g = mark.geometry;
  if (g.kind === 'capsule') {
    const r = g.thickness / 2;
    return (
      <g
        key={mark.id}
        opacity={mark.opacity}
        transform={`translate(${g.cx} ${g.cy}) rotate(${g.angleDeg})`}
        filter="url(#manmark-glow-25d)"
      >
        <rect
          x={-g.length / 2}
          y={-r}
          width={g.length}
          height={g.thickness}
          rx={r}
          ry={r}
          fill={palette.manMarkFill}
          stroke={palette.manMarkStroke}
          strokeWidth={0.55}
        />
      </g>
    );
  }
  return (
    <g key={mark.id} opacity={mark.opacity} filter="url(#manmark-glow-25d)">
      <line
        x1={g.x1}
        y1={g.y1}
        x2={g.x2}
        y2={g.y2}
        stroke={palette.manMarkStroke}
        strokeWidth={0.5}
        strokeDasharray="1.4 1.2"
      />
      <circle
        cx={g.x1}
        cy={g.y1}
        r={g.dotRadius}
        fill={palette.pitchBase}
        stroke={palette.manMarkStroke}
        strokeWidth={0.45}
      />
      <circle
        cx={g.x2}
        cy={g.y2}
        r={g.dotRadius}
        fill={palette.pitchBase}
        stroke={palette.manMarkStroke}
        strokeWidth={0.45}
      />
    </g>
  );
}

function resolveArrowStroke(
  styleKind: ResolvedArrow25D['styleKind'],
  palette: Tactical25DPalette,
): string {
  switch (styleKind) {
    case 'pass':
      return palette.arrowPass;
    case 'move':
      return palette.arrowMove;
    case 'dribble':
      return palette.arrowDribble;
    case 'structure_line':
      return palette.structurePrimary;
  }
}

function renderArrow(
  arrow: ResolvedArrow25D,
  palette: Tactical25DPalette,
): React.JSX.Element | null {
  if (!arrow.d) return null;

  if (arrow.isLofted) return null;

  const stroke = resolveArrowStroke(arrow.styleKind, palette);
  const strokeWidth = arrow.styleKind === 'structure_line' ? 0.5 : 0.72;
  const showHead =
    arrow.styleKind !== 'structure_line' && arrow.progress > 0.04;

  return (
    <g
      key={arrow.id}
      data-arrow-kind={arrow.styleKind}
      data-flow-dash={arrow.flowDash ? 'true' : undefined}
      opacity={arrow.opacity}
      filter={arrow.useGlow ? 'url(#arrow-glow-25d)' : undefined}
    >
      <path
        d={arrow.d}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={arrow.dashArray}
        strokeDashoffset={arrow.dashOffset}
      />
      {showHead ? (
        <polygon
          points="0,-1.8 1.35,1.2 -1.35,1.2"
          fill={stroke}
          transform={`translate(${arrow.headX} ${arrow.headY}) rotate(${arrow.headAngleDeg})`}
        />
      ) : null}
    </g>
  );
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

export function PitchSurface25D({
  frameData,
  palette,
  brand,
  fontFamily,
}: PitchSurface25DProps): React.JSX.Element {
  const { layout, cssPitchTransform, heatPulseScale } = frameData;
  const { width, height, pitchW, pitchH, isHorizontal } = layout;
  const stripeSize = 100 / STRIPE_COUNT;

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

        {/* 4. L-corner block boxes (glow OFF) */}
        {frameData.blockBoxes.map((box) => (
          <g
            key={box.id}
            opacity={box.opacity}
            transform={`translate(${box.x} ${box.y}) rotate(${box.rotation})`}
          >
            <rect
              x={-box.width / 2}
              y={-box.height / 2}
              width={box.width}
              height={box.height}
              rx={1.2}
              ry={1.2}
              fill={palette.structureFill}
              stroke={palette.structurePrimary}
              strokeOpacity={palette.blockBoxStrokeOpacity}
              strokeWidth={0.35}
              strokeDasharray="1.8 1.5"
            />
            {renderBlockCorners(
              box,
              palette.structurePrimary,
              palette.blockCornerOpacity,
            )}
            {box.label ? (
              <text
                x={0}
                y={-box.height / 2 - 1.4}
                textAnchor="middle"
                fontFamily={fontFamily}
                fontSize={2.6}
                fontWeight={700}
                fill={palette.structurePrimary}
                fillOpacity={0.78}
              >
                {box.label}
              </text>
            ) : null}
          </g>
        ))}

        {/* 5. Catmull-Rom line groups (glow OFF) */}
        {frameData.lineGroups.map((lg) => (
          <path
            key={lg.id}
            d={lg.pathD}
            fill="none"
            stroke={palette.structurePrimary}
            strokeOpacity={palette.lineGroupOpacity * lg.opacity}
            strokeWidth={0.55}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}

        {/* 6. Danger / exploited area zones */}
        {frameData.areaZones.map((zone) => (
          <g
            key={zone.id}
            opacity={zone.opacity}
            transform={`translate(${zone.cx} ${zone.cy}) rotate(${zone.rotation}) scale(${heatPulseScale})`}
          >
            <ellipse
              cx={0}
              cy={0}
              rx={zone.rx}
              ry={zone.ry}
              fill={
                zone.variant === 'danger'
                  ? 'url(#area-danger-grad)'
                  : 'url(#area-exploited-grad)'
              }
            />
          </g>
        ))}

        {/* 7. Man-marks */}
        {frameData.manMarks.map((mark) => renderManMark(mark, palette))}

        {/* 7.5. Motion trails */}
        {frameData.motionTrails.map((trail) => (
          <path
            key={trail.id}
            data-motion-trail={trail.playerId}
            d={trail.d}
            fill="none"
            stroke={`url(#motion-trail-grad-${trail.id})`}
            strokeWidth={1.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={trail.opacity}
          />
        ))}

        {/* 8. Arrows */}
        {frameData.arrows.map((arrow) => renderArrow(arrow, palette))}
      </svg>
    </div>
  );
}
