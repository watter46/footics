import type React from 'react';
import { CALLOUT_LEADER_STROKE_WIDTH } from '../callout-metrics';
import {
  FOCUS_BADGE_FONT_BASE,
  type FocusBadgeBox25D,
} from '../focus-badge-layout';
import type { Tactical25DPalette } from '../palette';
import { computeBallCenterOffsetY } from '../timeline/resolve-arrows-loft';
import type {
  ResolvedBall25D,
  ResolvedCallout25D,
  ResolvedLoftedArrow25D,
  ResolvedPlayerPin25D,
} from '../timeline-25d';

export interface ResolvedLeader25D {
  readonly callout: ResolvedCallout25D;
  readonly startX: number;
  readonly startY: number;
  readonly endpoint: { readonly x: number; readonly y: number };
}

function makePentagonPoints(
  cx: number,
  cy: number,
  radius: number,
  angleOffsetRad = -Math.PI / 2,
): string {
  const pts: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const a = angleOffsetRad + (i * 2 * Math.PI) / 5;
    pts.push(
      `${(cx + Math.cos(a) * radius).toFixed(2)},${(cy + Math.sin(a) * radius).toFixed(2)}`,
    );
  }
  return pts.join(' ');
}

export function renderLoftedArrows(
  loftedArrows: readonly ResolvedLoftedArrow25D[],
  palette: Tactical25DPalette,
  uiScale: number,
): React.JSX.Element[] {
  return loftedArrows.map((arrow) => (
    <g key={arrow.id} data-lofted-arrow={arrow.id} opacity={arrow.opacity}>
      <path
        data-lofted-arrow-halo="true"
        d={arrow.d}
        fill="none"
        stroke={palette.arrowPass}
        strokeWidth={8.4 * uiScale}
        strokeOpacity={0.14}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        data-lofted-arrow-halo="true"
        d={arrow.d}
        fill="none"
        stroke={palette.arrowPass}
        strokeWidth={5.4 * uiScale}
        strokeOpacity={0.28}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={arrow.d}
        fill="none"
        stroke={palette.arrowPass}
        strokeWidth={3.2 * uiScale}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {arrow.progress > 0.04 ? (
        <polygon
          points={`0,0 ${-11 * uiScale},${-5.5 * uiScale} ${-11 * uiScale},${5.5 * uiScale}`}
          fill={palette.arrowPass}
          transform={`translate(${arrow.headX} ${arrow.headY}) rotate(${arrow.headAngleDeg})`}
        />
      ) : null}
    </g>
  ));
}

