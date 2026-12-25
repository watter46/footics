import type React from 'react';
import {
  CALLOUT_LEADER_STROKE_WIDTH,
  computeCalloutCardHalfHeight,
} from './callout-metrics';
import type { Tactical25DPalette } from './palette';
import type { Evaluated25DFrame, ResolvedPlayerPin25D } from './timeline-25d';

export interface ProjectedOverlay25DProps {
  readonly frameData: Evaluated25DFrame;
  readonly palette: Tactical25DPalette;
}

const PIN_BASE_WIDTH = 18;
const PIN_BASE_HEIGHT = 42;

function renderPlayerPin(
  player: ResolvedPlayerPin25D,
  palette: Tactical25DPalette,
  uiScale: number,
  ringRotationDeg: number,
  heatPulseScale: number,
): React.JSX.Element {
  const pinScale = player.depthScale * 0.95 * uiScale;
  const w = PIN_BASE_WIDTH * pinScale;
  const h = PIN_BASE_HEIGHT * pinScale;
  const headR = w * 0.31;
  const headCy = -h + headR + 1.2 * pinScale;
  const torsoTop = headCy + headR + 0.8 * pinScale;
  const torsoBottom = -h * 0.24;
  const torsoHalfW = w * 0.44;
  const legW = w * 0.22;

  const isHome = player.team === 'home';
  const isNeutral = player.team === 'neutral';
  const fill = isHome
    ? palette.homePlayer
    : isNeutral
      ? palette.neutralPlayer
      : palette.away;
  const teamOpacity = isHome
    ? 1
    : isNeutral
      ? palette.neutralOpacity
      : palette.awayOpacity;
  const shadowOpacity = isHome
    ? palette.shadowOpacityHome
    : palette.shadowOpacityAway;
  const stroke = isHome ? palette.homePlayerStroke : 'none';
  const strokeWidth = isHome ? 1.1 * pinScale : 0;

  return (
    <g
      key={player.id}
      transform={`translate(${player.screenX} ${player.screenY})`}
      opacity={player.opacity}
    >
      {/* Ground shadow */}
      <ellipse
        cx={0}
        cy={0}
        rx={w * 0.56}
        ry={w * 0.2}
        fill="#000000"
        fillOpacity={shadowOpacity}
      />

      {/* Spotlight & double-dashed focus ring */}
      {player.highlightRing ? (
        <>
          <ellipse
            cx={0}
            cy={0}
            rx={w * 1.45 * heatPulseScale}
            ry={w * 0.72 * heatPulseScale}
            fill="url(#focus-spotlight-25d)"
          />
          <g
            transform={`scale(${heatPulseScale} ${heatPulseScale * 0.55}) rotate(${ringRotationDeg})`}
          >
            <circle
              cx={0}
              cy={0}
              r={w * 0.95}
              fill="none"
              stroke={palette.triggerPrimary}
              strokeWidth={2.8 * uiScale}
              strokeDasharray={`${5 * uiScale} ${4 * uiScale}`}
            />
            <circle
              cx={0}
              cy={0}
              r={w * 1.22}
              fill="none"
              stroke={palette.triggerPrimary}
              strokeOpacity={0.55}
              strokeWidth={1.8 * uiScale}
              strokeDasharray={`${3 * uiScale} ${6 * uiScale}`}
            />
          </g>
        </>
      ) : null}

      {/* Upright silhouette pin */}
      <g
        opacity={teamOpacity}
        filter={isHome ? 'url(#home-pin-shadow-25d)' : undefined}
        style={isHome ? { paintOrder: 'stroke fill' } : undefined}
      >
        <path
          d={`M ${-torsoHalfW} ${torsoBottom} L ${-torsoHalfW} ${torsoTop + 2 * pinScale} Q ${-torsoHalfW} ${torsoTop} 0 ${torsoTop} Q ${torsoHalfW} ${torsoTop} ${torsoHalfW} ${torsoTop + 2 * pinScale} L ${torsoHalfW} ${torsoBottom} L ${legW * 1.15} ${torsoBottom} L ${legW} 0 L ${0.5 * pinScale} 0 L 0 ${torsoBottom + 2 * pinScale} L ${-0.5 * pinScale} 0 L ${-legW} 0 L ${-legW * 1.15} ${torsoBottom} Z`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <circle
          cx={0}
          cy={headCy}
          r={headR}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      </g>

      {/* Focus badge pill */}
      {player.highlightRing && player.focusBadgeLabel
        ? (() => {
            const label = player.focusBadgeLabel;
            const badgeCy = headCy - headR - 10 * uiScale;
            const badgeH = 18 * uiScale;
            const badgeW = Math.max(
              22 * uiScale,
              (label.length * 8 + 12) * uiScale,
            );
            return (
              <g data-focus-badge={label}>
                <rect
                  x={-badgeW / 2}
                  y={badgeCy - badgeH / 2}
                  width={badgeW}
                  height={badgeH}
                  rx={badgeH / 2}
                  fill={palette.cardBg}
                  stroke={palette.triggerPrimary}
                  strokeWidth={1.2 * uiScale}
                />
                <text
                  x={0}
                  y={badgeCy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#F8FAFC"
                  fontSize={13 * uiScale}
                  fontWeight={700}
                >
                  {label}
                </text>
              </g>
            );
          })()
        : null}
    </g>
  );
}

export function ProjectedOverlay25D({
  frameData,
  palette,
}: ProjectedOverlay25DProps): React.JSX.Element {
  const { layout, players, ball, callouts, ringRotationDeg, heatPulseScale } =
    frameData;
  const { width, height, uiScale } = layout;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      <defs>
        <filter
          id="home-pin-shadow-25d"
          x="-60%"
          y="-60%"
          width="220%"
          height="220%"
        >
          <feDropShadow
            dx={0}
            dy={1.5}
            stdDeviation={2.6}
            floodColor={palette.homePlayerGlow}
            floodOpacity={0.9}
          />
        </filter>
        <radialGradient id="focus-spotlight-25d" cx="50%" cy="50%" r="50%">
          <stop
            offset="0%"
            stopColor={palette.triggerPrimary}
            stopOpacity={0.42}
          />
          <stop
            offset="100%"
            stopColor={palette.triggerPrimary}
            stopOpacity={0}
          />
        </radialGradient>
      </defs>

      {/* 1. Players sorted by screenY ascending */}
      {players.map((p) =>
        renderPlayerPin(p, palette, uiScale, ringRotationDeg, heatPulseScale),
      )}

      {/* 2. Ball */}
      {ball ? (
        <g transform={`translate(${ball.screenX} ${ball.screenY})`}>
          {(() => {
            const r = 6.2 * ball.depthScale * ball.sizeScale * uiScale;
            const shadowScale = 1 - 0.32 * ball.loftNormalized;
            const ballCy = -r * 0.6 - ball.loftHeightPx;
            return (
              <>
                <ellipse
                  cx={0}
                  cy={r * 0.35}
                  rx={r * 1.1 * shadowScale}
                  ry={r * 0.42}
                  fill="#000000"
                  fillOpacity={0.38 * (1 - 0.45 * ball.loftNormalized)}
                />
                <circle
                  cx={0}
                  cy={ballCy}
                  r={r}
                  fill="#F8FAFC"
                  stroke="#0F172A"
                  strokeWidth={Math.max(1, r * 0.22)}
                />
                <circle cx={0} cy={ballCy} r={r * 0.38} fill="#0F172A" />
              </>
            );
          })()}
        </g>
      ) : null}

      {/* 3. Callout dashed leaders & double-circle anchors */}
      {callouts.map((c) => {
        if (c.targetScreenX === undefined || c.targetScreenY === undefined) {
          return null;
        }
        const halfH = computeCalloutCardHalfHeight(c.lines.length, uiScale);
        const startX = c.screenX;
        const startY = c.screenY + c.slideUpOffsetPx + halfH;
        const stroke =
          c.phase === 'trigger'
            ? palette.triggerPrimary
            : palette.structurePrimary;

        return (
          <g key={`leader-${c.id}`} opacity={c.opacity}>
            <line
              x1={startX}
              y1={startY}
              x2={c.targetScreenX}
              y2={c.targetScreenY}
              stroke={stroke}
              strokeWidth={CALLOUT_LEADER_STROKE_WIDTH * uiScale}
              strokeDasharray={`${5 * uiScale} ${7 * uiScale}`}
              strokeLinecap="round"
            />
            <circle
              cx={c.targetScreenX}
              cy={c.targetScreenY}
              r={9 * uiScale}
              fill="none"
              stroke={stroke}
              strokeWidth={1.8 * uiScale}
              strokeOpacity={0.75}
            />
            <circle
              cx={c.targetScreenX}
              cy={c.targetScreenY}
              r={4 * uiScale}
              fill={stroke}
            />
          </g>
        );
      })}
    </svg>
  );
}
