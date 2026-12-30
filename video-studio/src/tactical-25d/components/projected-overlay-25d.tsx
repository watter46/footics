import type React from 'react';
import { computeCalloutCardHalfHeight } from '../callout-metrics';
import {
  type BadgeLayoutPlayerInput,
  type FocusBadgeBox25D,
  type FocusBadgeConnector25D,
  type FocusBadgeLayoutOptions25D,
  type FocusBadgeSlot25D,
  resolveCalloutLeaderEndpoint,
  resolveFocusBadgeLayouts,
} from '../focus-badge-layout';
import type { Tactical25DPalette } from '../palette';
import { projectPitchToScreen } from '../projection';
import type { Evaluated25DFrame } from '../timeline-25d';
import {
  renderBall25D,
  renderCalloutLeaders,
  renderFocusBadgesLayer,
  renderLoftedArrows,
} from './ball-and-badges-25d';
import { renderPlayerPin } from './player-pin-25d';

export {
  type FocusBadgeBox25D,
  type FocusBadgeConnector25D,
  type FocusBadgeLayoutOptions25D,
  type FocusBadgeSlot25D,
  resolveCalloutLeaderEndpoint,
  resolveFocusBadgeLayouts,
};

export interface ProjectedOverlay25DProps {
  readonly frameData: Evaluated25DFrame;
  readonly palette: Tactical25DPalette;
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
      { x: zone.cx, y: zone.cy },
      camera,
      layout,
    );
    const edgeX = projectPitchToScreen(
      { x: zone.cx + zone.rx, y: zone.cy },
      camera,
      layout,
    );
    const edgeY = projectPitchToScreen(
      { x: zone.cx, y: zone.cy + zone.ry },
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
  const playersById = new Map(players.map((p) => [p.id, p]));
  const resolvedLeaders = callouts.flatMap((c) => {
    if (c.targetScreenX === undefined || c.targetScreenY === undefined) {
      return [];
    }
    const halfH = computeCalloutCardHalfHeight(c.lines.length, uiScale);
    const startX = c.screenX;
    const startY = c.screenY + c.slideUpOffsetPx + halfH;
    const targetPlayer = c.targetPlayerId
      ? playersById.get(c.targetPlayerId)
      : undefined;
    const endpoint = resolveCalloutLeaderEndpoint({
      startX,
      startY,
      targetScreenX: c.targetScreenX,
      targetScreenY: c.targetScreenY,
      targetPlayer,
      uiScale,
    });
    return [{ callout: c, startX, startY, endpoint }];
  });
  const badgeLayouts = resolveFocusBadgeLayouts(badgePlayers, uiScale, {
    canvasWidth: width,
    canvasHeight: height,
    ball,
    loftedArrows,
    areaZoneCenters,
    callouts,
    calloutLeaders: resolvedLeaders.map((l) => ({
      x1: l.startX,
      y1: l.startY,
      x2: l.endpoint.x,
      y2: l.endpoint.y,
    })),
    preferredSlots: preferredBadgeSlots,
  });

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
      {renderLoftedArrows(loftedArrows, palette, uiScale)}

      {/* 2. Ball */}
      {ball ? renderBall25D(ball, uiScale) : null}

      {/* 2.5 Focus badges layer (above all pins) */}
      {renderFocusBadgesLayer(
        badgeLayouts,
        playersById,
        focusBadgeOpacity,
        palette,
        uiScale,
      )}

      {/* 3. Callout dashed leaders & double-circle anchors */}
      {renderCalloutLeaders(resolvedLeaders, palette, uiScale)}
    </svg>
  );
}
