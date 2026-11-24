# TASK-217b: サイドバー新規フィルタ UI 統合（種別・時間帯・検索・ソース連動・一括リセット）

- **Status**: `DONE`
- **Commit**: `feat(sidebar): add event type, time range, keyword search filters and source-aware reset UI`
- **Execution Waves**:
  - Wave 1: Phase 1 (leaf filter UI components)
  - Wave 2: Phase 2 (MainSidebar integration after Wave 1)
  - Wave 3: Phase 3, Phase 4 (parallel Consumer wiring after Wave 2)
- **Negative Contracts**:
  - `rg(src/features/sidebar): \b(slate|zinc)-`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `TASK-217a` で確立した `FilterState`（`selectedEventTypes`, `periodFilter`, `minuteRange`, `searchQuery`）および `useDashboardFilters` のハンドラ群を前提とし、二重の状態を持たない。
  2. サイドバーのダークトークン設計（`#121214`, `#18181B`, `#FF8100`, `#EDEDED`, `#71717A`, `border-white/[0.07]`）を厳守し、`slate-*` / `zinc-*` クラスを使わない。
  3. `Sidebar` はクラブ試合（`Dashboard`）と代表試合（`NationalDashboard`）の双方から使われるため、両 Consumer で必須 props を漏れなく接続する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ソース連動表示制御**:
     - `timelineSource === 'custom'`: WhoScored 専用セクション（`TeamFilter`・Player Filter・`EventTypeFilter`・`OutcomeFilter`・`StrategyFilter`）を非表示にし、`KeywordSearchFilter` と `TimeRangeFilter` のみ表示する。
     - `timelineSource === 'whoscored'`: `TeamFilter`・Player Filter・`EventTypeFilter`・`TimeRangeFilter`・`OutcomeFilter`・`StrategyFilter` を表示し、`KeywordSearchFilter` は非表示。
     - `timelineSource === 'all'`: 全セクションを表示する。
  2. **一括リセットボタン**: `countActiveFilters(filters) > 0` のとき、サイドバーヘッダー（`Filters` タイトル横）に `Reset (N)` ボタンを表示し、クリックで `onResetFilters` を呼ぶ。
  3. **`EventTypeFilter` の表示件数と展開**: 件数上位8種を初期表示し、9種以上ある場合は `Show all (N)` / `Show less` トグルで全種別を展開できる（選択済み種別は常に表示対象）。`eventTypeCounts.length === 0` のときはセクション自体を非表示にする。
  4. **`TimelineSourceFilter` の型統一**: ローカル定義の `type TimelineSource` を削除し、`@/types` の `TimelineSource` を import する。
- **Consumers (同期更新対象)**:
  - `src/features/sidebar/components/MainSidebar.tsx`
  - `src/features/dashboard/components/Dashboard.tsx`
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`
  - `src/features/national-dashboard/components/NationalDashboard.tsx`
  - `src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx`

## 2. Implementation Phases

### Phase 1: 新規フィルタ UI リーフコンポーネント作成（種別・時間帯・検索）
- **Target Files**:
  - `[ADD]` `src/features/sidebar/components/event-type-filter.tsx` (~90 lines)
  - `[ADD]` `src/features/sidebar/components/time-range-filter.tsx` (~95 lines)
  - `[ADD]` `src/features/sidebar/components/keyword-search-filter.tsx` (~55 lines)
  - `[ADD]` `src/features/sidebar/components/__tests__/new-sidebar-filters.test.tsx` (~110 lines)
- **Reference Files (Read-Only)**:
  - `src/features/sidebar/components/OutcomeFilter.tsx`
  - `src/features/sidebar/components/TimelineSourceFilter.tsx`
  - `src/services/pass-receiver.ts`
- **Contract**:
  ```ts
  // EventTypeFilter.tsx
  export interface EventTypeFilterProps {
    eventTypeCounts: EventTypeCount[];
    selectedEventTypes: Set<string>;
    onToggle: (typeName: string) => void;
    onClear: () => void;
  }
  export function EventTypeFilter(props: EventTypeFilterProps): React.JSX.Element | null;

  // TimeRangeFilter.tsx
  export interface TimeRangeFilterProps {
    periodFilter: PeriodFilter;
    minuteRange: MinuteRange;
    onPeriodChange: (period: PeriodFilter) => void;
    onMinuteRangeChange: (range: MinuteRange) => void;
  }
  export function TimeRangeFilter(props: TimeRangeFilterProps): React.JSX.Element;

  // KeywordSearchFilter.tsx
  export interface KeywordSearchFilterProps {
    value: string;
    onChange: (query: string) => void;
    placeholder?: string;
  }
  export function KeywordSearchFilter(props: KeywordSearchFilterProps): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `EventTypeFilter`: `eventTypeCounts.length === 0` なら `null` を返す。各チップに `typeName` と `count` を表示し、クリックで `onToggle(typeName)`。選択数 > 0 時に `Clear` ボタン表示。9種以上ある場合は上位8種＋選択済みを表示し、`Show all (総数)` で全表示へ切り替え。
    2. `TimeRangeFilter`: ピリオド切替（`All`, `1H`, `2H` の `SegmentedControl`）と、分範囲入力（`Min` / `Max` の `type="number"`、`min={0}` `max={130}`）。空文字入力時は `null`、数値入力時は非負整数に変換して `onMinuteRangeChange` へ渡す。`min !== null || max !== null` のとき `Clear` ボタンで `{ min: null, max: null }` に戻す。
    3. `KeywordSearchFilter`: テキスト入力（`aria-label="Search memos"`）と、`value.length > 0` 時のクリアボタン（`aria-label="Clear search"`）。
