import type React from 'react';
import type { SelectedObject } from '@/features/tactical-unified/core/types';
import type { CanvasNodesRegistry } from '@/features/tactical-unified/core/utils/canvas-registry';
import { selectDomainActiveSlide } from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import {
  type HudOffsetRect,
  type HudTarget,
  resolveHudTarget,
} from './hud-targets';

export interface UseHudPositionProps {
  selected?: SelectedObject;
  stageSize: { width: number; height: number };
  pitchRect?: { x: number; y: number; width: number; height: number };
  nodesRegistryRef?: React.MutableRefObject<CanvasNodesRegistry>;
  resolveExtraTarget?: (
    selected: SelectedObject,
    offset: HudOffsetRect,
  ) => HudTarget | null;
}

export interface HudPosition {
  targetX: number;
  targetY: number;
  targetHeight: number;
  isBelow: boolean;
}

export function useHudPosition({
  selected,
  stageSize,
  pitchRect,
  nodesRegistryRef,
  resolveExtraTarget,
}: UseHudPositionProps): HudPosition | null {
  const activePhaseId = useSessionStore((s) => s.activePhaseId);
  const activeSlideId = useSessionStore((s) => s.activeSlideId);
  const activeSlide = useDocumentStore((s) =>
    selectDomainActiveSlide(s.project, activePhaseId, activeSlideId),
  );

  if (!selected) return null;

  const players = activeSlide?.players ?? [];
  const arrows = activeSlide?.arrows ?? [];
  const zones = activeSlide?.zones ?? [];
  const texts = activeSlide?.texts ?? [];

  const offset = pitchRect ?? {
    x: 0,
    y: 0,
    width: stageSize.width,
    height: stageSize.height,
  };

  const target = resolveHudTarget({
    selected,
    offset,
    nodesRegistryRef,
    data: { players, arrows, zones, texts },
    resolveExtraTarget,
  });

  if (!target) return null;

  return {
    targetX: target.x,
    targetY: target.y,
    targetHeight: target.height,
    isBelow: target.y - target.height / 2 < 86,
  };
}
