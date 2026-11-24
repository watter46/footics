# TASK-217b: EventPitchMap の Canvas 2D 完全移行（SVG 描画・markerEnd 廃止）

- **Status**: `DONE`
- **Commit**: `perf(analysis): migrate event pitch map from svg to canvas 2d`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential)
  - Wave 2: Phase 2 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(src/features/analysis/components/pitch/event-pitch-map.tsx): <svg`
  - `rg(src/features/analysis/components/pitch/event-pitch-map.tsx): markerEnd`
  - `rg(src/features/analysis/components/pitch/event-pitch-map.tsx): pitch-event-`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `EventPitchMapProps` と `DEFAULT_MAX_PITCH_EVENTS = 300` の公開契約を維持し、呼び出し元 `EventPitchSection` を変更せずに動作させること。
  2. Opta 座標変換は必ず `optaToPitchCoords`（`src/lib/opta-pitch-coords.ts`）を使用し、`selectedTeam === 'all'` 時のアウェイチーム反転（`flip = selectedTeam === 'all' && !isHome`）と攻撃方向ラベル表示を維持すること。
  3. 300件超過時の案内テキストと「すべて表示 / 300件に戻す」トグルボタン、クリックによるイベント選択・トグル解除・余白クリックによる選択解除を維持すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. `<svg>` 要素および SVG `<marker>` は完全に削除し、単一 `<canvas>` への Canvas 2D 描画へ完全移行する（SVG モードとの併用やフォールバック分岐は禁止）。
  2. 描画ロジック・幾何計算・ヒットテストは純粋モジュール `pitch-canvas-renderer.ts` に分離し、テスト環境（`ctx === null`）でもコンポーネントが例外を出さないよう安全にガードする。
  3. 選択中イベントの最前面描画は配列コピーや `filter` 並べ替えを行わず、描画ループ中に `selectedItem` を退避して最後に1回強調描画する。
  4. ホバー時のカーソル切替（`pointer` / `default`）は `useState` を使わず `onMouseMove` / `onMouseLeave` 内で `canvasRef.current.style.cursor` を直接更新し、ホバー時の React 再レンダリングをゼロにする。
  5. HiDPI 対応として `dpr = Math.min(window.devicePixelRatio || 1, 2)` を適用し、Canvas 内部解像度を `PITCH_WIDTH * dpr` × `PITCH_HEIGHT * dpr`、`ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` でスケーリングする。
- **Consumers (同期更新対象)**:
  - `src/features/analysis/components/pitch/event-pitch-map.tsx`
  - `src/features/analysis/components/pitch/__tests__/event-pitch-map.test.tsx`

## 2. Implementation Phases

### Phase 1: Pitch Map Canvas 2D 純粋レンダラー・ヒットテストモジュール作成
- **Target Files**:
  - `[ADD]` `src/features/analysis/components/pitch/pitch-canvas-renderer.ts` (~190 lines)
  - `[ADD]` `src/features/analysis/components/pitch/__tests__/pitch-canvas-renderer.test.ts` (~130 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/opta-pitch-coords.ts`
  - `src/features/analysis/components/pitch/event-pitch-map.tsx`
