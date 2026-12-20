'use client';

import { Circle, Group, Image as KonvaImage, Text } from 'react-konva';
import type { DomainPlayer } from '@/lib/types/tactical/domain-entities';

export interface PlayerMarkerCircleProps {
  player: DomainPlayer;
  radius: number;
  numScale: number;
  isSelected: boolean;
  loadedImage: HTMLImageElement | null;
}

export function PlayerMarkerCircle({
  player,
  radius,
  numScale,
  isSelected,
  loadedImage,
}: PlayerMarkerCircleProps) {
  const customStrokeWidth = player.style.strokeWidth ?? 0;
  const strokeWidth = isSelected ? 3 : customStrokeWidth;
  const stroke = isSelected
    ? '#60a5fa'
    : customStrokeWidth > 0
      ? (player.style.strokeColor ?? '#ffffff')
      : 'transparent';
  const photoClipRadius = Math.max(0, radius - strokeWidth / 2);

  return (
    <Group>
      <Circle
        radius={radius}
        fill={
          player.style.transparentBackground
            ? 'transparent'
            : player.style.color
        }
        stroke={stroke}
        strokeWidth={strokeWidth}
        shadowColor={isSelected ? '#3b82f6' : 'rgba(0,0,0,0)'}
        shadowBlur={isSelected ? 8 : 0}
        shadowOffset={{ x: 0, y: isSelected ? 2 : 0 }}
        shadowOpacity={isSelected ? 0.6 : 0}
        perfectDrawEnabled={false}
      />

      {/* 選手サークル内の表示: 写真 (insideContent === 'photo' かつ画像がある場合) */}
      {player.style.insideContent === 'photo' && loadedImage ? (
        <Group
          listening={false}
          clipFunc={(ctx) => {
            ctx.arc(0, 0, photoClipRadius, 0, Math.PI * 2, false);
          }}
        >
          <KonvaImage
            image={loadedImage}
            x={-radius}
            y={-radius}
            width={radius * 2}
            height={radius * 2}
            perfectDrawEnabled={false}
            listening={false}
          />
        </Group>
      ) : player.style.insideContent === 'none' ? null : (
        /* 写真がない場合または insideContent === 'number' の場合は背番号を表示 */
        player.shirtNo && (
          <Text
            x={-radius}
            y={-radius}
            width={radius * 2}
            height={radius * 2}
            text={player.shirtNo}
            fontSize={radius * 0.9 * numScale}
            fill="#ffffff"
            align="center"
            verticalAlign="middle"
            fontStyle="bold"
            fontFamily='-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
            listening={false}
            perfectDrawEnabled={false}
          />
        )
      )}
    </Group>
  );
}
