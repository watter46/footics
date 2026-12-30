import type { TacticalSceneLike } from '@/lib/tactical/export/share-payload';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { Ai25DArrowPatch } from './patch-schema';

export type TrajectoryInfo = {
  readonly controlPoint?: { readonly x: number; readonly y: number };
  readonly curveOffset?: number;
};

export type NormPoint = {
  x: ReturnType<typeof clampToScreenNorm>;
  y: ReturnType<typeof clampToScreenNorm>;
};

export function getTrajectoryFromScene(
  scene: TacticalSceneLike | undefined,
  arrow: Ai25DArrowPatch,
): TrajectoryInfo | undefined {
  if (!scene) return undefined;
  const target =
    arrow.kind === 'pass'
      ? scene.ball
      : arrow.sourcePlayerId && scene.players
        ? Array.isArray(scene.players)
          ? scene.players.find(
              (p) => p && String(p.id) === arrow.sourcePlayerId,
            )
          : (scene.players[arrow.sourcePlayerId] ??
            Object.values(scene.players).find(
              (p) => p && String(p.id) === arrow.sourcePlayerId,
            ))
        : undefined;
  if (!target || typeof target !== 'object') return undefined;
  const traj = (target as { trajectory?: unknown }).trajectory;
  return traj && typeof traj === 'object'
    ? (traj as TrajectoryInfo)
    : undefined;
}

export function resolveInheritedControlPoint(
  scene: TacticalSceneLike | undefined,
  arrow: Ai25DArrowPatch,
  screenPoints: readonly { readonly x: number; readonly y: number }[],
): NormPoint | undefined {
  const traj = getTrajectoryFromScene(scene, arrow);
  if (!traj) return undefined;

  if (
    traj.controlPoint &&
    typeof traj.controlPoint.x === 'number' &&
    Number.isFinite(traj.controlPoint.x) &&
    typeof traj.controlPoint.y === 'number' &&
    Number.isFinite(traj.controlPoint.y)
  ) {
    return {
      x: clampToScreenNorm(traj.controlPoint.x),
      y: clampToScreenNorm(traj.controlPoint.y),
    };
  }

  if (
    typeof traj.curveOffset === 'number' &&
    Number.isFinite(traj.curveOffset) &&
    traj.curveOffset !== 0 &&
    screenPoints.length >= 2
  ) {
    const start = screenPoints[0];
    const end = screenPoints[screenPoints.length - 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) {
      const nx = -dy / len;
      const ny = dx / len;
      return {
        x: clampToScreenNorm((start.x + end.x) * 0.5 + nx * traj.curveOffset),
        y: clampToScreenNorm((start.y + end.y) * 0.5 + ny * traj.curveOffset),
      };
    }
  }
  return undefined;
}
