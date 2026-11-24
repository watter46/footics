# TASK-217a: WhoScored 試合分析コア刷新（母数修正・パス受け手算出・フィルタロジック・Hook 刷新）

- **Status**: `DONE`
- **Commit**: `feat(analysis): overhaul match filter core, fix total count, and add pass receiver enrichment`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2, Phase 3 (parallel after Wave 1)
  - Wave 3: Phase 4, Phase 5 (parallel after Wave 2)
- **Negative Contracts**:
  - `rg: refreshTimestamp`
  - `rg: refreshTrigger`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `NationalDashboard` は `useDashboardFilters` を共用しており、代表試合はカスタムイベント中心のため初期ソース `'custom'` を維持する（クラブ試合 `Dashboard` の初期ソースは `'whoscored'`）。
  2. パス受け手（`receiver_player_id`）の推定は必ず「フィルタ適用前の全 WhoScored イベント（`period` ➔ `expanded_minute` ➔ `second` ➔ `event_id` 昇順）」に対して実行し、フィルタ欠落による誤推定を防ぐ。DB スキーマ変更は行わない。
  3. `totalCount` は「フィルタ後件数」ではなく「選択中 `timelineSource` に一致する母数件数」を返す。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **Zero Fallback**: `FilterState.refreshTimestamp` と `useCustomEventOperations` の `refreshTrigger` を完全廃止し、TanStack Query の `queryClient.invalidateQueries({ queryKey: eventKeys.byMatch(matchId) })` へ一本化する。
  2. `TimelineSource = 'all' | 'whoscored' | 'custom'` を `src/types/index.ts` に一元定義し、`FilterState` と各 Hook から共有する。
  3. `timelineSource === 'custom'` のときはチーム・選手・成否・イベント種別・Event Scopes の WhoScored 専用フィルタを無視し、時間帯（ピリオド・分範囲）と `searchQuery`（`custom_label` / `custom_memo` 部分一致・大文字小文字無視）のみを適用する。
  4. `timelineSource === 'all'` かつ WhoScored 専用フィルタが1つでも有効な場合、カスタムイベントは該当条件に一致しないため除外される（既存挙動と整合）。`searchQuery` 指定時はカスタムイベントの `custom_label` / `custom_memo` または WhoScored イベントの `type_name` に部分一致する行を残す。
  5. テストは内部モジュールの `vi.mock` を禁止し、純粋関数 I/O テストおよび実 `QueryClientProvider` 接続テストで検証する（既存 `Dashboard.test.tsx` / `NationalDashboard.test.tsx` は型同期のみ行い、新規モックは追加しない）。
