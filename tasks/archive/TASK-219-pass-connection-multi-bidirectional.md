# TASK-219: Pass Connection フィルタの複数選手選択・双方向対応

- **Status**: `DONE`
- **Commit**: `feat(sidebar): support multi-player and bidirectional pass connection filter`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2, Phase 3 (parallel after Wave 1)
  - Wave 3: Phase 4 (sequential after Phase 3)
  - Wave 4: Phase 5 (sequential after Phase 2, Phase 4)
- **Negative Contracts**:
  - `rg(src/registry,src/features/sidebar,src/features/dashboard): 'player'`
  - `rg: StrategyPlayerParams`
  - `absent: src/features/sidebar/components/strategy-player-params.tsx`
  - `absent: src/features/sidebar/components/__tests__/strategy-player-params.test.tsx`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **OCP 準拠**: `StrategyFilter.tsx` と `use-dashboard-filters.ts` は特定 Strategy ID（`'pass-connection'` 等）をハードコードせず、`param.type === 'player-connection'` の宣言のみで汎用処理する。
  2. **AND 結合の維持**: `src/services/event-filter.ts` の `filterEvents`（`selectedPlayers` × `activeStrategies` の AND 結合）および `countActiveFilters` の仕様は変更しない。
  3. **デザインシステム制約**: `src/features/sidebar/components/` 配下の全ファイルでレガシーパレットクラス（`slate-*` / `zinc-*`）を使用しない（`SidebarFilters.test.tsx` で検証）。
  4. **HTML/a11y 準拠**: 選択済みチップの削除 `<button>` を `<Popover.Trigger>` ボタン内に入れ子にしない（トリガーボタンとチップリストを兄弟要素として分離）。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **新旧二重持ち・フォールバック全面禁止**: `StrategyParameter['type']` の `'player'` と旧 `passer` / `receiver` 単一 `number` 定義を完全廃止し、`type: 'player-connection'`（値型 `PlayerConnectionParam`）へ一本化する。
  2. **値型と正規化**: `PlayerConnectionParam = { from: number[]; to: number[]; bidirectional: boolean }`。`normalizePlayerConnectionParam(value: unknown)` で非配列・非有限数値・重複 ID を安全に正規化し、未設定時は `{ from: [], to: [], bidirectional: false }` を返す。
  3. **判定式**: 成功パス（`type_value === 1 && outcome === true`）前提。`matchDir(p, r, from, to) = (from.length === 0 || (p !== null && from.includes(p))) && (to.length === 0 || (r !== null && to.includes(r)))`。`bidirectional` が `false` なら `matchDir(p, r, from, to)`、`true` なら `matchDir(p, r, from, to) || matchDir(p, r, to, from)`。同一選手の `from` / `to` 両欄重複選択は許可する。
  4. **チーム絞り込みと切替リセット**:
     - `selectedTeam !== 'all'` 時は該当チームのみ表示。`selectedTeam === 'all'` 時でも `from` または `to` に 1 人以上選択された時点で両欄ともその選手の所属チームのみ表示する。
     - `clearPlayerStrategyParams` は `type === 'player-connection'` の `from` / `to` を `[]` にリセットしつつ `bidirectional` は維持する。
  5. **UI コンポーネント**: `@base-ui/react/popover`（Portal 描画）+ 既存 `SegmentedControl` + 既存 `sortPlayersByPosition`（`PlayerBadgeGroup.tsx` から export）を使用する。新規ライブラリ追加なし。
  6. **注意アイコン条件**: 上部 `Player Filter` 選択中（`hasActivePlayerFilter === true`）かつ `bidirectional === true` のときのみ、方向切替行に注意アイコン（`title` / `aria-label` で AND 結合による逆方向パス除外の可能性を案内）を表示する。
- **Consumers (同期更新対象)**:
  - `src/registry/event-strategy.ts`
  - `src/registry/events/pass-connection.ts`
  - `src/features/dashboard/hooks/use-dashboard-filters.ts`
  - `src/features/analysis/components/PlayerBadgeGroup.tsx`
  - `src/features/sidebar/components/player-multi-select-popover.tsx`
  - `src/features/sidebar/components/strategy-player-connection-param.tsx`
  - `src/features/sidebar/components/StrategyFilter.tsx`
  - `src/features/sidebar/components/MainSidebar.tsx`

