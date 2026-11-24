# TASK-217a: WhoScored ダッシュボードの遅延フィルタ応答化とタイムライン・集計軽量化

- **Status**: `DONE`
- **Commit**: `perf(dashboard): defer filter updates and optimize timeline rendering`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(src/features/analysis/components/timeline): from 'next/link'`
  - `rg(src/features/analysis/components/EventTimeline.tsx): backdrop-blur-xl`
  - `rg(src/features/analysis/components/EventTimeline.tsx): \[\.\.\.events\]\.reverse\(\)`
  - `rg(src/features/sidebar/components/MainSidebar.tsx): backdrop-blur-md`
  - `rg(src/features/analysis/components/timeline/TimelineHeader.tsx): backdrop-blur-md`
  - `rg(src/features/analysis/components/MatchMemoDisplay.tsx): backdrop-blur-md`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `filterEvents`, `countEventsBySource`, `computeEventKpis` の出力値・並び順・エッジケース（0件時 `successRate: null`、custom ソース時のフィルタ挙動）は変更前と完全一致すること。
  2. `EventTimeline` の公開 Props 契約を維持し、`NationalDashboard` を含む全 Consumer が無変更で動作すること。
  3. タイムライン行の `Play` リンクは `target="_blank" rel="noopener noreferrer"` と `aria-label`・クリック伝播停止（`e.stopPropagation()`）を維持すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. `useDashboard` 内で `appliedFilters = useDeferredValue(filterOps.filters)` を生成して `useEvents(matchId, appliedFilters)` へ渡す。`Dashboard` は `Sidebar`・`TeamSummaryHeader` へ即時 `d.filters`、`EventPitchSection`・`EventTimeline` へ遅延 `d.appliedFilters` を渡し、イベント一覧とフィルタ条件の不整合を防ぐ（`d.appliedFilters ?? d.filters` のようなフォールバックは禁止）。
  2. `TimelineRowStandard` / `TimelineRowCustom` の `next/link` は `target="_blank"` の外部タブ起動でありクライアント遷移不要のため、標準 `<a>` タグへ完全置換する。
  3. `EventTimeline` の降順表示は `[...events].reverse()` の全件配列コピーを廃止し、仮想アイテム参照および選択行スクロール計算を O(1) インデックス反転参照へ置換する。
  4. `backdrop-blur-xl` / `backdrop-blur-md` / `blur-[60px]` の重い合成レイヤーを削除し、既存の不透明背景色へ統一する。
- **Consumers (同期更新対象)**:
  - `src/features/dashboard/components/Dashboard.tsx`
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`

## 2. Implementation Phases

### Phase 1: フィルタ・KPI 集計の 1パス・ループ外ホイスト最適化
- **Target Files**:
  - `[MODIFY]` `src/services/event-filter.ts` (filterEvents, countEventsBySource, L11-L143)
  - `[MODIFY]` `src/features/dashboard/widgets/kpi-cards/lib/compute-event-kpis.ts` (computeEventKpis, L14-L59)
  - `[MODIFY]` `src/features/dashboard/widgets/kpi-cards/components/__tests__/kpi-cards.test.tsx` (computeEventKpis tests, L46-L96)
- **Reference Files (Read-Only)**:
  - `src/services/event-filter.test.ts`
- **Contract**:
  ```ts
  // 既存公開シグネチャ不変
  export function filterEvents(events: EventRow[], filterState: FilterState): EventRow[];
  export function countEventsBySource(events: EventRow[], source: TimelineSource): number;
  export function computeEventKpis(
    events: EventRow[],
    totalCount: number,
    homeTeamId: number,
    awayTeamId: number,
  ): EventKpiSummary;
  ```
  - 振る舞い仕様・境界条件:
    1. `filterEvents`: ループ外で `normalizedQuery = searchQuery.trim().toLowerCase()` と `selectedTeamId = selectedTeam === 'all' ? null : Number(selectedTeam)` を事前計算する。`normalizedQuery === ''` の場合は文字列比較を行わず `true` 扱いとし、チーム比較は数値比較（`selectedTeamId === null || (Number.isFinite(selectedTeamId) && event.team_id === selectedTeamId)`）とする。
    2. `countEventsBySource`: `source === 'all'` なら `events.length`、それ以外は `for` ループで `count += 1` し、`events.filter(...)` の一時配列生成を廃止する。
    3. `computeEventKpis`: `events.filter((e) => e.source === 'whoscored')` を廃止し、単一 `for` ループで `event.source !== 'whoscored'` を `continue` しながら `whoscoredCount`, `successCount`, `homeCount`, `awayCount`, `shotCount`, `goalCount` を同時に集計する。`filteredCount` は引き続き全 `events.length`、`successRate` は `whoscoredCount > 0 ? Math.round((successCount / whoscoredCount) * 1000) / 10 : null`。
