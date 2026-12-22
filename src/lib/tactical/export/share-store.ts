import { customAlphabet } from 'nanoid';
import { getKVBinding, type KVNamespaceLike } from './share-kv';
import type {
  TacticalExportSharePayload,
  TacticalExportShareSummary,
} from './share-payload';

const SHARE_ID_ALPHABET =
  '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
const generateShareId = customAlphabet(SHARE_ID_ALPHABET, 10);

// メモリ内フォールバックストア (開発環境 / KV未設定時 / テスト用)
interface MemoryEntry {
  data: TacticalExportSharePayload;
  expiresAt: number;
}

const memoryStore = new Map<string, MemoryEntry>();

// 24時間 (86400秒)
const DEFAULT_TTL_SECONDS = 86400;

export type { KVNamespaceLike };
export { getKVBinding };

function createSummary(
  shareId: string,
  payload: TacticalExportSharePayload,
): TacticalExportShareSummary {
  return {
    shareId,
    title: payload.title || 'Untitled Animation',
    createdAt: payload.createdAt,
    sceneCount: Array.isArray(payload.scenes) ? payload.scenes.length : 0,
    aspectRatio: payload.aspectRatio,
    orientation: payload.orientation,
    hasBoundaryCrop: Boolean(payload.boundaryBox),
  };
}

function isShareSummary(value: unknown): value is TacticalExportShareSummary {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.shareId === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.createdAt === 'number' &&
    Number.isFinite(candidate.createdAt) &&
    typeof candidate.sceneCount === 'number' &&
    Number.isFinite(candidate.sceneCount) &&
    typeof candidate.aspectRatio === 'string' &&
    typeof candidate.orientation === 'string' &&
    typeof candidate.hasBoundaryCrop === 'boolean'
  );
}

/**
 * 共有データを保存し、共有ID (8〜10文字) を発行する
 */
export async function saveSharedExportData(
  payload: TacticalExportSharePayload,
  ttlSeconds = DEFAULT_TTL_SECONDS,
): Promise<string> {
  const shareId = generateShareId();
  const serialized = JSON.stringify(payload);
  const summary = createSummary(shareId, payload);

  // Cloudflare KV バインディングを試行
  try {
    const kv = await getKVBinding();
    if (kv) {
      await kv.put(shareId, serialized, {
        expirationTtl: ttlSeconds,
        metadata: summary,
      });

      return shareId;
    }
  } catch (err) {
    console.warn(
      '[share-store] Cloudflare KV save failed, falling back to memory:',
      err,
    );
  }

  // メモリストアに保存
  memoryStore.set(shareId, {
    data: payload,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });

  // 期限切れエントリの簡易クリーンアップ
  cleanupExpiredMemoryEntries();

  return shareId;
}

/**
 * 共有IDからデータを取得する
 */
export async function getSharedExportData(
  shareId: string,
): Promise<TacticalExportSharePayload | null> {
  if (!shareId) return null;

  // Cloudflare KV バインディングを試行
  try {
    const kv = await getKVBinding();
    if (kv) {
      const raw = await kv.get(shareId, { type: 'json' });
      if (raw) {
        return raw as TacticalExportSharePayload;
      }
    }
  } catch (err) {
    console.warn(
      '[share-store] Cloudflare KV get failed, falling back to memory:',
      err,
    );
  }

  // メモリストアから取得
  const entry = memoryStore.get(shareId);
  if (!entry) return null;

  if (Date.now() > entry.expiresAt) {
    memoryStore.delete(shareId);
    return null;
  }

  return entry.data;
}

/**
 * 保存された共有データの一覧を最新順（最大50件）で取得する
 */
export async function listSharedExportData(): Promise<
  TacticalExportShareSummary[]
> {
  // Cloudflare KV バインディングを試行
  try {
    const kv = await getKVBinding();
    if (kv && typeof kv.list === 'function') {
      const summaries: TacticalExportShareSummary[] = [];
      let cursor: string | undefined;

      do {
        const result = await kv.list({ limit: 1000, cursor });
        for (const key of result.keys) {
          if (isShareSummary(key.metadata)) {
            summaries.push(key.metadata);
          }
        }
        if (result.list_complete === true || !result.cursor) {
          break;
        }
        cursor = result.cursor;
      } while (cursor);

      return summaries.sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
    }
  } catch (err) {
    console.warn(
      '[share-store] Cloudflare KV list failed, falling back to memory:',
      err,
    );
  }

  // メモリストアから取得
  cleanupExpiredMemoryEntries();
  const summaries: TacticalExportShareSummary[] = Array.from(
    memoryStore.entries(),
  )
    .map(([id, entry]) => createSummary(id, entry.data))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50);

  return summaries;
}

/**
 * 共有データを削除する
 */
export async function deleteSharedExportData(
  shareId: string,
): Promise<boolean> {
  if (!shareId) return false;

  // Cloudflare KV バインディングを試行
  try {
    const kv = await getKVBinding();
    if (kv) {
      const existing = await kv.get(shareId);
      if (existing) {
        await kv.delete?.(shareId);
        return true;
      }
      return false;
    }
  } catch (err) {
    console.warn(
      '[share-store] Cloudflare KV delete failed, falling back to memory:',
      err,
    );
  }

  // メモリストアから削除
  if (memoryStore.has(shareId)) {
    memoryStore.delete(shareId);
    return true;
  }

  return false;
}

/**
 * メモリストアを全消去する (テスト用)
 */
export function clearSharedExportMemoryStore(): void {
  memoryStore.clear();
}

function cleanupExpiredMemoryEntries(): void {
  const now = Date.now();
  for (const [id, entry] of memoryStore.entries()) {
    if (now > entry.expiresAt) {
      memoryStore.delete(id);
    }
  }
}