- **Contract**:
  ```ts
  import type { EventRow } from '@/types';

  export const PITCH_WIDTH = 600;
  export const PITCH_HEIGHT = 390;
  export const DEFAULT_HIT_RADIUS = 8;

  export type PitchEventKind = 'arrow' | 'goal' | 'shot' | 'point';

  export interface PitchDrawItem {
    id: string;
    kind: PitchEventKind;
    startX: number;
    startY: number;
    endX: number | null;
    endY: number | null;
    isHome: boolean;
    outcome: boolean;
  }

  export function buildPitchDrawItems(
    events: readonly EventRow[],
    homeTeamId: number,
    selectedTeam: string,
  ): PitchDrawItem[];

  export function hitTestPitchEvent(
    items: readonly PitchDrawItem[],
    pitchX: number,
    pitchY: number,
    hitRadius?: number,
    selectedEventId?: string | null,
  ): string | null;

  export function drawPitchCanvas(
    ctx: CanvasRenderingContext2D,
    items: readonly PitchDrawItem[],
    selectedEventId: string | null,
  ): void;
  ```
  - 振る舞い仕様・境界条件:
    1. `buildPitchDrawItems`: 各イベントを `optaToPitchCoords(x, y, PITCH_WIDTH, PITCH_HEIGHT, flip)`（`flip = selectedTeam === 'all' && !isHome`）で変換する。`end_x !== null && end_y !== null && (end_x !== x || end_y !== y)` なら `kind: 'arrow'`、そうでなければ `is_goal ? 'goal' : is_shot ? 'shot' : 'point'` とする。
    2. `hitTestPitchEvent`:
       - `selectedEventId` が指定され該当アイテムが存在する場合は最前面として最優先判定し、その後は配列末尾から先頭へ逆順走査（後描画優先）する。
       - `arrow`: 点 `(pitchX, pitchY)` から線分 `(startX, startY)-(endX, endY)` までの最短ユークリッド距離が `hitRadius` 以下ならヒット（線分長 `0` の場合も NaN を出さず点距離で判定）。
       - `goal` / `shot` / `point`: 中心点との距離が `Math.max(baseRadius + 3, hitRadius)` 以下ならヒット（`goal: 7`, `shot: 5`, `point: 4`）。
       - いずれもヒットしなければ `null` を返す。
    3. `drawPitchCanvas`:
       - 芝背景（`#132A1C`）と白線（`rgba(255, 255, 255, 0.45)`, `lineWidth: 1.5`：外枠 `10, 10, 580, 370`、センターライン、センターサークル半径 `52`＋スポット、左右ペナルティエリア `96x234`・ゴールエリア `32x114`・PKスポット `x=72` / `x=528`）を描画する。
       - チームカラー：Home `#3B82F6` / Away `#10B981`、選択時ストローク `#FFFFFF`、透明度：選択時 `1` / 成功 `0.9` / 失敗 `0.45`、失敗時破線 `[3, 2]`。
       - `arrow`: 線分＋終点に `Math.atan2(endY - startY, endX - startX)` で矢じり三角形を直接 `fill()` 描画＋始点に円描画。
       - `goal`: 外輪（`#FACC15` / 選択時白, 半径 `7`/`9`）＋内円（`#FACC15`, 半径 `4`）。`shot`: 塗り `#FF8100`・枠チーム色（選択時白）。`point`: 塗りチーム色・枠 `#0F172A`（選択時白）。
       - 選択中アイテム（`item.id === selectedEventId`）は通常ループでスキップし、最後に1回だけ最前面描画する（配列コピー禁止）。
- **Concrete Test Cases**:
  - `src/features/analysis/components/pitch/__tests__/pitch-canvas-renderer.test.ts`（純粋関数 I/O、内部 `vi.mock` 禁止）:
    - `buildPitchDrawItems`: パス（`arrow`）・ゴール（`goal`）・シュート（`shot`）・単点（`point`）の4種別分類と、`selectedTeam: 'all'` 時のアウェイ座標反転、`selectedTeam: awayId` 時の非反転を検証。
    - `hitTestPitchEvent`: 矢印線分の中点・始点・範囲外でのヒット判定、重なり時の末尾優先、および `selectedEventId` 指定時の最前面優先を検証。
    - `drawPitchCanvas`: 記録用フェイク `CanvasRenderingContext2D`（メソッド呼び出し記録オブジェクト）を渡し、背景・ピッチライン・矢印・ゴール描画および選択アイテムが最後に描画される順序を検証。
- **Verification**:
  - `bun run ai:check src/features/analysis/components/pitch/pitch-canvas-renderer.ts src/features/analysis/components/pitch/__tests__/pitch-canvas-renderer.test.ts`

### Phase 2: `EventPitchMap` の Canvas 2D 完全移行とコンポーネントテスト刷新
- **Target Files**:
  - `[MODIFY]` `src/features/analysis/components/pitch/event-pitch-map.tsx` (`EventPitchMap`, L1-L298)
  - `[MODIFY]` `src/features/analysis/components/pitch/__tests__/event-pitch-map.test.tsx` (`describe("EventPitchMap")`, L52-L96)