## 2. Implementation Phases

### Phase 1: 戦略型移行と PassConnectionStrategy 複数・双方向判定
- **Target Files**:
  - `[MODIFY]` `src/registry/event-strategy.ts` (L1-L18)
  - `[MODIFY]` `src/registry/events/pass-connection.ts` (L1-L36)
  - `[MODIFY]` `src/registry/events/__tests__/pass-connection.test.ts` (L1-L172)
- **Reference Files (Read-Only)**:
  - `src/services/event-filter.ts`
- **Contract**:
  ```ts
  export interface PlayerConnectionParam {
    from: number[];
    to: number[];
    bidirectional: boolean;
  }

  export interface StrategyParameter {
    id: string;
    type: 'player-connection' | 'length' | 'zone';
    label: string;
    required?: boolean;
  }

  export function normalizePlayerConnectionParam(
    value: unknown,
  ): PlayerConnectionParam;
  ```
  - 振る舞い仕様・境界条件:
    1. `normalizePlayerConnectionParam`: `value` が非オブジェクトなら `{ from: [], to: [], bidirectional: false }`。`from` / `to` は配列要素から `typeof x === 'number' && Number.isFinite(x)` のみ抽出して重複除去。`bidirectional` は `value.bidirectional === true` のみ `true`。
    2. `PassConnectionStrategy.params`: `[{ id: 'connection', type: 'player-connection', label: 'Pass Connection' }]` の 1 本に統合し、`description` も複数選手・双方向対応の説明へ更新。
    3. `PassConnectionStrategy.predicate(event, params)`:
       - `event.type_value !== 1 || event.outcome !== true` は即 `false`。
       - `const { from, to, bidirectional } = normalizePlayerConnectionParam(params.connection);`
       - `matchDir(p, r, fromIds, toIds)` = `(fromIds.length === 0 || (p !== null && fromIds.includes(p))) && (toIds.length === 0 || (r !== null && toIds.includes(r)))`
       - `bidirectional` が `true` なら `matchDir(p, r, from, to) || matchDir(p, r, to, from)`、`false` なら `matchDir(p, r, from, to)`。
