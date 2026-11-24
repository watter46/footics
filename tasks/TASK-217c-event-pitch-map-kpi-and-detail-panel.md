# TASK-217c: WhoScored ピッチイベント可視化・KPI カード・詳細パネル・タイムライン双方向連動

- **Status**: `DONE`
- **Commit**: `feat(analysis): add event pitch map, KPI summary cards, event detail panel, and Opta Y-axis fix`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel: Opta coordinate unification + KPI cards)
  - Wave 2: Phase 3 (EventPitchMap + EventDetailPanel + EventPitchSection after Wave 1)
  - Wave 3: Phase 4 (EventTimeline bidirectional selection & receiver display after Wave 2)
  - Wave 4: Phase 5 (Dashboard integration after Wave 3)
- **Negative Contracts**:
  - `rg(src/features/analysis): highlightEventId`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **Opta (WhoScored) 座標系 SSOT**: Opta 座標は攻撃方向が常に左→右（`x: 0→100`）で、**`y = 100` が左サイド（SVG 上端）、`y = 0` が右サイド（SVG 下端）**。全ピッチ図（`EventPitchMap` および既存 `ZonePicker` + `TargetedPassStrategy`）は `src/lib/opta-pitch-coords.ts` を唯一の変換源とする。
  2. **両チーム同時表示時の攻撃方向**: `selectedTeam === 'all'` のとき、ホームチームは左→右（変換そのまま）、アウェイチームは右→左へ反転（`x' = 100 - x`, `y' = 100 - y`）。チーム単体選択時（`selectedTeam !== 'all'`）はどちらのチームでも常に左→右（反転なし）。
  3. **タイムライン仮想スクロール性能維持**: `TimelineRow` の固定行高 `44px` を維持し、詳細情報（Qualifiers 等）はピッチ横の `EventDetailPanel` へ逃がす。
  4. **ホスト非依存**: 作成するピッチ図・詳細パネル・KPI カードは Level 2 以下の純粋なプレゼンテーション／ドメインブロックとし、Dexie や `chrome.*` へ直接依存しない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **Zero Fallback**: `EventTimeline` / `TimelineRow` の未使用だった `highlightEventId` prop を完全削除し、`selectedEventId?: string | null` と `onSelectEvent?: (eventId: string | null) => void` に置換する（`src/stores/ui-store.ts` には触れない）。
  2. **大量件数ガード**: `EventPitchMap` は WhoScored イベント（`source === 'whoscored'`）のみを描画対象とし、既定上限 `DEFAULT_MAX_PITCH_EVENTS = 300`。300件超時は先頭300件を描画し、絞り込みガイドと「すべて表示 / 300件に戻す」トグルボタンを表示する。選択中イベント（`selectedEventId`）は上限超過時でも必ず最前面に描画する。
  3. **イベント視覚ルール**:
     - `end_x !== null && end_y !== null` かつ始点≠終点: 矢印（始点小丸＋線＋終点矢頭）。
     - `is_goal === true`: 黄色二重丸（`#FACC15`）、`is_shot === true`: オレンジ強調丸（`#FF8100`）、その他単発イベント: 円マーカー。
     - チーム色: ホーム `#3B82F6`（青）、アウェイ `#10B981`（緑）。失敗イベント（`outcome === false`）は破線（`strokeDasharray="3 2"`）かつ透明度 `0.45`。選択中イベントは白枠＋高輝度ハイライトで最前面表示。
  4. **レイアウト**: `Dashboard` メイン領域を上下分割（上：`KpiCards` ➔ 折りたたみ可能な `EventPitchSection`（デスクトップ2カラム：左ピッチ図・右詳細パネル）、下：`EventTimeline`）。`timelineSource === 'custom'` 時は `EventPitchSection` を自動非表示（カスタムメモは座標を持たないため）。