export function renderBall25D(
  ball: ResolvedBall25D,
  uiScale: number,
): React.JSX.Element {
  const r = 8.0 * ball.depthScale * ball.sizeScale * uiScale;
  const shadowScale = 1 - 0.35 * ball.loftNormalized;
  const shadowOpacity = 0.78 - 0.28 * ball.loftNormalized;
  const ballCy =
    -computeBallCenterOffsetY(ball.depthScale, ball.sizeScale, uiScale) -
    ball.loftHeightPx;
  const centerPentagon = makePentagonPoints(0, 0, r * 0.38);
  const outerAngles = Array.from(
    { length: 5 },
    (_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 5,
  );
  return (
    <g transform={`translate(${ball.screenX} ${ball.screenY})`}>
      <ellipse
        data-ball-shadow="true"
        cx={0}
        cy={r * 0.35}
        rx={r * 1.15 * shadowScale}
        ry={r * 0.44 * shadowScale}
        fill="#000000"
        fillOpacity={shadowOpacity}
        stroke={
          ball.loftNormalized > 0.05 ? 'rgba(226,232,240,0.28)' : undefined
        }
        strokeWidth={ball.loftNormalized > 0.05 ? 1.1 * uiScale : undefined}
        strokeOpacity={
          ball.loftNormalized > 0.05 ? 0.55 * ball.loftNormalized : undefined
        }
      />
      <g data-ball-25d="true" transform={`translate(0 ${ballCy})`}>
        <clipPath id="ball-clip-25d">
          <circle cx={0} cy={0} r={r} />
        </clipPath>
        <circle
          data-ball-rim-halo="true"
          cx={0}
          cy={0}
          r={r + 3.2 * uiScale}
          fill="url(#ball-rim-halo-25d)"
        />
        <circle cx={0} cy={0} r={r} fill="url(#ball-sphere-25d)" />
        <g clipPath="url(#ball-clip-25d)">
          <g
            data-ball-spin={ball.spinAngleDeg.toFixed(1)}
            transform={`rotate(${ball.spinAngleDeg})`}
          >
            {outerAngles.map((a) => (
              <line
                key={`seam-${a.toFixed(3)}`}
                x1={Math.cos(a) * r * 0.34}
                y1={Math.sin(a) * r * 0.34}
                x2={Math.cos(a) * r * 0.96}
                y2={Math.sin(a) * r * 0.96}
                stroke="#64748B"
                strokeWidth={Math.max(0.6, r * 0.08)}
              />
            ))}
            <polygon points={centerPentagon} fill="#0F172A" />
            {outerAngles.map((a) => (
              <polygon
                key={`pent-${a.toFixed(3)}`}
                points={makePentagonPoints(
                  Math.cos(a) * r * 0.96,
                  Math.sin(a) * r * 0.96,
                  r * 0.36,
                  a + Math.PI,
                )}
                fill="#0F172A"
              />
            ))}
          </g>
        </g>
        <circle
          cx={0}
          cy={0}
          r={r}
          fill="none"
          stroke="#0F172A"
          strokeWidth={Math.max(0.9, r * 0.14)}
        />
      </g>
    </g>
  );
}

export function renderFocusBadgesLayer(
  badgeLayouts: ReadonlyMap<string, FocusBadgeBox25D>,
  playersById: ReadonlyMap<string, ResolvedPlayerPin25D>,
  focusBadgeOpacity: number,
  palette: Tactical25DPalette,
  uiScale: number,
): React.JSX.Element | null {
  if (badgeLayouts.size === 0 || focusBadgeOpacity <= 0.001) {
    return null;
  }
  return (
    <g data-focus-badges-layer="true">
      {[...badgeLayouts.values()].map((box) => {
        const player = playersById.get(box.playerId);
        const badgeOpacity =
          (player?.opacity ?? 1) *
          focusBadgeOpacity *
          (player?.focusBadgeOpacity ?? 1);
        if (badgeOpacity <= 0.001) {
          return null;
        }
        const isAway = player?.team === 'away';
        const badgeStroke = isAway
          ? palette.focusBadgeAwayStroke
          : palette.triggerPrimary;
        const badgeTextFill = isAway
          ? palette.focusBadgeAwayText
          : palette.cardTextStructure;
        return (
          <g
            key={`badge-${box.playerId}`}
            data-focus-badge={box.label}
            data-focus-badge-team={player?.team ?? 'home'}
            opacity={badgeOpacity}
          >
            {box.connector ? (
              <line
                data-focus-badge-connector={box.playerId}
                x1={box.connector.x1}
                y1={box.connector.y1}
                x2={box.connector.x2}
                y2={box.connector.y2}
                stroke={badgeStroke}
                strokeWidth={1.2 * uiScale}
                strokeOpacity={0.65}
                strokeLinecap="round"
              />
            ) : null}
            <rect
              x={box.left}
              y={box.top}
              width={box.width}
              height={box.height}
              rx={box.height / 2}
              fill={palette.cardBg}
              stroke={badgeStroke}
              strokeWidth={1.4 * uiScale}
            />
            <text
              x={box.cx}
              y={box.cy}
              textAnchor="middle"
              dominantBaseline="central"
              fill={badgeTextFill}
              fontSize={FOCUS_BADGE_FONT_BASE * uiScale}
              fontWeight={700}
            >
              {box.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export function renderCalloutLeaders(
  resolvedLeaders: readonly ResolvedLeader25D[],
  palette: Tactical25DPalette,
  uiScale: number,
): React.JSX.Element[] {
  return resolvedLeaders.map(({ callout: c, startX, startY, endpoint }) => {
    const stroke =
      c.phase === 'trigger' ? palette.triggerPrimary : palette.structurePrimary;

    return (
      <g key={`leader-${c.id}`} opacity={c.opacity}>
        <line
          x1={startX}
          y1={startY}
          x2={endpoint.x}
          y2={endpoint.y}
          stroke={stroke}
          strokeWidth={CALLOUT_LEADER_STROKE_WIDTH * uiScale}
          strokeDasharray={`${5 * uiScale} ${7 * uiScale}`}
          strokeLinecap="round"
        />
        <circle
          cx={endpoint.x}
          cy={endpoint.y}
          r={9 * uiScale}
          fill="none"
          stroke={stroke}
          strokeWidth={1.8 * uiScale}
          strokeOpacity={0.75}
        />
        <circle cx={endpoint.x} cy={endpoint.y} r={4 * uiScale} fill={stroke} />
      </g>
    );
  });
}