- **Concrete Test Cases**:
  - `src/features/dashboard/widgets/kpi-cards/components/__tests__/kpi-cards.test.tsx`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - 既存テスト全 PASS に加え、`whoscored` 2件（成功1/失敗1）+ `custom` 1件混在時に `filteredCount: 3`, `successRate: 50`, `homeCount`/`awayCount` が `whoscored` のみから集計されるケースを追加。
  - `src/services/event-filter.test.ts` が全 PASS すること。
- **Verification**:
  - `bun run ai:check src/services/event-filter.ts src/services/event-filter.test.ts src/features/dashboard/widgets/kpi-cards/lib/compute-event-kpis.ts src/features/dashboard/widgets/kpi-cards/components/__tests__/kpi-cards.test.tsx`

### Phase 2: タイムラインの `<Link>` 廃止・コピーゼロ反転・ブラー除去
- **Target Files**:
  - `[MODIFY]` `src/features/analysis/components/EventTimeline.tsx` (EventTimeline, L45-L160)
  - `[MODIFY]` `src/features/analysis/components/timeline/TimelineRowStandard.tsx` (TimelineRowStandard, L1-L170)
  - `[MODIFY]` `src/features/analysis/components/timeline/TimelineRowCustom.tsx` (TimelineRowCustom, L1-L100)
  - `[MODIFY]` `src/features/analysis/components/timeline/TimelineHeader.tsx` (TimelineHeader, L1-L10)
- **Reference Files (Read-Only)**:
  - `src/features/analysis/components/__tests__/TimelineRow.test.tsx`
- **Contract**:
  ```ts
  // 反転インデックス写像（O(1)・配列コピー禁止）
  // virtualIndex ∈ [0, events.length - 1]
  // rawIndex = sortOrder === 'desc' ? events.length - 1 - virtualIndex : virtualIndex
  // scrollVirtualIndex = sortOrder === 'desc' ? events.length - 1 - rawIndex : rawIndex
  ```
  - 振る舞い仕様・境界条件:
    1. `TimelineRowStandard` / `TimelineRowCustom`: `import Link from 'next/link'` を削除し、`<a href={tacticalUrl} target="_blank" rel="noopener noreferrer" ...>` に置換する。既存の `title`, `aria-label`, `className`, `onClick={(e) => e.stopPropagation()}` は維持する。
    2. `EventTimeline`: `sortedEvents` の `[...events].reverse()` を廃止する。`useVirtualizer` の `count` に `events.length` を直接渡し、描画時は `events[sortOrder === 'desc' ? events.length - 1 - virtualRow.index : virtualRow.index]` を取得する。`useEffect` の `selectedEventId` スクロールは `events.findIndex((ev) => String(ev.id) === selectedEventId)` から反転インデックスを計算して `rowVirtualizer.scrollToIndex` を呼ぶ。
    3. `EventTimeline` の `<Card>` から `backdrop-blur-xl` を削除し `bg-surface-l1 transition-none` を指定する。`TimelineHeader` から `backdrop-blur-md` を削除し `bg-surface-l1` とする。
- **Concrete Test Cases**:
  - `src/features/analysis/components/__tests__/TimelineRow.test.tsx`（既存実コンポーネントテスト）:
    - `Play` リンクが `role="link"` + `href` + `target="_blank"` を持ち、クリック時に親行の `onSelect` を呼ばないこと。
- **Verification**:
  - `bun run ai:check src/features/analysis/components/EventTimeline.tsx src/features/analysis/components/timeline/TimelineRowStandard.tsx src/features/analysis/components/timeline/TimelineRowCustom.tsx src/features/analysis/components/timeline/TimelineHeader.tsx src/features/analysis/components/__tests__/TimelineRow.test.tsx`

### Phase 3: サイドバー＆マッチメモの不要配列生成・重いブラー除去
- **Target Files**:
  - `[MODIFY]` `src/features/sidebar/components/MainSidebar.tsx` (Sidebar, L85-L105, L190-L205)
  - `[MODIFY]` `src/features/analysis/components/MatchMemoDisplay.tsx` (MatchMemoDisplay, L35-L55)
