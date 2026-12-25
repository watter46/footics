import { describe, expect, it } from 'vitest';
import type { TacticalExportSharePayload } from '../../../../../src/lib/tactical/export/share-payload';
import { parsePushShareArgs } from '../push-share-cli';
import {
  DEFAULT_FOOTICS_BASE_URL,
  type FetchLike,
  fetchSharePayload,
  preparePayloadForShareUpload,
  resolveShareEndpointUrl,
  SHARE_API_PATH,
  uploadSharePayload,
} from '../share-client';

function createSamplePayload(
  overrides: Partial<TacticalExportSharePayload> = {},
): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1_700_000_000_000,
    title: 'Sample Tactical Clip',
    scenes: [{ id: 'scene-1', players: [] }],
    orientation: 'horizontal',
    teamVisibility: 'both',
    photos: {},
    resolution: '1080p',
    exportFps: 60,
    aspectRatio: '16:9',
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('share-client', () => {
  it('normalizes default, trailing slash, full endpoint, and env base URLs', () => {
    expect(resolveShareEndpointUrl()).toBe(
      `${DEFAULT_FOOTICS_BASE_URL}${SHARE_API_PATH}`,
    );
    expect(resolveShareEndpointUrl('https://example.com///')).toBe(
      `https://example.com${SHARE_API_PATH}`,
    );
    expect(
      resolveShareEndpointUrl(`https://example.com${SHARE_API_PATH}/`),
    ).toBe(`https://example.com${SHARE_API_PATH}`);
    expect(resolveShareEndpointUrl('   ', 'https://env.example.com/')).toBe(
      `https://env.example.com${SHARE_API_PATH}`,
    );
  });

  it('advances createdAt past payload.createdAt without mutating the source', () => {
    const original = createSamplePayload({ createdAt: 5000 });
    const updated = preparePayloadForShareUpload(original, 4000);

    expect(updated.createdAt).toBe(5001);
    expect(original.createdAt).toBe(5000);
    expect(updated).not.toBe(original);
  });

  it('fetches latest share payload via list then detail API and throws when empty', async () => {
    const calls: string[] = [];
    const sample = createSamplePayload({ createdAt: 1234 });
    const fetchImpl: FetchLike = async (input) => {
      const url = String(input);
      calls.push(url);
      if (calls.length === 1) {
        return jsonResponse({
          success: true,
          items: [{ shareId: 'latest-id-1' }],
        });
      }
      return jsonResponse({ success: true, data: sample });
    };

    const result = await fetchSharePayload({
      shareId: 'latest',
      baseUrl: 'https://example.com',
      fetchImpl,
    });

    expect(calls).toEqual([
      `https://example.com${SHARE_API_PATH}`,
      `https://example.com${SHARE_API_PATH}?id=latest-id-1`,
    ]);
    expect(result.shareId).toBe('latest-id-1');
    expect(result.payload.title).toBe('Sample Tactical Clip');

    const emptyFetch: FetchLike = async () =>
      jsonResponse({ success: true, items: [] });
    await expect(
      fetchSharePayload({
        shareId: 'latest',
        baseUrl: 'https://example.com',
        fetchImpl: emptyFetch,
      }),
    ).rejects.toThrow('Share API returned no items');
  });

  it('fetches a specific shareId directly and surfaces 404 error message', async () => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async (input) => {
      calls.push(String(input));
      return jsonResponse({ error: 'Not found' }, 404);
    };

    await expect(
      fetchSharePayload({
        shareId: 'abc1234567',
        baseUrl: 'https://example.com',
        fetchImpl,
      }),
    ).rejects.toThrow('Not found');

    expect(calls).toEqual([
      `https://example.com${SHARE_API_PATH}?id=abc1234567`,
    ]);
  });

  it('uploads payload with updated createdAt and User-Agent header', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    const capturedBodies: Array<Record<string, unknown>> = [];

    const fetchImpl: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBodies.push(
        JSON.parse(String(init?.body)) as Record<string, unknown>,
      );
      return jsonResponse({
        success: true,
        shareId: 'uploaded-99',
        expiresInSeconds: 3600,
      });
    };

    const payload = createSamplePayload({ createdAt: 9000 });
    const result = await uploadSharePayload(payload, {
      baseUrl: 'https://example.com',
      nowMs: 8000,
      fetchImpl,
    });

    expect(capturedUrl).toBe(`https://example.com${SHARE_API_PATH}`);
    expect(capturedHeaders['User-Agent']).toContain('FooticsStudioCli');
    expect(capturedHeaders['Content-Type']).toBe('application/json');
    expect(capturedBodies[0]?.createdAt).toBe(9001);
    expect(result).toEqual({
      shareId: 'uploaded-99',
      expiresInSeconds: 3600,
      createdAt: 9001,
    });
  });

  it('parses push-share CLI args and throws when --input is missing', () => {
    expect(parsePushShareArgs(['--input', '/tmp/enhanced.json'])).toEqual({
      input: '/tmp/enhanced.json',
    });
    expect(
      parsePushShareArgs([
        '--input',
        '/tmp/enhanced.json',
        '--base-url',
        'https://example.com',
      ]),
    ).toEqual({
      input: '/tmp/enhanced.json',
      baseUrl: 'https://example.com',
    });
    expect(() => parsePushShareArgs([])).toThrow('--input');
  });
});