- **Concrete Test Cases**:
  - `src/features/sidebar/components/__tests__/NewSidebarFilters.test.tsx`（内部 `vi.mock` 禁止）:
    - `EventTypeFilter`: 0件で非表示、チップクリックで `onToggle('Pass')`、`Clear` で `onClear`、10種渡すと初期8種のみ表示し `Show all (10)` クリックで全10種表示。
    - `TimeRangeFilter`: `1H` クリックで `onPeriodChange(1)`、Min 入力 `45` で `onMinuteRangeChange({ min: 45, max: null })`、空文字で `{ min: null, max: null }`。
    - `KeywordSearchFilter`: 入力で `onChange('build up')`、クリアボタンクリックで `onChange('')`。
- **Verification**:
  - `bun run ai:check src/features/sidebar/components/event-type-filter.tsx src/features/sidebar/components/time-range-filter.tsx src/features/sidebar/components/keyword-search-filter.tsx src/features/sidebar/components/__tests__/new-sidebar-filters.test.tsx`

### Phase 2: `MainSidebar` 統合・ソース連動表示・一括リセット
- **Target Files**:
  - `[MODIFY]` `src/features/sidebar/components/MainSidebar.tsx` (SidebarProps, Sidebar, L1-L187)
  - `[MODIFY]` `src/features/sidebar/components/TimelineSourceFilter.tsx` (TimelineSource import 統一, L1-L38)
  - `[MODIFY]` `src/features/sidebar/index.ts` (新規コンポーネント export 追加)
  - `[MODIFY]` `src/features/sidebar/components/SidebarFilters.test.tsx` (新 props・ソース連動・一括リセット検証)
- **Reference Files (Read-Only)**:
  - `src/services/event-filter.ts`
  - `src/features/sidebar/components/event-type-filter.tsx`
  - `src/features/sidebar/components/time-range-filter.tsx`
  - `src/features/sidebar/components/keyword-search-filter.tsx`
