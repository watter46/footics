/**
 * Pure deterministic motion summary extractor for tactical 2.5D AI direction.
 * Converts screen-normalized coordinates to pitch-local (0..100), strips bench
 * players and base64 photos, and computes player/ball movement deltas across
 * adjacent slides. Zero React/DOM/LLM dependencies.
 */

import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import type { PitchTransform } from '@/lib/types/tactical/camera-config';
import { screenNormToPitchLocal } from '../projection';
import {
  extractPlayers,
  extractTrajectory,
  findNearestPlayerId,
  type MotionPlayerPoint,
  type MotionSlideSummary,
  type MotionSummary,
  type MotionTrajectorySummary,
  type PlayerMovementDelta,
  round1,
  type SlideTransitionMotion,
  toFiniteNumber,
} from './motion-types-and-helpers';

export type {
  MotionPlayerPoint,
  MotionSlideSummary,
  MotionSummary,
  MotionTrajectorySummary,
  PlayerMovementDelta,
  SlideTransitionMotion,
};

const DEFAULT_PLAYER_MOVE_THRESHOLD = 3.0;
const DEFAULT_BALL_OWNER_THRESHOLD = 8.0;
const BALL_MOVED_THRESHOLD = 1.0;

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
      ...(toPlayer.trajectory !== undefined
        ? { trajectory: toPlayer.trajectory }
        : {}),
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
      ...(toSlide.ball.trajectory !== undefined
        ? { trajectory: toSlide.ball.trajectory }
        : {}),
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
          ? (scene.ball as {
              x?: unknown;
              y?: unknown;
              visible?: unknown;
              trajectory?: unknown;
            })
          : undefined;
      const ballPitch = screenNormToPitchLocal(
        {
          x: toFiniteNumber(rawBall?.x, 50),
          y: toFiniteNumber(rawBall?.y, 50),
        },
        aspectRatio,
      );
      const ballTrajectory = extractTrajectory(
        rawBall?.trajectory,
        aspectRatio,
      );
      const pitchTransform =
        scene.pitchTransform && typeof scene.pitchTransform === 'object'
          ? (scene.pitchTransform as PitchTransform)
          : undefined;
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
          ...(ballTrajectory !== undefined
            ? { trajectory: ballTrajectory }
            : {}),
        },
        ...(pitchTransform !== undefined ? { pitchTransform } : {}),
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
    ...(payload.matchMeta !== undefined
      ? { matchMeta: payload.matchMeta }
      : {}),
    slides,
    transitions,
  };
}
