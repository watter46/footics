import type React from 'react';
import { getPinMetrics } from '../focus-badge-layout';
import type { Tactical25DPalette } from '../palette';
import type { ResolvedPlayerPin25D } from '../timeline-25d';

export function renderPlayerPin(
  player: ResolvedPlayerPin25D,
  palette: Tactical25DPalette,
  uiScale: number,
  ringRotationDeg: number,
  heatPulseScale: number,
): React.JSX.Element {
  const { pinScale, w, h, headR, headCy } = getPinMetrics(player, uiScale);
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
  const torsoPath = `M ${-torsoHalfW} ${torsoBottom} L ${-torsoHalfW} ${torsoTop + 2 * pinScale} Q ${-torsoHalfW} ${torsoTop} 0 ${torsoTop} Q ${torsoHalfW} ${torsoTop} ${torsoHalfW} ${torsoTop + 2 * pinScale} L ${torsoHalfW} ${torsoBottom} L ${legW * 1.15} ${torsoBottom} L ${legW} 0 L ${0.5 * pinScale} 0 L 0 ${torsoBottom + 2 * pinScale} L ${-0.5 * pinScale} 0 L ${-legW} 0 L ${-legW * 1.15} ${torsoBottom} Z`;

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
      {isHome ? (
        <g
          data-home-pin-halo="true"
          transform={`translate(0 ${1.5 * uiScale})`}
        >
          <path
            d={torsoPath}
            fill="none"
            stroke={palette.homePlayerGlow}
            strokeWidth={strokeWidth + 5.2 * uiScale}
            strokeOpacity={0.22}
            strokeLinejoin="round"
          />
          <circle
            cx={0}
            cy={headCy}
            r={headR}
            fill="none"
            stroke={palette.homePlayerGlow}
            strokeWidth={strokeWidth + 5.2 * uiScale}
            strokeOpacity={0.22}
            strokeLinejoin="round"
          />
          <path
            d={torsoPath}
            fill={palette.homePlayerGlow}
            fillOpacity={0.22}
            stroke={palette.homePlayerGlow}
            strokeWidth={strokeWidth + 2.4 * uiScale}
            strokeOpacity={0.42}
            strokeLinejoin="round"
          />
          <circle
            cx={0}
            cy={headCy}
            r={headR}
            fill={palette.homePlayerGlow}
            fillOpacity={0.22}
            stroke={palette.homePlayerGlow}
            strokeWidth={strokeWidth + 2.4 * uiScale}
            strokeOpacity={0.42}
            strokeLinejoin="round"
          />
        </g>
      ) : null}
      <g
        opacity={teamOpacity}
        style={isHome ? { paintOrder: 'stroke fill' } : undefined}
      >
        <path
          d={torsoPath}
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
    </g>
  );
}
