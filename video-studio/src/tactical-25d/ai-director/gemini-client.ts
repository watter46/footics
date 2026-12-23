/**
 * Zero-dependency Gemini REST client for 2.5D AI direction generation.
 * Uses Node 22 standard `fetch` (DI-injectable for tests) and retries automatically
 * with validation feedback when JSON parsing or deterministic checks fail.
 */

import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import type { PinOverlapWarning } from '../pin-validator';
import { applyAndValidateAi25DPatch } from './apply-and-validate';
import {
  buildAi25DRetryPrompt,
  buildAi25DSystemPrompt,
  buildAi25DUserPrompt,
  buildPitchLocalSummary,
} from './prompt-builder';

export const DEFAULT_GEMINI_MODEL = 'gemini-helium' as const;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_MAX_TRANSIENT_RETRIES = 3;
const TRANSIENT_RETRY_BASE_MS = 2000;
const MAX_TRANSIENT_RETRY_DELAY_MS = 30_000;
const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models';

export interface EnhanceWithGeminiOptions {
  readonly apiKey: string;
  readonly direction: string;
  readonly model?: string;
  readonly maxRetries?: number;
  readonly maxTransientRetries?: number;
  readonly fetchImpl?: typeof fetch;
  readonly sleepImpl?: (ms: number) => Promise<void>;
}

export interface EnhanceWithGeminiResult {
  readonly payload: TacticalExportSharePayload;
  readonly attempts: number;
  readonly model: string;
  readonly pinWarnings: readonly PinOverlapWarning[];
}

interface GeminiContentTurn {
  readonly role: 'user' | 'model';
  readonly parts: ReadonlyArray<{ readonly text: string }>;
}

interface GeminiApiResponse {
  readonly candidates?: ReadonlyArray<{
    readonly content?: {
      readonly parts?: ReadonlyArray<{ readonly text?: string }>;
    };
  }>;
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1] !== undefined) {
    return fenced[1].trim();
  }
  return trimmed;
}

function extractResponseText(data: GeminiApiResponse): string {
  const parts = data.candidates?.[0]?.content?.parts;
  if (!parts || parts.length === 0) {
    return '';
  }
  return parts
    .map((p) => p.text ?? '')
    .join('')
    .trim();
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 503;
}

function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }
  const trimmed = headerValue.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return parsed > 0 ? parsed : null;
}

function computeTransientRetryDelayMs(
  retryIndex: number,
  retryAfterHeader: string | null,
): number {
  const backoffMs = TRANSIENT_RETRY_BASE_MS * 2 ** retryIndex;
  const retryAfterSec = parseRetryAfterSeconds(retryAfterHeader);
  if (retryAfterSec !== null) {
    return Math.min(
      MAX_TRANSIENT_RETRY_DELAY_MS,
      Math.max(backoffMs, retryAfterSec * 1000),
    );
  }
  return backoffMs;
}

async function fetchWithTransientRetry(
  fetchFn: typeof fetch,
  endpoint: string,
  init: RequestInit,
  maxTransientRetries: number,
  sleepFn: (ms: number) => Promise<void>,
): Promise<Response> {
  for (let retryIndex = 0; ; retryIndex++) {
    const response = await fetchFn(endpoint, init);
    if (response.ok) {
      return response;
    }

    if (
      isTransientStatus(response.status) &&
      retryIndex < maxTransientRetries
    ) {
      await response.body?.cancel().catch(() => undefined);
      const delayMs = computeTransientRetryDelayMs(
        retryIndex,
        response.headers.get('Retry-After'),
      );
      console.warn(
        `[gemini-client] Gemini API returned HTTP ${response.status}; retrying in ${(delayMs / 1000).toFixed(1)}s (retry ${retryIndex + 1}/${maxTransientRetries})`,
      );
      await sleepFn(delayMs);
      continue;
    }

    const errBody = await response.text().catch(() => '');
    throw new Error(
      `Gemini API request failed (${response.status} ${response.statusText}): ${errBody}`,
    );
  }
}

export async function enhancePayloadWithGemini(
  basePayload: TacticalExportSharePayload,
  options: EnhanceWithGeminiOptions,
): Promise<EnhanceWithGeminiResult> {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is required for AI 2.5D direction.');
  }

  const direction = options.direction.trim();
  if (!direction) {
    throw new Error('AI direction text must not be empty.');
  }

  const model =
    (options.model ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
  const maxTransientRetries = Math.max(
    0,
    options.maxTransientRetries ?? DEFAULT_MAX_TRANSIENT_RETRIES,
  );
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const sleepFn = options.sleepImpl ?? defaultSleep;
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  const summary = buildPitchLocalSummary(basePayload);
  const systemPrompt = buildAi25DSystemPrompt();
  const contents: GeminiContentTurn[] = [
    {
      role: 'user',
      parts: [{ text: buildAi25DUserPrompt(summary, direction) }],
    },
  ];

  let lastErrors: readonly string[] = [];

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    const response = await fetchWithTransientRetry(
      fetchFn,
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents,
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.25,
          },
        }),
      },
      maxTransientRetries,
      sleepFn,
    );

    const data = (await response.json()) as GeminiApiResponse;
    const rawText = extractResponseText(data);
    const jsonText = extractJsonText(rawText);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(jsonText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastErrors = [`json_parse: ${msg}`];
      contents.push({ role: 'model', parts: [{ text: rawText || '(empty)' }] });
      contents.push({
        role: 'user',
        parts: [{ text: buildAi25DRetryPrompt(lastErrors) }],
      });
      continue;
    }

    const applied = applyAndValidateAi25DPatch(basePayload, parsedJson);
    if (applied.ok && applied.payload) {
      return {
        payload: applied.payload,
        attempts: attempt,
        model,
        pinWarnings: applied.pinWarnings,
      };
    }

    lastErrors = applied.errors;
    contents.push({ role: 'model', parts: [{ text: jsonText }] });
    contents.push({
      role: 'user',
      parts: [{ text: buildAi25DRetryPrompt(lastErrors) }],
    });
  }

  throw new Error(
    `AI 2.5D patch failed validation after ${maxRetries + 1} attempts:\n${lastErrors.map((e) => `- ${e}`).join('\n')}`,
  );
}