- **Consumers (同期更新対象)**:
  - `src/features/dashboard/hooks/use-dashboard.ts`
  - `src/features/dashboard/components/Dashboard.tsx`
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`
  - `src/features/national-dashboard/hooks/use-national-dashboard.ts`
  - `src/features/national-dashboard/components/NationalDashboard.tsx`
  - `src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx`
  - `src/features/sidebar/components/SidebarFilters.test.tsx`

## 2. Implementation Phases

### Phase 1: 型定義・パス受け手算出・イベントフィルタ純粋ロジック刷新
- **Target Files**:
  - `[MODIFY]` `src/types/index.ts` (FilterState L175-L183, EventRow L189-L215)
  - `[ADD]` `src/services/pass-receiver.ts` (~90 lines)
  - `[MODIFY]` `src/services/event-filter.ts` (L1-L75)
  - `[MODIFY]` `src/services/event-filter.test.ts` (L1-L140)
- **Reference Files (Read-Only)**:
  - `src/registry/index.ts`
  - `src/registry/events/successful-pass.ts`
- **Contract**:
  ```ts
  // src/types/index.ts
  export type TimelineSource = 'all' | 'whoscored' | 'custom';
  export type PeriodFilter = 'all' | 1 | 2;
  export interface MinuteRange {
    min: number | null;
    max: number | null;
  }
  export interface FilterState {
    selectedTeam: string;
    selectedPlayers: Set<number>;
    outcomeFilter: OutcomeFilter;
    activeStrategies: Set<string>;
    activeStrategyParams: Record<string, Record<string, unknown>>;
    timelineSource: TimelineSource;
    selectedEventTypes: Set<string>;
    periodFilter: PeriodFilter;
    minuteRange: MinuteRange;
    searchQuery: string;
  }
  // EventRow に以下を追加（既存フィールド維持）:
  // receiver_player_id?: number | null;

  // src/services/pass-receiver.ts
  export interface EventTypeCount {
    typeName: string;
    count: number;
  }
  export function sortMatchEvents(events: EventRow[]): EventRow[];
  export function enrichPassReceivers(sortedEvents: EventRow[]): EventRow[];
  export function extractEventTypeCounts(events: EventRow[]): EventTypeCount[];

  // src/services/event-filter.ts
  export function filterEvents(events: EventRow[], filterState: FilterState): EventRow[];
  export function countEventsBySource(events: EventRow[], source: TimelineSource): number;
  export function countActiveFilters(filterState: FilterState): number;
  ```
  - 振る舞い仕様・境界条件:
    1. `sortMatchEvents`: `period` 昇順 ➔ `expanded_minute` 昇順 ➔ `second` 昇順 ➔ `event_id` 昇順で非破壊ソートして新配列を返す。
    2. `enrichPassReceivers`: `source === 'whoscored'` のみを時系列順に走査し、`type_value === 1 && outcome === true`（成功パス）に対して直後の WhoScored イベントを確認。直後イベントが同一 `period`・同一 `team_id`・`player_id !== null`・`player_id !== pass.player_id` なら `receiver_player_id: next.player_id` を付与、それ以外は `receiver_player_id: null`。パス以外のイベントは元オブジェクトをそのまま返す。カスタムイベントはスキップして順番比較に含めない。
    3. `extractEventTypeCounts`: `source === 'whoscored'` の `type_name`（空文字除外）ごとの件数を集計し、`count` 降順 ➔ `typeName` 昇順で返す。
    4. `filterEvents`:
       - `timelineSource === 'custom'` 時は `isSourceMatch` + `isPeriodMatch` + `isMinuteRangeMatch` + `isSearchQueryMatch` のみ適用（WhoScored 専用フィルタは無視）。
       - `timelineSource === 'whoscored' | 'all'` 時は全条件を AND 結合。`selectedEventTypes.size > 0` 時は `selectedEventTypes.has(event.type_name)`。`periodFilter !== 'all'` 時は `event.period === periodFilter`。`minuteRange.min !== null` 時は `event.minute >= min`、`max !== null` 時は `event.minute <= max`。`searchQuery.trim() !== ''` 時は小文字部分一致で `custom_label` / `custom_memo` / `type_name` のいずれかに一致。
    5. `countEventsBySource`: `source === 'all'` なら `events.length`、それ以外は `event.source === source` の件数。
    6. `countActiveFilters`: `timelineSource === 'custom'` 時は `(periodFilter !== 'all' ? 1 : 0) + (min/max いずれか非null ? 1 : 0) + (searchQuery.trim() ? 1 : 0)`。それ以外はさらに `selectedTeam !== 'all'`・`selectedPlayers.size > 0`・`outcomeFilter !== 'all'`・`selectedEventTypes.size > 0`・`activeStrategies.size` を加算。
- **Concrete Test Cases**:
  - `src/services/event-filter.test.ts`（`vi.mock('@/registry')` を完全撤去し本物の `successful-pass` 等で検証）:
    - `sortMatchEvents`: 同一 `period/minute/second` でも `event_id` 昇順に整列される。
    - `enrichPassReceivers`: 成功パス直後に同一チーム別選手イベントがある ➔ `receiver_player_id` が次選手 ID。相手チーム・ピリオド跨ぎ・失敗パス・間にカスタムイベントが挟まるケース ➔ 正しく `null` またはカスタムを無視して次 WhoScored 選手 ID を取得。
    - `extractEventTypeCounts`: WhoScored 種別のみ集計され件数降順で返る（カスタム除外）。
    - `filterEvents`: `selectedEventTypes` / `periodFilter` / `minuteRange` / `searchQuery` の境界値、および `timelineSource: 'custom'` 時に `selectedTeam` や `selectedPlayers` があってもカスタムイベントが消えないこと。
    - `countEventsBySource` / `countActiveFilters`: ソース別母数およびアクティブ数カウントが期待通り。
- **Verification**:
  - `bun run ai:check src/types/index.ts src/services/pass-receiver.ts src/services/event-filter.ts src/services/event-filter.test.ts`

### Phase 2: `useEvents` 母数修正＆受け手付与＋`useDashboardFilters` 刷新
- **Target Files**:
  - `[MODIFY]` `src/features/analysis/hooks/use-events.ts` (UseEventsResult, useEvents, L10-L80)
  - `[MODIFY]` `src/features/dashboard/hooks/use-dashboard-filters.ts` (useDashboardFilters, L1-L84)
  - `[MODIFY]` `src/features/analysis/hooks/__tests__/use-events.test.tsx` (L1-L117)
- **Reference Files (Read-Only)**:
  - `src/services/pass-receiver.ts`
  - `src/services/event-filter.ts`
- **Contract**:
  ```ts
  // src/features/analysis/hooks/use-events.ts
  export interface UseEventsResult {
    events: EventRow[];
    totalCount: number;
    eventTypeCounts: EventTypeCount[];
    isQuerying: boolean;
  }
  export function useEvents(matchId: string, filters: FilterState): UseEventsResult;

  // src/features/dashboard/hooks/use-dashboard-filters.ts
  export function createInitialFilterState(defaultSource?: TimelineSource): FilterState;
  export function useDashboardFilters(defaultSource?: TimelineSource): {
    filters: FilterState;
    handleTeamChange: (teamId: string) => void;
    handlePlayerToggle: (playerId: number) => void;
    handlePlayersClear: () => void;
    handleOutcomeChange: (outcome: OutcomeFilter) => void;
    handleStrategyToggle: (strategyId: string) => void;
    handleStrategyParamChange: (strategyId: string, paramId: string, value: unknown) => void;
    handleTimelineSourceChange: (source: TimelineSource) => void;
    handleEventTypeToggle: (typeName: string) => void;
    handleEventTypesClear: () => void;
    handlePeriodChange: (period: PeriodFilter) => void;
    handleMinuteRangeChange: (range: MinuteRange) => void;
    handleSearchQueryChange: (query: string) => void;
    handleResetFilters: () => void;
  };
  ```
  - 振る舞い仕様・境界条件:
    1. `useEvents` の `queryFn`: `getEventsByMatch` と `getCustomEventsByMatch` の結合配列に `sortMatchEvents` ➔ `enrichPassReceivers` を適用して返す。
    2. `useEvents` の戻り値: `totalCount` は `countEventsBySource(rawEvents, filters.timelineSource)`（選択中ソースの母数）。`eventTypeCounts` は `useMemo(() => extractEventTypeCounts(rawEvents), [rawEvents])`。
    3. `useDashboardFilters(defaultSource = 'whoscored')`: `createInitialFilterState(defaultSource)` で初期化。`handleResetFilters` は現在の `timelineSource` を維持したまま他の全フィルタ条件を初期状態へリセットする。
- **Concrete Test Cases**:
  - `src/features/analysis/hooks/__tests__/use-events.test.tsx`:
    - フィルタ適用時（例：10件中2件ヒット）に `events.length === 2` かつ `totalCount === 10`（母数）になること。
    - `timelineSource: 'custom'` 時は `totalCount` がカスタムイベント総数になること。
    - 成功パスに `receiver_player_id` が付与され、`eventTypeCounts` が件数降順で返ること。
- **Verification**:
  - `bun run ai:check src/features/analysis/hooks/use-events.ts src/features/dashboard/hooks/use-dashboard-filters.ts src/features/analysis/hooks/__tests__/use-events.test.tsx`

### Phase 3: `useCustomEventOperations` の `refreshTrigger` 廃止＆Sidebar テスト型同期
- **Target Files**:
  - `[MODIFY]` `src/features/dashboard/hooks/use-custom-event-operations.ts` (useCustomEventOperations, L1-L66)
  - `[MODIFY]` `src/features/dashboard/hooks/__tests__/use-custom-event-operations.test.ts` (L1-L95)
  - `[MODIFY]` `src/features/sidebar/components/SidebarFilters.test.tsx` (mockFilters, L35-L45)
- **Reference Files (Read-Only)**:
  - `src/lib/query-keys.ts`
  - `src/types/index.ts`
- **Contract**:
  ```ts
  // src/features/dashboard/hooks/use-custom-event-operations.ts
  export function useCustomEventOperations(matchId: string): {
    handleEditCustomEvent: (event: EventRow) => void;
    handleDeleteCustomEvent: (eventId: string) => Promise<void>;
    handleRefreshCustomEvents: () => void;
  };
  ```
  - 振る舞い仕様・境界条件:
    1. `refreshTrigger` state と `setRefreshTrigger` を完全削除する。
    2. `useQueryClient()` を取得し、`handleDeleteCustomEvent` の `deleteCustomEvent(eventId)` 完了後および `handleRefreshCustomEvents` 呼び出し時に `queryClient.invalidateQueries({ queryKey: eventKeys.byMatch(matchId) })` を実行する。
    3. `SidebarFilters.test.tsx` の `mockFilters` に新 `FilterState` 必須フィールド（`selectedEventTypes`, `periodFilter`, `minuteRange`, `searchQuery`）を追加して型エラーを解消する。
- **Concrete Test Cases**:
  - `src/features/dashboard/hooks/__tests__/use-custom-event-operations.test.ts`:
    - 実 `QueryClient` + `QueryClientProvider` で `renderHook` し、`handleDeleteCustomEvent`（`confirm` が `true` のとき）および `handleRefreshCustomEvents` 実行時に `eventKeys.byMatch(matchId)` が invalidate されることを検証。
- **Verification**:
  - `bun run ai:check src/features/dashboard/hooks/use-custom-event-operations.ts src/features/dashboard/hooks/__tests__/use-custom-event-operations.test.ts src/features/sidebar/components/SidebarFilters.test.tsx`

### Phase 4: `Dashboard` 側 Consumer 同期更新（`refreshTimestamp` 削除・`countActiveFilters` 統一）
- **Target Files**:
  - `[MODIFY]` `src/features/dashboard/hooks/use-dashboard.ts` (useDashboard, L1-L39)
  - `[MODIFY]` `src/features/dashboard/components/Dashboard.tsx` (Dashboard, L45-L60)
  - `[MODIFY]` `src/features/dashboard/components/__tests__/Dashboard.test.tsx` (createMockDashboardReturn, L70-L130)
- **Reference Files (Read-Only)**:
  - `src/services/event-filter.ts`
  - `src/features/analysis/hooks/use-events.ts`
- **Contract**:
  ```ts
  // useDashboard(matchId) の返却オブジェクトに追加:
  // eventTypeCounts: EventTypeCount[]
  // 削除: refreshTrigger, setRefreshTrigger, queryFilters 内の refreshTimestamp
  ```
  - 振る舞い仕様・境界条件:
    1. `useDashboard`: `useDashboardFilters('whoscored')`・`useCustomEventOperations(matchId)` を呼び出し、`useEvents(matchId, filterOps.filters)` へ直接渡す。`eventTypeCounts` を返却オブジェクトに含める。
    2. `Dashboard.tsx`: `activeFilterCount` の手計算を `countActiveFilters(d.filters)` へ置換。
    3. `Dashboard.test.tsx`: モック返却オブジェクトから `refreshTrigger` / `setRefreshTrigger` を削除し、新 `FilterState` フィールド・`eventTypeCounts: []`・新フィルタハンドラを追加して全既存テストを通す。
- **Concrete Test Cases**:
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`:
    - 既存全テストケースが新 `FilterState` / `countActiveFilters` で PASS すること。
    - `selectedEventTypes` や `periodFilter` が設定されているとき `activeFilterCount` に反映されること。