- **Reference Files (Read-Only)**:
  - `src/features/analysis/components/pitch/pitch-canvas-renderer.ts`
  - `src/features/analysis/components/pitch/event-pitch-section.tsx`
- **Contract**:
  ```ts
  export const DEFAULT_MAX_PITCH_EVENTS = 300;

  export interface EventPitchMapProps {
    events: EventRow[];
    metadata: Match;
    selectedTeam: string;
    selectedEventId: string | null;
    onSelectEvent: (eventId: string | null) => void;
  }

  export function EventPitchMap(props: EventPitchMapProps): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `whoscoredEvents`: `events` から `e.source === 'whoscored'` のみ抽出。`isTruncated = whoscoredEvents.length > DEFAULT_MAX_PITCH_EVENTS && !showAll`。
    2. `visibleEvents`: `isTruncated` 時は先頭 `DEFAULT_MAX_PITCH_EVENTS` 件。ただし `selectedEventId` が `whoscoredEvents` に存在し先頭300件に含まれない場合のみ末尾へ1件追加する（配列の並び替えコピーは不要）。
    3. `drawItems = buildPitchDrawItems(visibleEvents, metadata.homeTeam.id, selectedTeam)` を算出し、`useEffect` 内で `canvasRef.current.getContext('2d')` を取得（`null` 時は安全 return）。`dpr = Math.min(window.devicePixelRatio || 1, 2)` で解像度を設定し `drawPitchCanvas(ctx, drawItems, selectedEventId)` を実行する。
    4. `<canvas>` 属性: `role="img"`, `aria-label="Event Pitch Map"`, `data-rendered-count={visibleEvents.length}`, `data-selected-event-id={selectedEventId ?? ''}`, `className="block w-full aspect-[600/390] rounded-md border border-slate-700 bg-[#132A1C]"`。
    5. ポインタ座標変換ヘルパー: `rect = canvas.getBoundingClientRect()` に対し `rect.width <= 0 || rect.height <= 0` なら `null` を返し、それ以外は `pitchX = ((clientX - rect.left) / rect.width) * PITCH_WIDTH`, `pitchY = ((clientY - rect.top) / rect.height) * PITCH_HEIGHT`。
    6. `onClick`: `hitId = hitTestPitchEvent(drawItems, pt.x, pt.y, DEFAULT_HIT_RADIUS, selectedEventId)` を判定し、`onSelectEvent(hitId === null ? null : hitId === selectedEventId ? null : hitId)` を呼ぶ。
    7. `onMouseMove` / `onMouseLeave`: `hitTestPitchEvent` の結果で `canvasRef.current.style.cursor` を `'pointer'` / `'default'` へ直接設定する（`useState` 禁止）。
- **Concrete Test Cases**:
  - `src/features/analysis/components/pitch/__tests__/event-pitch-map.test.tsx`（内部 `vi.mock` 禁止、実 `<canvas>` DOM 接続）:
    - パスイベント描画後の `<canvas>`（`getByRole('img', { name: 'Event Pitch Map' })`）に対して `getBoundingClientRect` を `600x390` に設定し、矢印の座標をクリック ➔ `onSelectEvent('pass-1')` が呼ばれること、空白座標をクリック ➔ `onSelectEvent(null)` が呼ばれること。
    - 選択済み（`selectedEventId="pass-1"`）状態で同じ矢印をクリック ➔ `onSelectEvent(null)` でトグル解除されること。
    - 305件渡し時に `305件中 300件を表示中` と `data-rendered-count="300"` が表示され、`すべて表示` ボタンクリックで `data-rendered-count="305"` へ切り替わること。
    - 既存の `EventDetailPanel` および `EventPitchSection` テストが全 PASS すること。
- **Verification**:
  - `bun run ai:check src/features/analysis/components/pitch/event-pitch-map.tsx src/features/analysis/components/pitch/__tests__/event-pitch-map.test.tsx`
