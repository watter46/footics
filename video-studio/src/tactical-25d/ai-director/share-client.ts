import {
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
} from '../../../../src/lib/tactical/export/share-payload';

export const DEFAULT_FOOTICS_BASE_URL = 'https://footics.watool.workers.dev';
export const SHARE_API_PATH = '/api/tactical-export/share';

const DEFAULT_USER_AGENT = 'Mozilla/5.0 (compatible; FooticsStudioCli/1.0)';
const DEFAULT_EXPIRES_IN_SECONDS = 86400;

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface FetchSharePayloadOptions {
  readonly shareId?: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: FetchLike;
}

export interface FetchSharePayloadResult {
  readonly shareId: string;
  readonly payload: TacticalExportSharePayload;
}

export interface UploadSharePayloadOptions {
  readonly baseUrl?: string;
  readonly nowMs?: number;
  readonly fetchImpl?: FetchLike;
}

export interface UploadSharePayloadResult {
  readonly shareId: string;
  readonly expiresInSeconds: number;
  readonly createdAt: number;
}

export function resolveShareEndpointUrl(
  baseUrl?: string,
  envBaseUrl?: string,
): string {
  const candidate =
    baseUrl?.trim() || envBaseUrl?.trim() || DEFAULT_FOOTICS_BASE_URL;
  const trimmed = candidate.replace(/\/+$/, '');
  if (trimmed.endsWith(SHARE_API_PATH)) {
    return trimmed;
  }
  return `${trimmed}${SHARE_API_PATH}`;
}

export function preparePayloadForShareUpload(
  payload: TacticalExportSharePayload,
  nowMs: number = Date.now(),
): TacticalExportSharePayload {
  return {
    ...payload,
    createdAt: Math.max(nowMs, payload.createdAt + 1),
  };
}

function getDefaultFetch(): FetchLike {
  return (input, init) => fetch(input, init);
}

function buildHeaders(includeJsonContentType: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': DEFAULT_USER_AGENT,
    Accept: 'application/json',
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function readResponseJson(
  response: Response,
): Promise<Record<string, unknown> | null> {
  try {
    const body = await response.json();
    if (typeof body === 'object' && body !== null) {
      return body as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

async function throwHttpError(
  response: Response,
  context: string,
): Promise<never> {
  const body = await readResponseJson(response);
  const apiError =
    body && typeof body.error === 'string' && body.error.trim().length > 0
      ? body.error.trim()
      : null;
  const detail = apiError ?? (response.statusText || `HTTP ${response.status}`);
  throw new Error(`${context} failed (${response.status}): ${detail}`);
}

export async function fetchSharePayload(
  options: FetchSharePayloadOptions = {},
): Promise<FetchSharePayloadResult> {
  const endpoint = resolveShareEndpointUrl(
    options.baseUrl,
    process.env.FOOTICS_BASE_URL,
  );
  const fetchImpl = options.fetchImpl ?? getDefaultFetch();
  const requestedId = options.shareId?.trim() ?? '';
  const shouldFetchLatest =
    requestedId.length === 0 || requestedId.toLowerCase() === 'latest';

  let resolvedShareId = requestedId;
  if (shouldFetchLatest) {
    const listResponse = await fetchImpl(endpoint, {
      method: 'GET',
      headers: buildHeaders(false),
    });
    if (!listResponse.ok) {
      await throwHttpError(listResponse, 'Share API list');
    }
    const listBody = await readResponseJson(listResponse);
    const items = listBody?.items;
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Share API returned no items');
    }
    const firstItem = items[0] as Record<string, unknown> | null;
    const firstId =
      firstItem && typeof firstItem.shareId === 'string'
        ? firstItem.shareId.trim()
        : '';
    if (!firstId) {
      throw new Error('Share API latest item is missing shareId');
    }
    resolvedShareId = firstId;
  }

  const detailUrl = `${endpoint}?id=${encodeURIComponent(resolvedShareId)}`;
  const detailResponse = await fetchImpl(detailUrl, {
    method: 'GET',
    headers: buildHeaders(false),
  });
  if (!detailResponse.ok) {
    await throwHttpError(detailResponse, `Share API get (${resolvedShareId})`);
  }

  const detailBody = await readResponseJson(detailResponse);
  const rawData = detailBody?.data;
  const payload = TacticalExportSharePayloadSchema.parse(rawData);

  return {
    shareId: resolvedShareId,
    payload,
  };
}

export async function uploadSharePayload(
  payload: TacticalExportSharePayload,
  options: UploadSharePayloadOptions = {},
): Promise<UploadSharePayloadResult> {
  const endpoint = resolveShareEndpointUrl(
    options.baseUrl,
    process.env.FOOTICS_BASE_URL,
  );
  const fetchImpl = options.fetchImpl ?? getDefaultFetch();
  const prepared = preparePayloadForShareUpload(payload, options.nowMs);

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(prepared),
  });
  if (!response.ok) {
    await throwHttpError(response, 'Share API upload');
  }

  const body = await readResponseJson(response);
  const shareId =
    body && typeof body.shareId === 'string' ? body.shareId.trim() : '';
  if (!shareId) {
    throw new Error('Share API upload response is missing shareId');
  }

  const expiresInSeconds =
    body &&
    typeof body.expiresInSeconds === 'number' &&
    Number.isFinite(body.expiresInSeconds)
      ? body.expiresInSeconds
      : DEFAULT_EXPIRES_IN_SECONDS;

  return {
    shareId,
    expiresInSeconds,
    createdAt: prepared.createdAt,
  };
}