- **Reference Files (Read-Only)**:
  - `src/features/sidebar/components/SidebarFilters.test.tsx`
  - `src/features/sidebar/components/__tests__/new-sidebar-filters.test.tsx`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `MainSidebar.tsx`: `selectedTeam === 'all'` 時は未使用の `[...teams.home.players, ...teams.away.players]` 生成を削除する。`selectedTeam !== 'all'` ブランチでのみ `selectedTeam === teams.home.teamId.toString() ? teams.home.players : teams.away.players` を `FlatPlayerBadges` へ渡す。
    2. `MainSidebar.tsx`: デスクトップ/ドロワー共通コンテナ（L96）の `backdrop-blur-md` を削除する（`bg-[#121214]` のため視覚差異なし）。
    3. `MatchMemoDisplay.tsx`: `<Card>` から `backdrop-blur-md` と `transition-all duration-300` を削除して `bg-surface-l1 transition-colors` とし、装飾 `blur-[60px]` の `div` を削除する。
- **Concrete Test Cases**:
  - `src/features/sidebar/components/SidebarFilters.test.tsx` および `src/features/sidebar/components/__tests__/new-sidebar-filters.test.tsx` が全 PASS すること。
- **Verification**:
  - `bun run ai:check src/features/sidebar/components/MainSidebar.tsx src/features/analysis/components/MatchMemoDisplay.tsx src/features/sidebar/components/SidebarFilters.test.tsx src/features/sidebar/components/__tests__/new-sidebar-filters.test.tsx`

### Phase 4: `useDashboard` 遅延フィルタ分離（`useDeferredValue`）と `Dashboard` 配線
- **Target Files**:
  - `[MODIFY]` `src/features/dashboard/hooks/use-dashboard.ts` (useDashboard, L1-L44)
  - `[MODIFY]` `src/features/dashboard/components/Dashboard.tsx` (Dashboard, L55-L135)
  - `[MODIFY]` `src/features/dashboard/components/__tests__/Dashboard.test.tsx` (createMockDashboardReturn, L83-L130, L295-L332)
- **Reference Files (Read-Only)**:
  - `src/features/dashboard/hooks/use-dashboard-filters.ts`
  - `src/features/analysis/hooks/use-events.ts`
- **Contract**:
  ```ts
  // useDashboard 返却型に追加される必須フィールド（フォールバック不可）
  // filters: FilterState;        // Sidebar / TeamSummaryHeader 用（即時反映）
  // appliedFilters: FilterState; // useEvents / EventPitchSection / EventTimeline 用（useDeferredValue）
  export function useDashboard(matchId: string): ... & {
    filters: FilterState;
    appliedFilters: FilterState;
  };
  ```
  - 振る舞い仕様・境界条件:
    1. `useDashboard`: `const appliedFilters = useDeferredValue(filterOps.filters);` を定義し、`useEvents(matchId, appliedFilters)` へ渡す。戻り値オブジェクトに `appliedFilters` を含める。
    2. `Dashboard`:
       - `Sidebar` と `countActiveFilters(d.filters)`（`TeamSummaryHeader`）は即時 `d.filters` を使用する。
       - `EventPitchSection` の表示条件（`d.appliedFilters.timelineSource !== 'custom'`）および `selectedTeam={d.appliedFilters.selectedTeam}`、ならびに `EventTimeline` の `activeStrategies={d.appliedFilters.activeStrategies}` / `activeStrategyParams={d.appliedFilters.activeStrategyParams}` はすべて `d.appliedFilters` を使用する。
    3. `Dashboard.test.tsx`: `createMockDashboardReturn` に `appliedFilters` を追加（`overrides?.appliedFilters ?? resolvedFilters`）。
- **Concrete Test Cases**:
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`:
    - 既存テスト全 PASS。
    - 追加ケース: `filters.selectedTeam = '100'` かつ `appliedFilters.selectedTeam = 'all'` の過渡状態で、`Sidebar` には即時 `filters`、`EventPitchSection` には `appliedFilters.selectedTeam === 'all'` が渡ることを検証。
- **Verification**:
  - `bun run ai:check src/features/dashboard/hooks/use-dashboard.ts src/features/dashboard/components/Dashboard.tsx src/features/dashboard/components/__tests__/Dashboard.test.tsx`
