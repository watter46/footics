/**
 * Pure deterministic motion summary extractor for tactical 2.5D AI direction.
 * Converts screen-normalized coordinates to pitch-local (0..100), strips bench
 * players and base64 photos, and computes player/ball movement deltas across
 * adjacent slides. Zero React/DOM/LLM dependencies.
 */

import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import { screenNormToPitchLocal } from '../projection';

export interface MotionPlayerPoint {
  readonly id: string;
  readonly team: 'home' | 'away' | 'neutral';
  readonly shirtNo?: string;
  readonly name?: string;
  readonly x: number;
  readonly y: number;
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
  };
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
  };
}

export interface MotionSummary {
  readonly title: string;
  readonly aspectRatio: AspectRatio;
  readonly playerMoveThreshold: number;
  readonly slides: readonly MotionSlideSummary[];
  readonly transitions: readonly SlideTransitionMotion[];
}

const DEFAULT_PLAYER_MOVE_THRESHOLD = 3.0;
const DEFAULT_BALL_OWNER_THRESHOLD = 8.0;
const BALL_MOVED_THRESHOLD = 1.0;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeTeam(raw: unknown): 'home' | 'away' | 'neutral' {
  if (raw === 'away') return 'away';
  if (raw === 'neutral') return 'neutral';
  return 'home';
}

function extractPlayers(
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

    result.push({
      id,
      team: normalizeTeam(p.team),
      ...(shirtNo !== undefined ? { shirtNo } : {}),
      ...(name !== undefined ? { name } : {}),
      x: round1(pitch.x),
      y: round1(pitch.y),
    });
  }

  return result;
}

function findNearestPlayerId(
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

function computeSlideTransition(
  fromSlide: MotionSlideSummary,
  toSlide: MotionSlideSummary,
  playerMoveThreshold: number,
  ballOwnerThreshold: number,
): SlideTransitionMotion {
  const toPlayerMap = new Map<string, MotionPlayerPoint>();
  for (const p of toSlide.players) {
    toPlayerMap.set(p.id, p);
  }

  const movedPlayers: PlayerMovementDelta[] = [];
  for (const fromPlayer of fromSlide.players) {
    const toPlayer = toPlayerMap.get(fromPlayer.id);
    if (!toPlayer) continue;

    const dx = round1(toPlayer.x - fromPlayer.x);
    const dy = round1(toPlayer.y - fromPlayer.y);
    const distance = round1(
      Math.hypot(toPlayer.x - fromPlayer.x, toPlayer.y - fromPlayer.y),
    );
    if (distance < playerMoveThreshold) continue;

    movedPlayers.push({
      playerId: fromPlayer.id,
      team: fromPlayer.team,
      ...(fromPlayer.shirtNo !== undefined
        ? { shirtNo: fromPlayer.shirtNo }
        : {}),
      ...(fromPlayer.name !== undefined ? { name: fromPlayer.name } : {}),
      from: { x: fromPlayer.x, y: fromPlayer.y },
      to: { x: toPlayer.x, y: toPlayer.y },
      dx,
      dy,
      distance,
    });
  }

  movedPlayers.sort((a, b) => b.distance - a.distance);

  const ballDist = round1(
    Math.hypot(
      toSlide.ball.x - fromSlide.ball.x,
      toSlide.ball.y - fromSlide.ball.y,
    ),
  );
  const fromNearestPlayerId = findNearestPlayerId(
    fromSlide.ball,
    fromSlide.players,
    ballOwnerThreshold,
  );
  const toNearestPlayerId = findNearestPlayerId(
    toSlide.ball,
    toSlide.players,
    ballOwnerThreshold,
  );

  return {
    fromSlideIndex: fromSlide.slideIndex,
    toSlideIndex: toSlide.slideIndex,
    movedPlayers,
    ballMotion: {
      from: { x: fromSlide.ball.x, y: fromSlide.ball.y },
      to: { x: toSlide.ball.x, y: toSlide.ball.y },
      distance: ballDist,
      moved: ballDist >= BALL_MOVED_THRESHOLD,
      ...(fromNearestPlayerId !== undefined ? { fromNearestPlayerId } : {}),
      ...(toNearestPlayerId !== undefined ? { toNearestPlayerId } : {}),
    },
  };
}

export function extractMotionSummary(
  payload: TacticalExportSharePayload,
  options?: {
    readonly playerMoveThreshold?: number;
    readonly ballOwnerThreshold?: number;
  },
): MotionSummary {
  const aspectRatio = payload.aspectRatio;
  const playerMoveThreshold =
    options?.playerMoveThreshold ?? DEFAULT_PLAYER_MOVE_THRESHOLD;
  const ballOwnerThreshold =
    options?.ballOwnerThreshold ?? DEFAULT_BALL_OWNER_THRESHOLD;

  const slides: MotionSlideSummary[] = payload.scenes.map(
    (scene, slideIndex) => {
      const rawBall =
        scene.ball && typeof scene.ball === 'object'
          ? (scene.ball as { x?: unknown; y?: unknown; visible?: unknown })
          : undefined;
      const ballPitch = screenNormToPitchLocal(
        {
          x: toFiniteNumber(rawBall?.x, 50),
          y: toFiniteNumber(rawBall?.y, 50),
        },
        aspectRatio,
      );
      const transitionDurationMs = toFiniteNumber(
        scene.transitionDurationMs,
        0,
      );
      const pauseMs = toFiniteNumber(scene.pauseMs, 0);
      const durationMs = transitionDurationMs + pauseMs;
      const label =
        typeof scene.label === 'string' && scene.label.trim().length > 0
          ? scene.label.trim()
          : undefined;

      return {
        slideIndex,
        ...(label !== undefined ? { label } : {}),
        transitionDurationMs,
        pauseMs,
        durationMs,
        ball: {
          x: round1(ballPitch.x),
          y: round1(ballPitch.y),
          visible: rawBall?.visible !== false,
        },
        players: extractPlayers(scene.players, aspectRatio),
      };
    },
  );

  const transitions: SlideTransitionMotion[] = [];
  for (let i = 0; i < slides.length - 1; i++) {
    transitions.push(
      computeSlideTransition(
        slides[i],
        slides[i + 1],
        playerMoveThreshold,
        ballOwnerThreshold,
      ),
    );
  }

  return {
    title: payload.title ?? '',
    aspectRatio,
    playerMoveThreshold,
    slides,
    transitions,
  };
}