- **Verification**:
  - `bun run ai:check src/features/dashboard/hooks/use-dashboard.ts src/features/dashboard/components/Dashboard.tsx src/features/dashboard/components/__tests__/Dashboard.test.tsx`

### Phase 5: `NationalDashboard` 側 Consumer 同期更新（初期 `'custom'` 維持・母数修正）
- **Target Files**:
  - `[MODIFY]` `src/features/national-dashboard/hooks/use-national-dashboard.ts` (useNationalDashboard, L25-L45, L168-L270)
  - `[MODIFY]` `src/features/national-dashboard/components/NationalDashboard.tsx` (NationalDashboard, L18-L124)
  - `[MODIFY]` `src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx` (L23-L68)
- **Reference Files (Read-Only)**:
  - `src/services/event-filter.ts`
  - `src/features/dashboard/hooks/use-dashboard-filters.ts`
- **Contract**:
  ```ts
  // useNationalDashboard の返却に追加:
  // totalCount: number (選択中ソースの母数)
  // eventTypeCounts: EventTypeCount[] (常に [])
  // + useDashboardFilters('custom') の全ハンドラを返却
  ```
  - 振る舞い仕様・境界条件:
    1. `useNationalDashboard`: `useDashboardFilters('custom')` を呼び出し、代表試合の初期表示を `'custom'` に維持する。`totalCount` は `countEventsBySource(allMemos, filters.timelineSource)` を返す。
    2. `NationalDashboard.tsx`: `activeFilterCount` を `countActiveFilters(d.filters)` に置換し、`EventTimeline` へ `totalCount={d.totalCount}` を渡す。
    3. `NationalDashboard.test.tsx`: 新 `FilterState` 必須フィールドおよび `totalCount` / 新ハンドラをモックへ補完する。
- **Concrete Test Cases**:
  - `src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx`:
    - 既存レンダリング＆トークン検証テストが新 `FilterState` / `countActiveFilters` で PASS すること。
- **Verification**:
  - `bun run ai:check src/features/national-dashboard/hooks/use-national-dashboard.ts src/features/national-dashboard/components/NationalDashboard.tsx src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx`