- **Consumers (同期更新対象)**:
  - `src/registry/events/targeted-pass.ts`
  - `src/components/ui/zone-picker.tsx`
  - `src/features/analysis/index.ts`
  - `src/features/dashboard/components/Dashboard.tsx`
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`

## 2. Implementation Phases

### Phase 1: Opta ピッチ座標変換 SSOT ＆既存 Y 軸反転バグ修正
- **Target Files**:
  - `[ADD]` `src/lib/opta-pitch-coords.ts` (~110 lines)
  - `[MODIFY]` `src/registry/events/targeted-pass.ts` (getZoneBounds 置換, L1-L45)
  - `[MODIFY]` `src/components/ui/zone-picker.tsx` (ラベル・Y軸マッピング統一, L1-L60)
  - `[ADD]` `src/lib/__tests__/opta-pitch-coords.test.ts` (~100 lines)
- **Reference Files (Read-Only)**:
  - `src/types/index.ts`
- **Contract**:
  ```ts
  // src/lib/opta-pitch-coords.ts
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
  export const OPTA_ZONE_LABELS: readonly string[]; // 20要素（row0=左サイド y:80-100 .. row4=右サイド y:0-20）
  export function optaToPitchCoords(
    optaX: number,
    optaY: number,
    width: number,
    height: number,
    flipAttackDirection?: boolean,
  ): PitchPoint;
  export function getOptaZoneBounds(zoneIndex: number): OptaZoneBounds;
  export function formatQualifierLabel(qualifier: unknown): string | null;
  ```
  - 振る舞い仕様・境界条件:
    1. `optaToPitchCoords`:
       - `nx = flipAttackDirection ? 100 - optaX : optaX`
       - `ny = flipAttackDirection ? 100 - optaY : optaY`
       - `x = (clamp(nx, 0, 100) / 100) * width`
       - `y = ((100 - clamp(ny, 0, 100)) / 100) * height`（`ny = 100` が SVG 上端 `0`、`ny = 0` が SVG 下端 `height`）。
    2. `getOptaZoneBounds(zoneIndex)`: `row = Math.floor(zoneIndex / 4)`（0..4 が上=左サイドから下=右サイド）、`col = zoneIndex % 4`（0..3 が自陣から敵陣）。`xMin = col * 25`, `xMax = (col + 1) * 25`, `yMin = (4 - row) * 20`, `yMax = (5 - row) * 20`（row 0 = `y: 80..100` 左サイド、row 4 = `y: 0..20` 右サイド）。
    3. `TargetedPassStrategy`: 既存のローカル `getZoneBounds` を削除し `getOptaZoneBounds` を使用。`passEndX === 100` や `passEndY === 100` の上端境界も `xMax === 100 ? passEndX <= 100 : passEndX < xMax`（Y も同様）で取りこぼさないようにする。
    4. `ZonePicker`: ローカル `ZONE_LABELS` を `OPTA_ZONE_LABELS` に統一し、コメントの Y 座標表記を `row0: 80-100 (左サイド) ... row4: 0-20 (右サイド)` へ訂正。
    5. `formatQualifierLabel`: `{ type?: { displayName?: string; value?: number }; value?: string }` 形式から表示文字列を整形（例：`displayName` + 値があれば `"{displayName}: {value}"`、なければ `displayName`）。不明形式は `null`。
- **Concrete Test Cases**:
  - `src/lib/__tests__/opta-pitch-coords.test.ts`（純粋関数 I/O テスト）:
    - `optaToPitchCoords(0, 100, 100, 68, false)` ➔ `{ x: 0, y: 0 }`（左サイド自陣隅が SVG 左上）。
    - `optaToPitchCoords(100, 0, 100, 68, false)` ➔ `{ x: 100, y: 68 }`（右サイド敵陣隅が SVG 右下）。
    - `optaToPitchCoords(80, 90, 100, 68, true)` ➔ 反転 `(20, 10)` ➔ `{ x: 20, y: 61.2 }`。
    - `getOptaZoneBounds(3)`（AL＝敵陣左サイド）➔ `{ xMin: 75, xMax: 100, yMin: 80, yMax: 100 }`。
    - `getOptaZoneBounds(19)`（AR＝敵陣右サイド）➔ `{ xMin: 75, xMax: 100, yMin: 0, yMax: 20 }`。
    - `TargetedPassStrategy.predicate`: `passEndX=85, passEndY=90` が zone `3`（AL）に一致し、zone `19`（AR）に一致しないこと。
- **Verification**:
  - `bun run ai:check src/lib/opta-pitch-coords.ts src/registry/events/targeted-pass.ts src/components/ui/zone-picker.tsx src/lib/__tests__/opta-pitch-coords.test.ts`

### Phase 2: 試合イベント集計 KPI ロジック＆ `KpiCards` 実装
- **Target Files**:
  - `[ADD]` `src/features/dashboard/widgets/kpi-cards/lib/compute-event-kpis.ts` (~55 lines)
  - `[MODIFY]` `src/features/dashboard/widgets/kpi-cards/types.ts` (KpiCardsProps, L1-L15)
  - `[MODIFY]` `src/features/dashboard/widgets/kpi-cards/components/kpi-cards.tsx` (KpiCards, L1-L85)
  - `[ADD]` `src/features/dashboard/widgets/kpi-cards/components/__tests__/kpi-cards.test.tsx` (~85 lines)
- **Reference Files (Read-Only)**:
  - `src/types/index.ts`
- **Contract**:
  ```ts
  // compute-event-kpis.ts
  export interface EventKpiSummary {
    filteredCount: number;
    totalCount: number;
    successCount: number;
    successRate: number | null; // 0-100 の小数1桁、対象0件時は null
    homeCount: number;
    awayCount: number;
    shotCount: number;
    goalCount: number;
  }
  export function computeEventKpis(
    events: EventRow[],
    totalCount: number,
    homeTeamId: number,
    awayTeamId: number,
  ): EventKpiSummary;

  // types.ts
  export interface KpiCardsProps {
    events: EventRow[];
    totalCount: number;
    metadata: Match;
    className?: string;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `computeEventKpis`: `events` 内の `source === 'whoscored'` を母集団として `successCount` / `successRate` / `homeCount` / `awayCount` / `shotCount`（`is_shot === true`） / `goalCount`（`is_goal === true`）を集計。`filteredCount` は `events.length`。WhoScored イベントが 0 件のときは `successRate: null`（UI は `-` 表示）。
    2. `KpiCards`: レスポンシブ4カード（`grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3`）で ① Events（`filteredCount / totalCount`）② Success Rate（`XX.X%` または `-`）③ Team Split（ホーム名件数 vs アウェイ名件数）④ Shots / Goals（`shotCount (goalCount Goals)`）を表示。ダークトークン統一。
- **Concrete Test Cases**:
  - `src/features/dashboard/widgets/kpi-cards/components/__tests__/kpi-cards.test.tsx`:
    - `computeEventKpis`: 成功3/失敗1/シュート2/ゴール1/ホーム3/アウェイ1 ➔ `successRate: 75`, `shotCount: 2`, `goalCount: 1`。0件時 ➔ `successRate: null`。
    - `KpiCards`: 集計値・チーム名・0件時の `-` が正しく描画されること。
- **Verification**:
  - `bun run ai:check src/features/dashboard/widgets/kpi-cards/lib/compute-event-kpis.ts src/features/dashboard/widgets/kpi-cards/types.ts src/features/dashboard/widgets/kpi-cards/components/kpi-cards.tsx src/features/dashboard/widgets/kpi-cards/components/__tests__/kpi-cards.test.tsx`

### Phase 3: イベントピッチ図・選択イベント詳細パネル・セクションコンテナ作成
- **Target Files**:
  - `[ADD]` `src/features/analysis/components/pitch/EventPitchMap.tsx` (~210 lines)
  - `[ADD]` `src/features/analysis/components/pitch/EventDetailPanel.tsx` (~135 lines)
  - `[ADD]` `src/features/analysis/components/pitch/EventPitchSection.tsx` (~85 lines)
  - `[ADD]` `src/features/analysis/components/pitch/__tests__/EventPitchMap.test.tsx` (~130 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/opta-pitch-coords.ts`
  - `src/lib/timeline-utils.ts`
  - `src/types/index.ts`
- **Contract**:
  ```ts
  // EventPitchMap.tsx
  export const DEFAULT_MAX_PITCH_EVENTS = 300;
  export interface EventPitchMapProps {
    events: EventRow[];
    metadata: Match;
    selectedTeam: string;
    selectedEventId: string | null;
    onSelectEvent: (eventId: string | null) => void;
  }
  export function EventPitchMap(props: EventPitchMapProps): React.JSX.Element;

  // EventDetailPanel.tsx
  export interface EventDetailPanelProps {
    event: EventRow | null;
    metadata: Match;
    onClearSelection: () => void;
  }
  export function EventDetailPanel(props: EventDetailPanelProps): React.JSX.Element;

  // EventPitchSection.tsx
  export interface EventPitchSectionProps {
    events: EventRow[];
    metadata: Match;
    selectedTeam: string;
    selectedEventId: string | null;
    onSelectEvent: (eventId: string | null) => void;
  }
  export function EventPitchSection(props: EventPitchSectionProps): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `EventPitchMap`:
       - SVG `viewBox="0 0 600 390"`（比率 105:68 に近い横長ピッチ）、芝背景 `#132A1C`、白線（外枠・センターライン・センターサークル・左右ペナルティエリア・左右ゴールエリア・ペナルティスポット）。
       - 上部ミニヘッダーに方向凡例を表示（`selectedTeam === 'all'` 時：`← {away} | {home} →`、単体チーム選択時：`攻撃方向 →`）。
       - `whoscoredEvents = events.filter((e) => e.source === 'whoscored')`。`showAll` state（初期 `false`）。`whoscoredEvents.length > 300 && !showAll` のときは先頭300件を表示（ただし `selectedEventId` が301件目以降にある場合は末尾に追加して最前面描画）。上限超過時は「{total}件中 300件を表示中（選手や種別で絞り込むと見やすくなります）」と「すべて表示」ボタンを表示。
       - 各イベントクリックで `onSelectEvent(String(event.id))`（すでに選択中なら `null` で解除）。背景クリックでも選択解除。
    2. `EventDetailPanel`:
       - `event === null` 時: 「ピッチ上のマーカーまたはタイムライン行をクリックすると詳細を表示します」のガイド表示。
       - 選択時: 時刻（`formatTimelineTime`）、チームバッジ、選手名、成功パスで `receiver_player_id` がある場合は `➔ {受け手選手名}`、イベント種別・成否バッジ、座標（`(x, y)` と終点があれば `➔ (end_x, end_y)`）、`qualifiers` を `formatQualifierLabel` で整形したバッジ一覧、`/tactical?matchId=...&minute=...` を新規タブで開くボタン、閉じるボタン。
    3. `EventPitchSection`: デフォルト展開の折りたたみトグル付きカード（ヘッダーに `Pitch Map` タイトルと開閉ボタン）。展開時は `grid-cols-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)] gap-4` で左 `EventPitchMap`・右 `EventDetailPanel` を表示。
- **Concrete Test Cases**:
  - `src/features/analysis/components/pitch/__tests__/EventPitchMap.test.tsx`（内部 `vi.mock` 禁止）:
    - パスイベント（始点→終点あり）が矢印要素として描画され、クリックで `onSelectEvent(id)` が呼ばれること。
    - 305件のイベントを渡すと初期は300件上限バナーが表示され、「すべて表示」クリックで全305件描画に切り替わること。
    - `EventDetailPanel`: 未選択時ガイド表示、選択時に選手名・受け手名（`receiver_player_id`）・Qualifiers バッジ・座標・戦術ボードリンクが表示されること。
    - `EventPitchSection`: 折りたたみボタンクリックでピッチ本体が非表示/再表示されること。
- **Verification**:
  - `bun run ai:check src/features/analysis/components/pitch/EventPitchMap.tsx src/features/analysis/components/pitch/EventDetailPanel.tsx src/features/analysis/components/pitch/EventPitchSection.tsx src/features/analysis/components/pitch/__tests__/EventPitchMap.test.tsx`

### Phase 4: `EventTimeline` 双方向選択・自動スクロール・受け手表示対応
- **Target Files**:
  - `[MODIFY]` `src/features/analysis/components/timeline/TimelineRowStandard.tsx` (L11-L154)
  - `[MODIFY]` `src/features/analysis/components/timeline/TimelineRow.tsx` (L8-L59)
  - `[MODIFY]` `src/features/analysis/components/EventTimeline.tsx` (L14-L157)
  - `[MODIFY]` `src/features/analysis/components/__tests__/TimelineRow.test.tsx` (L1-L63)
- **Reference Files (Read-Only)**:
  - `src/features/analysis/components/timeline/TimelineRowCustom.tsx`
- **Contract**:
  ```ts
  // TimelineRowStandardProps に追加:
  // isHighlighted?: boolean;
  // onSelect?: (eventId: string) => void;

  // TimelineRowProps:
  // highlightEventId を削除し、selectedEventId?: string | null と onSelect?: (eventId: string) => void へ置換

  // EventTimelineProps:
  // highlightEventId を削除し、selectedEventId?: string | null と onSelectEvent?: (eventId: string | null) => void へ置換
  ```
  - 振る舞い仕様・境界条件:
    1. `TimelineRowStandard`: 行クリックで `onSelect?.(String(event.id))` を呼ぶ（`Play` リンククリック時は `e.stopPropagation()` で行選択を誤発火させない）。`isHighlighted` 時は `bg-[#FF8100]/15 border-l-2 border-l-[#FF8100]` で強調。`event.receiver_player_id` があり `playerIdNameDictionary` で解決できる場合は、選手セル内に `→ {receiverName}` を控えめなテキスト（`text-xs opacity-75 ml-1`）で併記する。
    2. `EventTimeline`: `selectedEventId` が非 null に変化し `sortedEvents` 内に該当インデックスが見つかった場合、`rowVirtualizer.scrollToIndex(idx, { align: 'center' })` を実行して自動スクロールする。行クリック時は同じ ID なら `null`、別 ID ならその ID を `onSelectEvent` へ通知する。
- **Concrete Test Cases**:
  - `src/features/analysis/components/__tests__/TimelineRow.test.tsx`:
    - 行クリックで `onSelect` が発火し、`Play` リンククリック時は発火しないこと。
    - `isHighlighted={true}` で強調クラスが付与されること。
    - `receiver_player_id` がある成功パスで `→ {受け手名}` が表示されること。
- **Verification**:
  - `bun run ai:check src/features/analysis/components/timeline/TimelineRowStandard.tsx src/features/analysis/components/timeline/TimelineRow.tsx src/features/analysis/components/EventTimeline.tsx src/features/analysis/components/__tests__/TimelineRow.test.tsx`

### Phase 5: `Dashboard` 統合（KPI カード＋ピッチ図セクション＋タイムライン双方向連動）
- **Target Files**:
  - `[MODIFY]` `src/features/analysis/index.ts` (L1-L10)
  - `[MODIFY]` `src/features/dashboard/components/Dashboard.tsx` (L1-L115)
  - `[MODIFY]` `src/features/dashboard/components/__tests__/Dashboard.test.tsx` (統合レンダリング確認)
- **Reference Files (Read-Only)**:
  - `src/features/dashboard/widgets/index.ts`
  - `src/features/analysis/components/pitch/EventPitchSection.tsx`
- **Contract**:
  - `src/features/analysis/index.ts`: `EventPitchMap`, `EventDetailPanel`, `EventPitchSection` を re-export。
  - `Dashboard.tsx`:
    1. `selectedEventId`（`string | null`）state を管理。フィルタ結果 `d.events` に選択中 ID が含まれなくなった場合は詳細表示側で未選択扱いとする（派生チェック、不要な `useEffect` での setState は避ける）。
    2. `<main>` 内に上から順に `TeamSummaryHeader` ➔ `KpiCards` ➔ （`d.filters.timelineSource !== 'custom'` 時のみ）`EventPitchSection` ➔ `EventTimeline` を配置する。
    3. `EventPitchSection` と `EventTimeline` に同一の `selectedEventId` と `onSelectEvent` を渡し、双方向連動させる。
- **Concrete Test Cases**:
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`:
    - `timelineSource: 'whoscored'` 時に `KpiCards`、`EventPitchSection`、`EventTimeline` がすべて描画されること。
    - `timelineSource: 'custom'` 時に `EventPitchSection` が非表示になり、`KpiCards` と `EventTimeline` が描画されること。
- **Verification**:
  - `bun run ai:check src/features/analysis/index.ts src/features/dashboard/components/Dashboard.tsx src/features/dashboard/components/__tests__/Dashboard.test.tsx`