- **Concrete Test Cases**:
  - `src/registry/events/__tests__/pass-connection.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `normalizePlayerConnectionParam`: `undefined` / `null` / `NaN`・重複 ID 混入入力 ➔ 正規化済み `PlayerConnectionParam`
    - 非パス / 失敗パス ➔ `false`；`params` 空または空配列 ➔ 成功パス（`receiver_player_id === null` 含む）は `true`
    - 片方向・複数選手 (`from: [10, 11], to: [20, 21], bidirectional: false`): `10 -> 21` は `true`、`20 -> 10` と `10 -> 30` は `false`
    - 双方向・複数選手 (`bidirectional: true`): `10 -> 21` と `21 -> 11` は `true`、`10 -> 11` と `30 -> 20` は `false`
    - 双方向・片側空 (`from: [10], to: [], bidirectional: true` および `from: [], to: [10], bidirectional: true`): `10 -> 99` と `99 -> 10` は `true`、`20 -> 30` は `false`
    - 同一グループ内 (`from: [10, 11], to: [10, 11], bidirectional: true`): `10 -> 11` と `11 -> 10` は `true`、`10 -> 20` は `false`
    - `filterEvents` 結合: 双方向指定時でも `selectedPlayers` に含まれない出し手の逆方向パスは AND 条件で除外されること
- **Verification**:
  - `bun run ai:check src/registry/event-strategy.ts src/registry/events/pass-connection.ts src/registry/events/__tests__/pass-connection.test.ts`

### Phase 2: チーム切替時の選手接続クリア処理の移行
- **Target Files**:
  - `[MODIFY]` `src/features/dashboard/hooks/use-dashboard-filters.ts` (clearPlayerStrategyParams, L13-L45)
  - `[MODIFY]` `src/features/dashboard/hooks/__tests__/use-dashboard-filters.test.ts` (L1-L56)
- **Reference Files (Read-Only)**:
  - `src/registry/event-strategy.ts`
  - `src/registry/events/pass-connection.ts`
- **Contract**:
  ```ts
  export function clearPlayerStrategyParams(
    activeStrategyParams: Record<string, Record<string, unknown>>,
  ): Record<string, Record<string, unknown>>;
  ```
  - 振る舞い仕様・境界条件:
    1. `eventStrategies` から `param.type === 'player-connection'` のパラメータ ID 集合を Strategy ID ごとに収集する（Strategy ID ハードコード禁止）。
    2. 対象 `paramId` が `activeStrategyParams[strategyId]` に存在する場合、`normalizePlayerConnectionParam(value)` の結果を用いて `{ from: [], to: [], bidirectional: normalized.bidirectional }` に置換する（`from` / `to` のみクリアし、`bidirectional` を保持）。
    3. 対象 `paramId` が未設定の Strategy には新しいキーを追加しない。非 `player-connection` パラメータは保持し、入力を破壊的変更しない。
- **Concrete Test Cases**:
  - `src/features/dashboard/hooks/__tests__/use-dashboard-filters.test.ts`（内部 `vi.mock` 禁止）:
    - `clearPlayerStrategyParams`: `bidirectional: true` の `{ from: [10], to: [20, 21], bidirectional: true }` ➔ `{ from: [], to: [], bidirectional: true }`、他 Strategy パラメータ保持、入力オブジェクト不変
    - `clearPlayerStrategyParams`: `bidirectional: false` 時 ➔ `{ from: [], to: [], bidirectional: false }`
    - `useDashboardFilters`: `handleStrategyParamChange('pass-connection', 'connection', { from: [10], to: [20], bidirectional: true })` 後の `handleTeamChange('200')` ➔ `selectedTeam === '200'`, `selectedPlayers.size === 0`, `connection` が `{ from: [], to: [], bidirectional: true }` になり他 Strategy パラメータ保持
- **Verification**:
  - `bun run ai:check src/features/dashboard/hooks/use-dashboard-filters.ts src/features/dashboard/hooks/__tests__/use-dashboard-filters.test.ts`

### Phase 3: 複数選手選択ポップオーバー UI の構築
- **Target Files**:
  - `[MODIFY]` `src/features/analysis/components/PlayerBadgeGroup.tsx` (sortPlayersByPosition, L49-L55 に export 追加のみ)
  - `[ADD]` `src/features/sidebar/components/player-multi-select-popover.tsx` (~160 lines)
  - `[ADD]` `src/features/sidebar/components/__tests__/player-multi-select-popover.test.tsx` (~120 lines)
- **Reference Files (Read-Only)**:
  - `src/components/ui/menu.tsx`
- **Contract**:
  ```ts
  export type StrategyTeamOption = Match['teams']['home'];

  export interface PlayerMultiSelectPopoverProps {
    label: string;
    selectedPlayerIds: number[];
    teamOptions: StrategyTeamOption[];
    allTeams: Match['teams'];
    onChange: (nextPlayerIds: number[]) => void;
  }

  export function PlayerMultiSelectPopover(
    props: PlayerMultiSelectPopoverProps,
  ): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `PlayerBadgeGroup.tsx`: 既存 `sortPlayersByPosition` に `export` キーワードのみ追加する（挙動変更なし、`@/features/analysis` バレル経由で自動再 export される）。
    2. ラベル行: `label` と、`selectedPlayerIds.length > 0` 時のみ `Clear` ボタン（クリックで `onChange([])`）を表示。
    3. トリガーボタン（`@base-ui/react/popover` の `Popover.Trigger`）: 未選択時は `All Players`、選択時は `${selectedPlayerIds.length} selected`＋下矢印アイコン。`aria-label={label}` を付与。
    4. 選択済みチップ群（トリガーボタンの**外・直下**に兄弟配置、button 入れ子禁止）: `selectedPlayerIds` ごとに選手名（`allTeams` から解決）と `×` 削除ボタン（`aria-label={`Remove ${name}`}`）を `flex-wrap` 描画。クリックで該当 ID を除外した配列を `onChange` へ渡す。
    5. ポップオーバー本体（`Popover.Portal` + `Popover.Positioner` (`z-[100]`) + `Popover.Popup`）: 上部に選手名検索 `<input type="text" aria-label={`Search ${label}`}>`（大文字小文字無視の部分一致）、下部に `teamOptions` ごとの選手リスト（2 チーム時のみチーム名見出し表示、各チーム内は `sortPlayersByPosition` 順）。各選手行は `<button type="button" role="checkbox" aria-checked={isSelected}>` でクリック時に追加/解除（ポップオーバーは閉じない）。ポップオーバー開閉時に検索語を空へリセット。
    6. デザイン規約: `slate-*` / `zinc-*` 禁止。`#18181B`, `#121214`, `#0D0D0E`, `#F4F4F5`, `#A1A1AA`, `#71717A`, `#FF8100`, `white/[0.07]` 系トークンを使用。
