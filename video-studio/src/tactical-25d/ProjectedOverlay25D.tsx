import type React from 'react';
import {
  CALLOUT_LEADER_STROKE_WIDTH,
  computeCalloutCardHalfHeight,
  measureLineEmWidth,
} from './callout-metrics';
import {
  type BadgeLayoutPlayerInput,
  FOCUS_BADGE_FONT_BASE,
  type FocusBadgeBox25D,
  type FocusBadgeConnector25D,
  type FocusBadgeLayoutOptions25D,
  type FocusBadgeSlot25D,
  getPinMetrics,
  resolveFocusBadgeLayouts,
} from './focus-badge-layout';
import type { Tactical25DPalette } from './palette';
import { projectPitchToScreen } from './projection';
import type { Evaluated25DFrame, ResolvedPlayerPin25D } from './timeline-25d';

export {
  type FocusBadgeBox25D,
  type FocusBadgeConnector25D,
  type FocusBadgeLayoutOptions25D,
  type FocusBadgeSlot25D,
  resolveFocusBadgeLayouts,
};

export interface ProjectedOverlay25DProps {
  readonly frameData: Evaluated25DFrame;
  readonly palette: Tactical25DPalette;
}

const LEADER_CLEARANCE_BASE = 8;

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

export function resolveCalloutLeaderEndpoint(params: {
  readonly startX: number;
  readonly startY: number;
  readonly targetScreenX: number;
  readonly targetScreenY: number;
  readonly targetPlayer?: ResolvedPlayerPin25D;
  readonly badgeBox?: FocusBadgeBox25D;
  readonly uiScale: number;
}): { readonly x: number; readonly y: number } {
  const {
    startX,
    startY,
    targetScreenX,
    targetScreenY,
    targetPlayer,
    badgeBox,
    uiScale,
  } = params;

  if (!targetPlayer) {
    return { x: targetScreenX, y: targetScreenY };
  }

  const { w, h, headR, headCy } = getPinMetrics(targetPlayer, uiScale);
  const pad = LEADER_CLEARANCE_BASE * uiScale;

  let minX: number;
  let maxX: number;
  let minY: number;
  let maxY: number;

  if (badgeBox) {
    const headTop = targetPlayer.screenY + headCy - headR;
    const headBottom = targetPlayer.screenY + headCy + headR;
    const headLeft = targetPlayer.screenX - headR;
    const headRight = targetPlayer.screenX + headR;
    minX = Math.min(badgeBox.left, headLeft) - pad;
    maxX = Math.max(badgeBox.right, headRight) + pad;
    minY = Math.min(badgeBox.top, headTop) - pad;
    maxY = Math.max(badgeBox.bottom, headBottom) + pad;
  } else {
    minX = targetPlayer.screenX - w * 0.5 - pad;
    maxX = targetPlayer.screenX + w * 0.5 + pad;
    minY = targetPlayer.screenY - h - pad;
    maxY = targetPlayer.screenY + pad;
  }

  if (startX >= minX && startX <= maxX && startY >= minY && startY <= maxY) {
    return { x: startX, y: minY };
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const dx = cx - startX;
  const dy = cy - startY;

  let tEnter = 0;
  let tExit = 1;

  if (dx === 0) {
    if (startX < minX || startX > maxX) {
      return { x: cx, y: startY < cy ? minY : maxY };
    }
  } else {
    const tx1 = (minX - startX) / dx;
    const tx2 = (maxX - startX) / dx;
    tEnter = Math.max(tEnter, Math.min(tx1, tx2));
    tExit = Math.min(tExit, Math.max(tx1, tx2));
  }

  if (dy === 0) {
    if (startY < minY || startY > maxY) {
      return { x: startX < cx ? minX : maxX, y: cy };
    }
  } else {
    const ty1 = (minY - startY) / dy;
    const ty2 = (maxY - startY) / dy;
    tEnter = Math.max(tEnter, Math.min(ty1, ty2));
    tExit = Math.min(tExit, Math.max(ty1, ty2));
  }

  if (tEnter <= tExit && tEnter >= 0 && tEnter <= 1) {
    return {
      x: startX + dx * tEnter,
      y: startY + dy * tEnter,
    };
  }

  return { x: cx, y: minY };
}

function renderPlayerPin(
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
    </g>
  );
}

