import type React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  ResolvedBillboardBallItem,
  ResolvedBillboardPlayerItem,
} from '@/lib/tactical/compiler/scene-graph-dto';
import { SOCCER_BALL_SVG } from '@/lib/tactical/shared/soccer-ball-svg';
import {
  resolveTacticalVideoFrame,
  resolveTacticalVideoMetadata,
  type TacticalVideoProps,
} from './tactical-video-adapter';

const BALL_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(SOCCER_BALL_SVG)}`;

function renderPlayer(item: ResolvedBillboardPlayerItem): React.JSX.Element {
  const { player, positionPx, radiusPx, opacity } = item;
  const { style, shirtNo, name } = player;
  const fillColor = style.transparentBackground ? 'none' : style.color;
  const strokeColor = style.strokeColor ?? '#ffffff';
  const strokeWidth = style.strokeWidth ?? 2;
  const showNumber = style.insideContent === 'number' && Boolean(shirtNo);
  const bottomText =
    style.bottomLabel === 'name'
      ? name
      : style.bottomLabel === 'number'
        ? shirtNo
        : undefined;

  return (
    <g
      key={item.id}
      transform={`translate(${positionPx.x}, ${positionPx.y})`}
      opacity={opacity}
    >
      <circle
        r={radiusPx}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
      />
      {showNumber ? (
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize={radiusPx * 0.9}
          fontWeight={700}
          fontFamily="sans-serif"
        >
          {shirtNo}
        </text>
      ) : null}
      {bottomText ? (
        <text
          y={radiusPx + radiusPx * 0.85}
          textAnchor="middle"
          fill="#ffffff"
          fontSize={radiusPx * 0.65}
          fontWeight={600}
          fontFamily="sans-serif"
        >
          {bottomText}
        </text>
      ) : null}
    </g>
  );
}

function renderBall(item: ResolvedBillboardBallItem): React.JSX.Element {
  const size = item.radiusPx * 2;
  return (
    <image
      key={`ball-${item.positionPx.x}-${item.positionPx.y}`}
      href={BALL_DATA_URI}
      x={item.positionPx.x - item.radiusPx}
      y={item.positionPx.y - item.radiusPx}
      width={size}
      height={size}
      opacity={item.opacity}
    />
  );
}

export function TacticalBoardComposition(
  props: TacticalVideoProps,
): React.JSX.Element {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const metadata = resolveTacticalVideoMetadata(props);
  const resolved = resolveTacticalVideoFrame(
    metadata.phase,
    frame,
    width,
    height,
    fps,
    metadata.pitchAppearance,
  );
  const pitchDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(resolved.pitchSvg)}`;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: resolved.pitchBackgroundColor,
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={resolved.viewBox}
        preserveAspectRatio="xMidYMid meet"
      >
        <image x={0} y={0} width={width} height={height} href={pitchDataUri} />
        {resolved.sceneGraph.billboardItems.map((item) => {
          if (!item.visible || item.kind === 'text') {
            return null;
          }
          if (item.kind === 'player') {
            return renderPlayer(item);
          }
          return renderBall(item);
        })}
      </svg>
    </AbsoluteFill>
  );
}
