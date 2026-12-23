/**
 * Builds compact, pitch-local (0..100) summaries and prompts for the Gemini
 * 2.5D AI Director. Strips heavy fields such as base64 `photos` to minimize token usage.
 */

import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import { screenNormToPitchLocal } from '../projection';

export interface PromptContextSummary {
  readonly title: string;
  readonly aspectRatio: AspectRatio;
  readonly slides: ReadonlyArray<{
    readonly slideIndex: number;
    readonly label?: string;
    readonly durationMs: number;
    readonly ball: {
      readonly x: number;
      readonly y: number;
      readonly visible: boolean;
    };
    readonly players: ReadonlyArray<{
      readonly id: string;
      readonly team: 'home' | 'away' | 'neutral';
      readonly shirtNo?: string;
      readonly name?: string;
      readonly x: number;
      readonly y: number;
    }>;
  }>;
}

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
): PromptContextSummary['slides'][number]['players'] {
  if (!rawPlayers) return [];
  const entries = Array.isArray(rawPlayers)
    ? rawPlayers.map((p) => [String(p.id ?? ''), p] as const)
    : Object.entries(rawPlayers);

  return entries.map(([fallbackId, p]) => {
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

    return {
      id,
      team: normalizeTeam(p.team),
      ...(shirtNo !== undefined ? { shirtNo } : {}),
      ...(name !== undefined ? { name } : {}),
      x: round1(pitch.x),
      y: round1(pitch.y),
    };
  });
}

export function buildPitchLocalSummary(
  payload: TacticalExportSharePayload,
): PromptContextSummary {
  const aspectRatio = payload.aspectRatio;
  const slides = payload.scenes.map((scene, slideIndex) => {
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
    const durationMs =
      toFiniteNumber(scene.transitionDurationMs, 0) +
      toFiniteNumber(scene.pauseMs, 0);
    const label =
      typeof scene.label === 'string' && scene.label.trim().length > 0
        ? scene.label.trim()
        : undefined;

    return {
      slideIndex,
      ...(label !== undefined ? { label } : {}),
      durationMs,
      ball: {
        x: round1(ballPitch.x),
        y: round1(ballPitch.y),
        visible: rawBall?.visible !== false,
      },
      players: extractPlayers(scene.players, aspectRatio),
    };
  });

  return {
    title: payload.title ?? '',
    aspectRatio,
    slides,
  };
}

export function buildAi25DSystemPrompt(): string {
  return [
    'You are a football tactical video director producing a JSON patch for a 2.5D tactical board renderer.',
    'Return ONLY a valid JSON object matching Ai25DPatchSchema (no extra keys, no markdown prose).',
    'Strict coordinate rules:',
    '- All pitch coordinates (arrow points, zone x/y/width/height, callout targetPitch) MUST use pitch-local space [0..100].',
    '- Arrow points, zone centers, and callout targetPitch MUST stay inside [2, 98].',
    '- Callout screenX MUST be in [0.05, 0.95] and screenY MUST be in [0.08, 0.85].',
    '- Never output screenNorm coordinates.',
    'Allowed patch fields:',
    '- cameraPreset?: "auto_cinematic" | "static_tilt" | "director_track"',
    '- autoSlideLabelCard?: boolean',
    '- brand?: { prefix: string, rest: string, visible: boolean }',
    '- slides: Array<{ slideIndex, callouts?, arrows?, zones?, focusPlayerIds?, connectLines? }>',
    '  - callouts: { id, lines (1..3 strings), phase: "structure"|"trigger", screenX, screenY, targetPlayerId?, targetPitch?, targetRing? }',
    '  - arrows: { id, kind: "pass"|"move"|"dribble"|"man_mark", curveType?, sourcePlayerId?, targetPlayerId?, points: [{x,y}, ...] }',
    '  - zones: { id, kind: "block"|"danger"|"space", x, y, width, height, rotation?, label?, targetPlayerId? }',
    '  - focusPlayerIds: existing player IDs from that slide',
    '  - connectLines: Array<{ fromPlayerId, toPlayerId }> using existing player IDs from that slide',
    'Use ONLY player IDs that actually exist in the target slide summary.',
    'Do NOT modify or omit base player/ball positions.',
  ].join('\n');
}

export function buildAi25DUserPrompt(
  summary: PromptContextSummary,
  direction: string,
): string {
  return [
    'Direction from user:',
    direction.trim(),
    '',
    'Tactical board summary (pitch-local coordinates 0..100):',
    JSON.stringify(summary),
    '',
    'Generate the Ai25DPatch JSON object now.',
  ].join('\n');
}

export function buildAi25DRetryPrompt(errors: readonly string[]): string {
  const bullets = errors.map((e, i) => `${i + 1}. ${e}`).join('\n');
  return [
    'Your previous JSON patch failed validation with the following errors:',
    bullets,
    '',
    'Fix ALL errors above and return ONLY the corrected Ai25DPatch JSON object.',
  ].join('\n');
}