export function ProjectedOverlay25D({
  frameData,
  palette,
}: ProjectedOverlay25DProps): React.JSX.Element {
  const {
    layout,
    camera,
    areaZones,
    players,
    loftedArrows,
    ball,
    callouts,
    ringRotationDeg,
    heatPulseScale,
    preferredBadgeSlots,
    focusBadgeOpacity,
  } = frameData;
  const { width, height, uiScale } = layout;
  const badgePlayers: BadgeLayoutPlayerInput[] = players.map((p) => ({
    id: p.id,
    screenX: p.screenX,
    screenY: p.screenY,
    depthScale: p.depthScale,
    isFocused: p.highlightRing,
    focusLabel: p.highlightRing ? p.focusBadgeLabel : undefined,
  }));
  const areaZoneCenters = areaZones.map((zone) => {
    const center = projectPitchToScreen(
      { x: zone.x, y: zone.y },
      camera,
      layout,
    );
    const edgeX = projectPitchToScreen(
      { x: zone.x + zone.width * 0.5, y: zone.y },
      camera,
      layout,
    );
    const edgeY = projectPitchToScreen(
      { x: zone.x, y: zone.y + zone.height * 0.5 },
      camera,
      layout,
    );
    return {
      cx: center.sx,
      cy: center.sy,
      rx: Math.abs(edgeX.sx - center.sx),
      ry: Math.abs(edgeY.sy - center.sy),
    };
  });
  const badgeLayouts = resolveFocusBadgeLayouts(badgePlayers, uiScale, {
    canvasWidth: width,
    canvasHeight: height,
    ball,
    loftedArrows,
    areaZoneCenters,
    callouts,
    preferredSlots: preferredBadgeSlots,
  });
  const playersById = new Map(players.map((p) => [p.id, p]));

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
        <filter
          id="lofted-arrow-glow-25d"
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
        >
          <feGaussianBlur stdDeviation={2.2} result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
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
        <radialGradient id="ball-sphere-25d" cx="35%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="58%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </radialGradient>
        <filter
          id="ball-rim-glow-25d"
          x="-60%"
          y="-60%"
          width="220%"
          height="220%"
        >
          <feDropShadow
            dx={0}
            dy={0}
            stdDeviation={1.8}
            floodColor="#FFFFFF"
            floodOpacity={0.55}
          />
        </filter>
      </defs>

      {/* 1. Players sorted by screenY ascending */}
      {players.map((p) =>
        renderPlayerPin(p, palette, uiScale, ringRotationDeg, heatPulseScale),
      )}

      {/* 1.5 Lofted 3D arc arrows (above pins, below ball) */}
      {loftedArrows.map((arrow) => (
        <g
          key={arrow.id}
          data-lofted-arrow={arrow.id}
          opacity={arrow.opacity}
          filter="url(#lofted-arrow-glow-25d)"
        >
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
      ))}

      {/* 2. Ball */}
      {ball ? (
        <g transform={`translate(${ball.screenX} ${ball.screenY})`}>
          {(() => {
            const r = 8.0 * ball.depthScale * ball.sizeScale * uiScale;
            const shadowScale = 1 - 0.35 * ball.loftNormalized;
            const shadowOpacity = 0.62 - 0.3 * ball.loftNormalized;
            const ballCy = -r * 0.6 - ball.loftHeightPx;
            const centerPentagon = makePentagonPoints(0, 0, r * 0.38);
            const outerAngles = Array.from(
              { length: 5 },
              (_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 5,
            );
            return (
              <>
                <ellipse
                  data-ball-shadow="true"
                  cx={0}
                  cy={r * 0.35}
                  rx={r * 1.15 * shadowScale}
                  ry={r * 0.44 * shadowScale}
                  fill="#000000"
                  fillOpacity={shadowOpacity}
                />
                <g
                  data-ball-25d="true"
                  transform={`translate(0 ${ballCy})`}
                  filter="url(#ball-rim-glow-25d)"
                >
                  <clipPath id="ball-clip-25d">
                    <circle cx={0} cy={0} r={r} />
                  </clipPath>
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
              </>
            );
          })()}
        </g>
      ) : null}

      {/* 2.5 Focus badges layer (above all pins) */}
      {badgeLayouts.size > 0 && focusBadgeOpacity > 0.001 ? (
        <g data-focus-badges-layer="true">
          {[...badgeLayouts.values()].map((box) => {
            const player = playersById.get(box.playerId);
            const badgeOpacity = (player?.opacity ?? 1) * focusBadgeOpacity;
            return (
              <g
                key={`badge-${box.playerId}`}
                data-focus-badge={box.label}
                opacity={badgeOpacity}
              >
                {box.connector ? (
                  <line
                    data-focus-badge-connector={box.playerId}
                    x1={box.connector.x1}
                    y1={box.connector.y1}
                    x2={box.connector.x2}
                    y2={box.connector.y2}
                    stroke={palette.triggerPrimary}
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
                  stroke={palette.triggerPrimary}
                  strokeWidth={1.4 * uiScale}
                />
                <text
                  x={box.cx}
                  y={box.cy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#F8FAFC"
                  fontSize={FOCUS_BADGE_FONT_BASE * uiScale}
                  fontWeight={700}
                >
                  {box.label}
                </text>
              </g>
            );
          })}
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
        const targetPlayer = c.targetPlayerId
          ? playersById.get(c.targetPlayerId)
          : undefined;
        const badgeBox = c.targetPlayerId
          ? badgeLayouts.get(c.targetPlayerId)
          : undefined;
        const endpoint = resolveCalloutLeaderEndpoint({
          startX,
          startY,
          targetScreenX: c.targetScreenX,
          targetScreenY: c.targetScreenY,
          targetPlayer,
          badgeBox,
          uiScale,
        });
        const stroke =
          c.phase === 'trigger'
            ? palette.triggerPrimary
            : palette.structurePrimary;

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
            <circle
              cx={endpoint.x}
              cy={endpoint.y}
              r={4 * uiScale}
              fill={stroke}
            />
          </g>
        );
      })}
    </svg>
  );
}
