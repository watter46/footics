import type React from 'react';
import type { Tactical25DPalette } from '../palette';
import type {
  Evaluated25DFrame,
  ResolvedArrow25D,
  ResolvedBlockBox25D,
  ResolvedManMark25D,
} from '../timeline-25d';

export interface PitchTacticalLayers25DProps {
  readonly frameData: Evaluated25DFrame;
  readonly palette: Tactical25DPalette;
  readonly fontFamily: string;
}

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
    const rectProps = {
      x: -g.length / 2,
      y: -r,
      width: g.length,
      height: g.thickness,
      rx: r,
      ry: r,
    };
    return (
      <g
        key={mark.id}
        opacity={mark.opacity}
        transform={`translate(${g.cx} ${g.cy}) rotate(${g.angleDeg})`}
      >
        <rect
          data-manmark-halo="true"
          {...rectProps}
          fill="none"
          stroke={palette.manMarkStroke}
          strokeWidth={1.65}
          strokeOpacity={0.24}
        />
        <rect
          {...rectProps}
          fill={palette.manMarkFill}
          stroke={palette.manMarkStroke}
          strokeWidth={0.55}
        />
      </g>
    );
  }
  const lineProps = {
    x1: g.x1,
    y1: g.y1,
    x2: g.x2,
    y2: g.y2,
    stroke: palette.manMarkStroke,
    strokeDasharray: '1.4 1.2',
  };
  return (
    <g key={mark.id} opacity={mark.opacity}>
      <line
        data-manmark-halo="true"
        {...lineProps}
        strokeWidth={1.5}
        strokeOpacity={0.24}
      />
      <line {...lineProps} strokeWidth={0.5} />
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
  if (!arrow.d || arrow.isLofted) return null;
  const stroke = resolveArrowStroke(arrow.styleKind, palette);
  const strokeWidth = arrow.styleKind === 'structure_line' ? 0.5 : 0.72;
  const showHead =
    arrow.styleKind !== 'structure_line' && arrow.progress > 0.04;
  const pathProps = {
    d: arrow.d,
    fill: 'none',
    stroke,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeDasharray: arrow.dashArray,
    strokeDashoffset: arrow.dashOffset,
  };

  return (
    <g
      key={arrow.id}
      data-arrow-kind={arrow.styleKind}
      data-flow-dash={arrow.flowDash ? 'true' : undefined}
      opacity={arrow.opacity}
    >
      {arrow.useGlow
        ? [
            { width: strokeWidth * 3.4, opacity: 0.14 },
            { width: strokeWidth * 2.0, opacity: 0.28 },
          ].map((halo) => (
            <path
              key={halo.opacity}
              data-arrow-halo="true"
              {...pathProps}
              strokeWidth={halo.width}
              strokeOpacity={halo.opacity}
            />
          ))
        : null}
      <path {...pathProps} strokeWidth={strokeWidth} />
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

export function PitchTacticalLayers25D({
  frameData,
  palette,
  fontFamily,
}: PitchTacticalLayers25DProps): React.JSX.Element {
  const { heatPulseScale } = frameData;

  return (
    <>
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
    </>
  );
}
