import { describe, expect, it } from 'vitest';
import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import {
  DEFAULT_GEMINI_MODEL,
  enhancePayloadWithGemini,
} from '../gemini-client';
import { buildPitchLocalSummary } from '../prompt-builder';

function createBasePayload(
  overrides?: Partial<TacticalExportSharePayload>,
): TacticalExportSharePayload {
  return {
    title: 'High Press Trap',
    aspectRatio: '4:5',
    pitchAppearance: undefined,
    photos: {
      p1: 'data:image/png;base64,HUGE_BASE64_PAYLOAD_SHOULD_NOT_BE_SENT',
    },
    scenes: [
      {
        label: 'Setup',
        transitionDurationMs: 0,
        pauseMs: 2000,
        ball: { x: 50, y: 50, visible: true },
        players: [
          {
            id: 'p1',
            team: 'home',
            shirtNo: '9',
            name: 'Striker',
            x: 50,
            y: 45,
          },
          {
            id: 'p2',
            team: 'away',
            shirtNo: '4',
            name: 'CB',
            x: 50,
            y: 65,
          },
        ],
      },
    ],
    ...overrides,
  } as TacticalExportSharePayload;
}

function makeGeminiResponse(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text }],
          },
        },
      ],
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

describe('gemini-client & prompt-builder', () => {
  it('case 1: succeeds on first attempt with default gemini-helium model and x-goog-api-key header', async () => {
    const validPatch = {
      cameraPreset: 'auto_cinematic',
      slides: [
        {
          slideIndex: 0,
          focusPlayerIds: ['p1'],
          arrows: [
            {
              id: 'a1',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              points: [
                { x: 40, y: 40 },
                { x: 60, y: 60 },
              ],
            },
          ],
        },
      ],
    };

    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return makeGeminiResponse(JSON.stringify(validPatch));
    };

    const result = await enhancePayloadWithGemini(createBasePayload(), {
      apiKey: 'test-api-key-123',
      direction: 'Highlight the striker pressing the CB',
      fetchImpl,
    });

    expect(result.attempts).toBe(1);
    expect(result.model).toBe(DEFAULT_GEMINI_MODEL);
    expect(result.model).toBe('gemini-helium');
    expect(result.payload.videoPreset?.renderMode).toBe('tactical_25d');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('models/gemini-helium:generateContent');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('test-api-key-123');
  });

  it('case 2: retries with validation errors when first response has unknown playerId', async () => {
    const badPatch = {
      slides: [
        {
          slideIndex: 0,
          focusPlayerIds: ['non_existent_player'],
        },
      ],
    };
    const fixedPatch = {
      slides: [
        {
          slideIndex: 0,
          focusPlayerIds: ['p1'],
        },
      ],
    };

    const bodies: string[] = [];
    let callCount = 0;
    const fetchImpl: typeof fetch = async (_input, init) => {
      callCount++;
      bodies.push(String(init?.body ?? ''));
      if (callCount === 1) {
        return makeGeminiResponse(JSON.stringify(badPatch));
      }
      return makeGeminiResponse(JSON.stringify(fixedPatch));
    };

    const result = await enhancePayloadWithGemini(createBasePayload(), {
      apiKey: 'test-key',
      direction: 'Focus on the striker',
      fetchImpl,
    });

    expect(result.attempts).toBe(2);
    expect(callCount).toBe(2);
    expect(bodies[1]).toContain('non_existent_player');
    expect(result.payload.videoPreset?.renderMode).toBe('tactical_25d');
  });

  it('case 3: rejects with clear error message after 3 consecutive validation failures', async () => {
    const badPatch = {
      slides: [
        {
          slideIndex: 0,
          focusPlayerIds: ['still_missing'],
        },
      ],
    };

    let callCount = 0;
    const fetchImpl: typeof fetch = async () => {
      callCount++;
      return makeGeminiResponse(JSON.stringify(badPatch));
    };

    await expect(
      enhancePayloadWithGemini(createBasePayload(), {
        apiKey: 'test-key',
        direction: 'Focus on striker',
        fetchImpl,
      }),
    ).rejects.toThrow(/failed validation after 3 attempts/i);
    expect(callCount).toBe(3);
  });

  it('case 4: buildPitchLocalSummary omits base64 photos and outputs pitch-local 0..100 coords', () => {
    const summary = buildPitchLocalSummary(createBasePayload());
    const serialized = JSON.stringify(summary);

    expect(serialized).not.toContain('HUGE_BASE64_PAYLOAD_SHOULD_NOT_BE_SENT');
    expect(serialized).not.toContain('photos');
    expect(summary.title).toBe('High Press Trap');
    expect(summary.aspectRatio).toBe('4:5');
    expect(summary.slides).toHaveLength(1);
    expect(summary.slides[0].players).toHaveLength(2);
    expect(summary.slides[0].ball.x).toBeGreaterThanOrEqual(0);
    expect(summary.slides[0].ball.x).toBeLessThanOrEqual(100);
    expect(summary.slides[0].ball.y).toBeGreaterThanOrEqual(0);
    expect(summary.slides[0].ball.y).toBeLessThanOrEqual(100);
  });

  it('case 5: retries transient 503 twice with exponential backoff without consuming validation attempts', async () => {
    const validPatch = {
      slides: [
        {
          slideIndex: 0,
          focusPlayerIds: ['p1'],
        },
      ],
    };

    const sleepDelays: number[] = [];
    let callCount = 0;
    const fetchImpl: typeof fetch = async () => {
      callCount++;
      if (callCount <= 2) {
        return new Response('Service Unavailable', {
          status: 503,
          statusText: 'Service Unavailable',
        });
      }
      return makeGeminiResponse(JSON.stringify(validPatch));
    };

    const result = await enhancePayloadWithGemini(createBasePayload(), {
      apiKey: 'test-key',
      direction: 'Focus on striker',
      fetchImpl,
      sleepImpl: async (ms) => {
        sleepDelays.push(ms);
      },
    });

    expect(result.attempts).toBe(1);
    expect(callCount).toBe(3);
    expect(sleepDelays).toEqual([2000, 4000]);
  });

  it('case 6: rejects when 429 exceeds maxTransientRetries', async () => {
    const sleepDelays: number[] = [];
    let callCount = 0;
    const fetchImpl: typeof fetch = async () => {
      callCount++;
      return new Response('Too Many Requests', {
        status: 429,
        statusText: 'Too Many Requests',
      });
    };

    await expect(
      enhancePayloadWithGemini(createBasePayload(), {
        apiKey: 'test-key',
        direction: 'Focus on striker',
        maxTransientRetries: 2,
        fetchImpl,
        sleepImpl: async (ms) => {
          sleepDelays.push(ms);
        },
      }),
    ).rejects.toThrow(/Gemini API request failed \(429/);

    expect(callCount).toBe(3);
    expect(sleepDelays).toEqual([2000, 4000]);
  });

  it('case 7: does not retry non-transient 404 error and never calls sleepImpl', async () => {
    const sleepDelays: number[] = [];
    let callCount = 0;
    const fetchImpl: typeof fetch = async () => {
      callCount++;
      return new Response('Not Found', {
        status: 404,
        statusText: 'Not Found',
      });
    };

    await expect(
      enhancePayloadWithGemini(createBasePayload(), {
        apiKey: 'test-key',
        direction: 'Focus on striker',
        fetchImpl,
        sleepImpl: async (ms) => {
          sleepDelays.push(ms);
        },
      }),
    ).rejects.toThrow(/Gemini API request failed \(404/);

    expect(callCount).toBe(1);
    expect(sleepDelays).toEqual([]);
  });

  it('case 8: respects Retry-After header seconds and caps delay at 30000ms', async () => {
    const validPatch = {
      slides: [
        {
          slideIndex: 0,
          focusPlayerIds: ['p1'],
        },
      ],
    };

    const sleepDelays: number[] = [];
    let callCount = 0;
    const fetchImpl: typeof fetch = async () => {
      callCount++;
      if (callCount === 1) {
        return new Response('Rate limited', {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '10' },
        });
      }
      if (callCount === 2) {
        return new Response('Rate limited', {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '60' },
        });
      }
      return makeGeminiResponse(JSON.stringify(validPatch));
    };

    const result = await enhancePayloadWithGemini(createBasePayload(), {
      apiKey: 'test-key',
      direction: 'Focus on striker',
      fetchImpl,
      sleepImpl: async (ms) => {
        sleepDelays.push(ms);
      },
    });

    expect(result.attempts).toBe(1);
    expect(callCount).toBe(3);
    expect(sleepDelays).toEqual([10_000, 30_000]);
  });
});