- **Contract**:
  ```ts
  // src/features/sidebar/components/MainSidebar.tsx
  export interface SidebarProps {
    metadata: Match;
    filters: FilterState;
    eventTypeCounts: EventTypeCount[];
    onTeamChange: (teamId: string) => void;
    onPlayerToggle: (playerId: number) => void;
    onPlayersClear: () => void;
    onOutcomeChange: (outcome: OutcomeType) => void;
    onStrategyToggle: (strategyId: string) => void;
    onStrategyParamChange: (strategyId: string, paramId: string, value: unknown) => void;
    onTimelineSourceChange: (source: TimelineSource) => void;
    onEventTypeToggle: (typeName: string) => void;
    onEventTypesClear: () => void;
    onPeriodChange: (period: PeriodFilter) => void;
    onMinuteRangeChange: (range: MinuteRange) => void;
    onSearchQueryChange: (query: string) => void;
    onResetFilters: () => void;
    isOpenOnMobile?: boolean;
    onClose?: () => void;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. ヘッダー右側に `activeFilterCount = countActiveFilters(filters)` が 0 より大きいときのみ `Reset ({activeFilterCount})` ボタンを表示し、クリックで `onResetFilters()` を呼ぶ。
    2. `isCustomOnly = timelineSource === 'custom'`、`showKeywordSearch = timelineSource !== 'whoscored'` とする。
    3. `isCustomOnly` が `true` のときは `TeamFilter`・Player Filter・`EventTypeFilter`・`OutcomeFilter`・`StrategyFilter` を描画せず、`KeywordSearchFilter` と `TimeRangeFilter` のみ描画する。
    4. `isCustomOnly` が `false` のときは従来フィルタ＋`EventTypeFilter`＋`TimeRangeFilter`（`all` 時は `KeywordSearchFilter` も先頭に表示）を描画する。
- **Concrete Test Cases**:
  - `src/features/sidebar/components/SidebarFilters.test.tsx`（内部 `vi.mock` 禁止）:
    - `timelineSource: 'custom'` 時に `Player Filter` や `Event Scopes` が非表示で `KeywordSearchFilter` と `TimeRangeFilter` が表示されること。
    - `timelineSource: 'whoscored'` 時に `EventTypeFilter` と `Player Filter` が表示され、`KeywordSearchFilter` が非表示であること。
    - フィルタ有効時に `Reset` ボタンが表示され、クリックで `onResetFilters` が呼ばれること。
    - `slate-*` / `zinc-*` クラスが存在しないこと。
- **Verification**:
  - `bun run ai:check src/features/sidebar/components/MainSidebar.tsx src/features/sidebar/components/TimelineSourceFilter.tsx src/features/sidebar/index.ts src/features/sidebar/components/SidebarFilters.test.tsx`

### Phase 3: `Dashboard` へ新 `Sidebar` props 接続
- **Target Files**:
  - `[MODIFY]` `src/features/dashboard/components/Dashboard.tsx` (Sidebar props 接続, L60-L80)
  - `[MODIFY]` `src/features/dashboard/components/__tests__/Dashboard.test.tsx` (Sidebar props 検証)
- **Reference Files (Read-Only)**:
  - `src/features/dashboard/hooks/use-dashboard.ts`
  - `src/features/sidebar/components/MainSidebar.tsx`
- **Contract**:
  - `Dashboard.tsx` の `<Sidebar>` に以下を接続する:
    - `eventTypeCounts={d.eventTypeCounts}`
    - `onEventTypeToggle={d.handleEventTypeToggle}`
    - `onEventTypesClear={d.handleEventTypesClear}`
    - `onPeriodChange={d.handlePeriodChange}`
    - `onMinuteRangeChange={d.handleMinuteRangeChange}`
    - `onSearchQueryChange={d.handleSearchQueryChange}`
    - `onResetFilters={d.handleResetFilters}`
- **Concrete Test Cases**:
  - `src/features/dashboard/components/__tests__/Dashboard.test.tsx`:
    - `Dashboard` が `Sidebar` へ `eventTypeCounts` と `onResetFilters` 等の新 props を漏れなく渡すことを検証。
- **Verification**:
  - `bun run ai:check src/features/dashboard/components/Dashboard.tsx src/features/dashboard/components/__tests__/Dashboard.test.tsx`

### Phase 4: `NationalDashboard` へ新 `Sidebar` props 接続
- **Target Files**:
  - `[MODIFY]` `src/features/national-dashboard/components/NationalDashboard.tsx` (Sidebar props 接続, L38-L55)
  - `[MODIFY]` `src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx` (新ハンドラ接続検証)
- **Reference Files (Read-Only)**:
  - `src/features/national-dashboard/hooks/use-national-dashboard.ts`
  - `src/features/sidebar/components/MainSidebar.tsx`
- **Contract**:
  - `NationalDashboard.tsx` の `<Sidebar>` に `Dashboard` と同じ7つの新 props（`eventTypeCounts={d.eventTypeCounts}`, `onEventTypeToggle`, `onEventTypesClear`, `onPeriodChange`, `onMinuteRangeChange`, `onSearchQueryChange`, `onResetFilters`）を接続する。
- **Concrete Test Cases**:
  - `src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx`:
    - `NationalDashboard` がエラーなくレンダリングされ、新 `Sidebar` props と互換であることを検証。
- **Verification**:
  - `bun run ai:check src/features/national-dashboard/components/NationalDashboard.tsx src/features/national-dashboard/components/__tests__/NationalDashboard.test.tsx`