- **Concrete Test Cases**:
  - `src/features/sidebar/components/__tests__/player-multi-select-popover.test.tsx`（内部 `vi.mock` 禁止）:
    - 未選択時は `All Players` 表示かつ `Clear` 非表示；トリガークリックでポップオーバーが開きポジション順で選手が表示される
    - 検索入力で選手名部分一致フィルタされ、複数選手クリックでポップオーバーを閉じずに `onChange` が配列で呼ばれる
    - 選択済みチップの `Remove <name>` クリックで該当 ID のみ除外され、`Clear` クリックで `onChange([])` が呼ばれる
    - 2 チーム時のみチーム見出しが表示され、1 チーム時は見出し省略される
- **Verification**:
  - `bun run ai:check src/features/analysis/components/PlayerBadgeGroup.tsx src/features/sidebar/components/player-multi-select-popover.tsx src/features/sidebar/components/__tests__/player-multi-select-popover.test.tsx`

### Phase 4: 双方向・接続パラメータ UI コンポーネントの構築
- **Target Files**:
  - `[ADD]` `src/features/sidebar/components/strategy-player-connection-param.tsx` (~140 lines)
  - `[ADD]` `src/features/sidebar/components/__tests__/strategy-player-connection-param.test.tsx` (~140 lines)
- **Reference Files (Read-Only)**:
  - `src/components/ui/segmented-control.tsx`
  - `src/features/sidebar/components/player-multi-select-popover.tsx`
