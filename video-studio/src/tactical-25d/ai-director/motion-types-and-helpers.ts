/**
 * Types and pure coordinate/entity extraction helpers for tactical 2.5D
 * motion summary generation. Zero React/DOM/LLM dependencies.
 */

import type {
  TacticalExportSharePayload,
  TacticalMatchMeta,
} from '@/lib/tactical/export/share-payload';
import type { PitchTransform } from '@/lib/types/tactical/camera-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import { screenNormToPitchLocal } from '../projection';

export interface MotionTrajectorySummary {
  readonly type: 'straight' | 'arc_left' | 'arc_right' | 'custom';
  readonly controlPoint?: { readonly x: number; readonly y: number };
  readonly curveOffset?: number;
  readonly lofted?: boolean;
}

export interface MotionPlayerPoint {
  readonly id: string;
  readonly team: 'home' | 'away' | 'neutral';
  readonly shirtNo?: string;
  readonly name?: string;
  readonly x: number;
  readonly y: number;
  readonly trajectory?: MotionTrajectorySummary;
}

export interface MotionSlideSummary {
  readonly slideIndex: number;
  readonly label?: string;
  readonly transitionDurationMs: number;
  readonly pauseMs: number;
  readonly durationMs: number;
  readonly ball: {
    readonly x: number;
    readonly y: number;
    readonly visible: boolean;
    readonly trajectory?: MotionTrajectorySummary;
  };
  readonly pitchTransform?: PitchTransform;
  readonly players: readonly MotionPlayerPoint[];
}

export interface PlayerMovementDelta {
  readonly playerId: string;
  readonly team: 'home' | 'away' | 'neutral';
  readonly shirtNo?: string;
  readonly name?: string;
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  readonly dx: number;
  readonly dy: number;
  readonly distance: number;
  readonly trajectory?: MotionTrajectorySummary;
}

export interface SlideTransitionMotion {
  readonly fromSlideIndex: number;
  readonly toSlideIndex: number;
  readonly movedPlayers: readonly PlayerMovementDelta[];
  readonly ballMotion: {
    readonly from: { readonly x: number; readonly y: number };
    readonly to: { readonly x: number; readonly y: number };
    readonly distance: number;
    readonly moved: boolean;
    readonly fromNearestPlayerId?: string;
    readonly toNearestPlayerId?: string;
    readonly trajectory?: MotionTrajectorySummary;
  };
}

export interface MotionSummary {
  readonly title: string;
  readonly aspectRatio: AspectRatio;
  readonly playerMoveThreshold: number;
  readonly matchMeta?: TacticalMatchMeta;
  readonly slides: readonly MotionSlideSummary[];
  readonly transitions: readonly SlideTransitionMotion[];
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function normalizeTeam(raw: unknown): 'home' | 'away' | 'neutral' {
  if (raw === 'away') return 'away';
  if (raw === 'neutral') return 'neutral';
  return 'home';
}

export function extractTrajectory(
  raw: unknown,
  aspectRatio: AspectRatio,
): MotionTrajectorySummary | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const traj = raw as {
    type?: unknown;
    controlPoint?: unknown;
    curveOffset?: unknown;
    lofted?: unknown;
  };
  const type =
    traj.type === 'arc_left' ||
    traj.type === 'arc_right' ||
    traj.type === 'custom' ||
    traj.type === 'straight'
      ? traj.type
      : 'straight';

  let controlPoint: { readonly x: number; readonly y: number } | undefined;
  if (traj.controlPoint && typeof traj.controlPoint === 'object') {
    const cp = traj.controlPoint as { x?: unknown; y?: unknown };
    if (
      typeof cp.x === 'number' &&
      Number.isFinite(cp.x) &&
      typeof cp.y === 'number' &&
      Number.isFinite(cp.y)
    ) {
      const pitchCp = screenNormToPitchLocal({ x: cp.x, y: cp.y }, aspectRatio);
      controlPoint = { x: round1(pitchCp.x), y: round1(pitchCp.y) };
    }
  }

  const curveOffset =
    typeof traj.curveOffset === 'number' && Number.isFinite(traj.curveOffset)
      ? traj.curveOffset
      : undefined;
  const lofted = typeof traj.lofted === 'boolean' ? traj.lofted : undefined;

  return {
    type,
    ...(controlPoint !== undefined ? { controlPoint } : {}),
    ...(curveOffset !== undefined ? { curveOffset } : {}),
    ...(lofted !== undefined ? { lofted } : {}),
  };
}

export function extractPlayers(
  rawPlayers: TacticalExportSharePayload['scenes'][number]['players'],
  aspectRatio: AspectRatio,
): readonly MotionPlayerPoint[] {
  if (!rawPlayers) return [];
  const entries = Array.isArray(rawPlayers)
    ? rawPlayers.map((p) => [String(p.id ?? ''), p] as const)
    : Object.entries(rawPlayers);

  const result: MotionPlayerPoint[] = [];
  for (const [fallbackId, p] of entries) {
    if (p.area === 'bench') continue;

    const id = p.id !== undefined ? String(p.id) : fallbackId;
    const pitch = screenNormToPitchLocal(
      { x: toFiniteNumber(p.x, 50), y: toFiniteNumber(p.y, 50) },
      aspectRatio,
    );
    const shirtNo =
      p.shirtNo !== undefined && p.shirtNo !== null
        ? String(p.shirtNo)
        : undefined;
    const name = typeof p.name === 'string' && p.name ? p.name : undefined;
    const trajectory = extractTrajectory(p.trajectory, aspectRatio);

    result.push({
      id,
      team: normalizeTeam(p.team),
      ...(shirtNo !== undefined ? { shirtNo } : {}),
      ...(name !== undefined ? { name } : {}),
      x: round1(pitch.x),
      y: round1(pitch.y),
      ...(trajectory !== undefined ? { trajectory } : {}),
    });
  }

  return result;
}

export function findNearestPlayerId(
  ball: { readonly x: number; readonly y: number },
  players: readonly MotionPlayerPoint[],
  maxDistance: number,
): string | undefined {
  let nearestId: string | undefined;
  let nearestDist = maxDistance;

  for (const player of players) {
    const dist = Math.hypot(player.x - ball.x, player.y - ball.y);
    if (dist <= nearestDist) {
      nearestDist = dist;
      nearestId = player.id;
    }
  }

  return nearestId;
}
