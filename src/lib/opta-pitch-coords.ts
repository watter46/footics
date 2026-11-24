/**
 * Opta (WhoScored) 座標系 (0-100) の SSOT 変換ユーティリティ
 *
 * Opta 座標系仕様:
 * - x: 0 (自陣ゴールライン) → 100 (敵陣ゴールライン)
 * - y: 100 (左サイド / SVG 上端 y=0) → 0 (右サイド / SVG 下端 y=height)
 */

export interface PitchPoint {
  x: number;
  y: number;
}

export interface OptaZoneBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/**
 * 20エリア (横5レーン × 縦4ゾーン) の標準ラベル
 * - row 0 (idx 0..3):  y = 80-100 (左サイド)
 * - row 1 (idx 4..7):  y = 60-80  (左ハーフスペース)
 * - row 2 (idx 8..11): y = 40-60  (中央)
 * - row 3 (idx 12..15): y = 20-40 (右ハーフスペース)
 * - row 4 (idx 16..19): y = 0-20  (右サイド)
 */
export const OPTA_ZONE_LABELS: readonly string[] = [
  'DL',
  'DML',
  'AML',
  'AL',
  'DHL',
  'DMHL',
  'AMHL',
  'AHL',
  'DC',
  'DMC',
  'AMC',
  'AC',
  'DHR',
  'DMHR',
  'AMHR',
  'AHR',
  'DR',
  'DMR',
  'AMR',
  'AR',
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Opta 座標 (0-100) を SVG ピッチ座標 (0..width, 0..height) に変換する。
 * flipAttackDirection = true の場合、右→左攻撃として x, y を 100 から反転する。
 */
export function optaToPitchCoords(
  optaX: number,
  optaY: number,
  width: number,
  height: number,
  flipAttackDirection = false,
): PitchPoint {
  const nx = flipAttackDirection ? 100 - optaX : optaX;
  const ny = flipAttackDirection ? 100 - optaY : optaY;

  return {
    x: (clamp(nx, 0, 100) / 100) * width,
    y: ((100 - clamp(ny, 0, 100)) / 100) * height,
  };
}

/**
 * ゾーンインデックス (0-19) から Opta 座標範囲を取得する。
 */
export function getOptaZoneBounds(zoneIndex: number): OptaZoneBounds {
  const row = Math.floor(zoneIndex / 4);
  const col = zoneIndex % 4;
  return {
    xMin: col * 25,
    xMax: (col + 1) * 25,
    yMin: (4 - row) * 20,
    yMax: (5 - row) * 20,
  };
}

/**
 * WhoScored イベントの qualifier オブジェクトを表示用ラベルに整形する。
 */
export function formatQualifierLabel(qualifier: unknown): string | null {
  if (!qualifier || typeof qualifier !== 'object') {
    return null;
  }

  const record = qualifier as {
    type?: { displayName?: unknown; value?: unknown };
    value?: unknown;
  };

  const displayName = record.type?.displayName;
  if (typeof displayName !== 'string' || displayName.trim().length === 0) {
    return null;
  }

  const rawValue = record.value;
  if (typeof rawValue === 'string' && rawValue.trim().length > 0) {
    return `${displayName}: ${rawValue}`;
  }
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return `${displayName}: ${rawValue}`;
  }

  return displayName;
}