- **Contract**:
  ```ts
  export function findPlayerTeamId(
    teams: Match['teams'],
    playerId: number,
  ): number | null;

  export function resolveConnectionTeams(
    teams: Match['teams'],
    selectedTeam: string,
    selectedPlayerIds: number[],
  ): StrategyTeamOption[];

  export interface StrategyPlayerConnectionParamProps {
    strategyId: string;
    paramId: string;
    value: unknown;
    teams: Match['teams'];
    selectedTeam: string;
    hasActivePlayerFilter?: boolean;
    onParamChange: (strategyId: string, paramId: string, value: unknown) => void;
  }

  export function StrategyPlayerConnectionParam(
    props: StrategyPlayerConnectionParamProps,
  ): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `resolveConnectionTeams`: `selectedTeam !== 'all'` なら該当チーム `[home]` / `[away]` のみ返す。`selectedTeam === 'all'` 時でも `selectedPlayerIds`（`[...from, ...to]`）内に所属チームが特定できる選手がいれば最初に一致した 1 チームのみ返し、いなければ `[teams.home, teams.away]` を返す。
    2. 入力 `value` は `@/registry/event-strategy` の `normalizePlayerConnectionParam` で正規化する。
    3. 最上段に `SegmentedControl`（`'one-way'` = `One-way`、`'both'` = `Both`）。切替時は `{ ...current, bidirectional: next === 'both' }` を 1 回の `onParamChange` で通知。
    4. `hasActivePlayerFilter === true && current.bidirectional === true` のときのみ、方向切替付近に注意アイコン（`data-testid="bidirectional-player-filter-warning"`, `title` / `aria-label` で上部 Player Filter との AND 結合により逆方向パスが除外される場合がある旨を明記）を表示。それ以外では非表示。
    5. ラベル: `One-way` 時は `From (Passer)` / `To (Receiver)`、`Both` 時は `Group A` / `Group B`。
    6. `Swap` ボタン: `One-way` 時のみ 2 欄の間に描画。`from.length === 0 && to.length === 0` 時は `disabled`。クリック時は `{ from: current.to, to: current.from, bidirectional: false }` を 1 回の `onParamChange` で通知。`Both` 時は非表示。
    7. デザイン規約: `slate-*` / `zinc-*` 禁止。
- **Concrete Test Cases**:
  - `src/features/sidebar/components/__tests__/strategy-player-connection-param.test.tsx`（内部 `vi.mock` 禁止）:
    - `resolveConnectionTeams`: `selectedTeam='all'` 未選択 ➔ `[home, away]`；`from` に home 選手 ➔ `[home]`；`selectedTeam=awayId` ➔ `[away]`
    - `One-way` 時: `From (Passer)` / `To (Receiver)` と `Swap` 表示（両方空で disabled、値ありでクリックすると 1 回の `onParamChange` で `from`/`to` 入替）
    - `Both` 切替: `onParamChange` が `bidirectional: true` で呼ばれ、`bidirectional: true` 描画時は `Group A` / `Group B` に変わり `Swap` 非表示
    - チーム自動絞り込み: `from: [homePlayer]` 時に `To (Receiver)` ポップオーバーに away 選手が出ないこと
    - 注意アイコン: `hasActivePlayerFilter={true}` かつ `bidirectional: true` のみ表示、片方でも `false` なら非表示
- **Verification**:
  - `bun run ai:check src/features/sidebar/components/strategy-player-connection-param.tsx src/features/sidebar/components/__tests__/strategy-player-connection-param.test.tsx`

### Phase 5: サイドバー配線・注意アイコン連携と旧単一 UI 削除
- **Target Files**:
  - `[MODIFY]` `src/features/sidebar/components/StrategyFilter.tsx` (L1-L127)
  - `[MODIFY]` `src/features/sidebar/components/MainSidebar.tsx` (StrategyFilter 呼び出し部, L215-L235)
  - `[MODIFY]` `src/features/sidebar/components/SidebarFilters.test.tsx` (L155-L189 付近 + 結合テスト追加)
  - `[DELETE]` `src/features/sidebar/components/strategy-player-params.tsx`
  - `[DELETE]` `src/features/sidebar/components/__tests__/strategy-player-params.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/sidebar/components/strategy-player-connection-param.tsx`
- **Contract**:
  ```ts
  interface StrategyFilterProps {
    activeStrategies: Set<string>;
    activeStrategyParams: Record<string, Record<string, unknown>>;
    teams: Match['teams'];
    selectedTeam: string;
    hasActivePlayerFilter?: boolean;
    onStrategyToggle: (strategyId: string) => void;
    onStrategyParamChange: (
      strategyId: string,
      paramId: string,
      value: unknown,
    ) => void;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `StrategyFilter.tsx`: 旧 `StrategyPlayerParams` の import・描画を完全削除し、`strategy.params.map` 内で `param.type === 'player-connection'` の場合に `<StrategyPlayerConnectionParam>` を描画する（`paramId={param.id}`, `value={strategyParams[param.id]}`, `hasActivePlayerFilter={hasActivePlayerFilter}`）。
    2. `MainSidebar.tsx`: `<StrategyFilter>` へ `hasActivePlayerFilter={selectedPlayers.size > 0}` を渡す。
    3. `SidebarFilters.test.tsx`:
       - レガシーパレット検査 `componentFiles` に `'player-multi-select-popover.tsx'` と `'strategy-player-connection-param.tsx'` を追加し、`slate-*` / `zinc-*` が 0 件であることを保証する。
       - 結合テスト: `Sidebar` で `activeStrategies: new Set(['pass-connection'])`・`selectedPlayers: new Set([10])`・`bidirectional: true` 時に注意アイコンが表示され、選手選択操作で `onStrategyParamChange('pass-connection', 'connection', ...)` が呼ばれることを検証する。
    4. 旧ファイル `strategy-player-params.tsx` および `strategy-player-params.test.tsx` を削除する。
- **Verification**:
  - `bun run ai:check src/features/sidebar/components/StrategyFilter.tsx src/features/sidebar/components/MainSidebar.tsx src/features/sidebar/components/SidebarFilters.test.tsx`
