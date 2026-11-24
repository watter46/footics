# TASK-218: WhoScored パス相手絞り込み（Pass Connection）フィルタ追加

- **Status**: `DONE`
- **Commit**: `feat(sidebar): add pass connection event scope filter`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2, Phase 3 (parallel)
  - Wave 3: Phase 4 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(src/features/sidebar/components/StrategyFilter.tsx,src/features/sidebar/components/strategy-player-params.tsx,src/features/dashboard/hooks/use-dashboard-filters.ts): pass-connection`
  - `rg(src/features/sidebar/components/StrategyFilter.tsx,src/features/sidebar/components/strategy-player-params.tsx): (slate|zinc)-`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `EventRow.receiver_player_id` は `enrichPassReceivers` が WhoScored の成功パス（`type_value === 1 && outcome === true`）にのみ付与する。DB スキーマ・型定義・`enrichPassReceivers` のロジックは変更しない。
  2. `SidebarProps`（`src/features/sidebar/components/MainSidebar.tsx`）のシグネチャは変更せず、`Dashboard`・`NationalDashboard` 両画面の既存動作と互換性を維持する。
  3. サイドバー上部の選手フィルタ（`selectedPlayers`）と Event Scopes（`activeStrategies`）の AND 結合、および `timelineSource === 'custom'` 時の WhoScored フィルタ非表示・無視挙動は変更しない。
  4. サイドバー配下コンポーネントにレガシーパレットクラス（`slate-*` / `zinc-*`）を使用しない（`SidebarFilters.test.tsx` のチェックに適合させる）。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **OCP 準拠（戦略IDハードコード禁止）**: 新規スコープ `PassConnectionStrategy` は `src/registry/events/pass-connection.ts` に独立定義し `src/registry/index.ts` へ登録する。UI 描画とチーム切替クリアはいずれも `StrategyParameter.type === 'player'` を参照して汎用処理する。
  2. **対象イベントと未指定時挙動**: `PassConnectionStrategy` は成功パス（`event.type_value === 1 && event.outcome === true`）のみを対象とする。`passer` / `receiver` はいずれも任意（`number | null | undefined`）とし、片方のみ指定・両方指定・両方未指定（全成功パス一致）のすべてを許容する。
  3. **Swap 操作と既存ハンドラ活用**: 同一戦略に `type === 'player'` のパラメータがちょうど 2 つある場合、間に Swap ボタンを表示する。クリック時は既存の `onStrategyParamChange` を 2 回呼び出して値を入れ替える（`handleStrategyParamChange` は関数型アップデータのため状態競合しない）。コールバック Props は増設しない。
  4. **同チーム候補制約**: チームフィルタが `'all'` でも、他方の `'player'` パラメータで選択中の選手 ID が存在する場合は、その選手の所属チームのみを選択肢として表示する。他方未選択かつ `'all'` の場合はホーム／アウェイ別の `<optgroup>` グループ表示とする。
  5. **フォールバック禁止**: `StrategyFilterProps` に追加する `teams`・`selectedTeam` は必須 Props とし、optional フォールバックは設けない。
- **Consumers (同期更新対象)**:
  - `src/registry/index.ts`
  - `src/features/dashboard/hooks/use-dashboard-filters.ts`
  - `src/features/sidebar/components/StrategyFilter.tsx`
  - `src/features/sidebar/components/MainSidebar.tsx`

## 2. Implementation Phases

### Phase 1: PassConnectionStrategy 定義とレジストリ登録
- **Target Files**:
  - `[ADD]` `src/registry/events/pass-connection.ts` (~40 lines)
  - `[MODIFY]` `src/registry/index.ts` (eventStrategies, L1-L13)
  - `[ADD]` `src/registry/events/__tests__/pass-connection.test.ts` (~95 lines)
- **Reference Files (Read-Only)**:
  - `src/registry/event-strategy.ts`
  - `src/services/event-filter.ts`
- **Contract**:
  ```ts
  // src/registry/events/pass-connection.ts
  export const PassConnectionStrategy: EventStrategy;
  ```
  - `PassConnectionStrategy` 仕様:
    1. `id: 'pass-connection'`, `label: 'Pass Connection'`, `description: 'Filter completed passes by passer and/or receiver player'`, `color: 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(8,145,178,0.5)]'`。
    2. `params`: `[{ id: 'passer', type: 'player', label: 'From (Passer)' }, { id: 'receiver', type: 'player', label: 'To (Receiver)' }]`。
    3. `predicate(event, params)`:
       - `event.type_value !== 1 || event.outcome !== true` なら `false`。
       - `params.passer` が有限数値（`typeof params.passer === 'number' && Number.isFinite(params.passer)`）なら `event.player_id === params.passer` を要求。
       - `params.receiver` が有限数値（`typeof params.receiver === 'number' && Number.isFinite(params.receiver)`）なら `event.receiver_player_id === params.receiver` を要求。
       - 上記すべて通過したら `true`。
  - `src/registry/index.ts` 仕様:
    1. `PassConnectionStrategy` を `eventStrategies` の末尾に追加する。
- **Concrete Test Cases**:
  - `src/registry/events/__tests__/pass-connection.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O + 実 `filterEvents` / `eventStrategies` 検証）:
    - `predicate`: 非パス（`type_value: 16`）および失敗パス（`type_value: 1, outcome: false`）は常に `false`。
    - `predicate`: パラメータ空 `{}` または `{ passer: null, receiver: null }` ➔ 成功パス（`receiver_player_id: null` 含む）で `true`。
    - `predicate`: `{ passer: 10 }` のみ指定 ➔ `player_id: 10` の成功パスのみ `true`、`player_id: 20` は `false`。
    - `predicate`: `{ receiver: 20 }` のみ指定 ➔ `receiver_player_id: 20` の成功パスのみ `true`、`receiver_player_id: null` や `30` は `false`。
    - `predicate`: `{ passer: 10, receiver: 20 }` 指定 ➔ `10 -> 20` のみ `true`、逆方向 `20 -> 10` は `false`。
    - `filterEvents` 結合: `activeStrategies: new Set(['pass-connection'])` + `activeStrategyParams` で期待イベントのみ返り、上部 `selectedPlayers` と AND 結合される。
- **Verification**:
  - `bun run ai:check src/registry/events/pass-connection.ts src/registry/index.ts src/registry/events/__tests__/pass-connection.test.ts`

### Phase 2: チーム切替時の選手系戦略パラメータ汎用クリア
- **Target Files**:
  - `[MODIFY]` `src/features/dashboard/hooks/use-dashboard-filters.ts` (handleTeamChange, L36-L42 + clearPlayerStrategyParams 追加)
  - `[ADD]` `src/features/dashboard/hooks/__tests__/use-dashboard-filters.test.ts` (~75 lines)
- **Reference Files (Read-Only)**:
  - `src/registry/index.ts`
- **Contract**:
  ```ts
  // src/features/dashboard/hooks/use-dashboard-filters.ts
  export function clearPlayerStrategyParams(
    activeStrategyParams: Record<string, Record<string, unknown>>,
  ): Record<string, Record<string, unknown>>;
  ```
  - 振る舞い仕様:
    1. `eventStrategies`（`@/registry`）を走査し、`type === 'player'` を持つパラメータの ID 集合を戦略 ID ごとに導出する（戦略 ID ハードコード禁止）。
    2. `activeStrategyParams` の各エントリから該当パラメータキーのみを除去した新しいオブジェクトを返す（`length` / `zone` 等の非 player パラメータは保持し、入力オブジェクトをミューテートしない）。
    3. `handleTeamChange` は `selectedTeam: teamId`, `selectedPlayers: new Set()`, `activeStrategyParams: clearPlayerStrategyParams(prev.activeStrategyParams)` を設定する。
- **Concrete Test Cases**:
  - `src/features/dashboard/hooks/__tests__/use-dashboard-filters.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O + `renderHook` 検証）:
    - `clearPlayerStrategyParams`: `pass-connection` の `passer` / `receiver` は除去され、`targeted-pass` の `length` / `zone` は維持される。入力オブジェクトは変更されない。
    - `useDashboardFilters`: `handleStrategyParamChange` で選手パラメータと `length` パラメータを設定後に `handleTeamChange('1')` を呼ぶと、選手パラメータのみクリアされ `length` は維持される。
- **Verification**:
  - `bun run ai:check src/features/dashboard/hooks/use-dashboard-filters.ts src/features/dashboard/hooks/__tests__/use-dashboard-filters.test.ts`

### Phase 3: StrategyPlayerParams コンポーネント作成と単体テスト
- **Target Files**:
  - `[ADD]` `src/features/sidebar/components/strategy-player-params.tsx` (~110 lines)
  - `[ADD]` `src/features/sidebar/components/__tests__/strategy-player-params.test.tsx` (~100 lines)
- **Reference Files (Read-Only)**:
  - `src/components/ui/select.tsx`
  - `src/registry/event-strategy.ts`
- **Contract**:
  ```ts
  // src/features/sidebar/components/strategy-player-params.tsx
  export type StrategyTeamOption = Match['teams']['home'];
  export function findPlayerTeamId(teams: Match['teams'], playerId: number): number | null;
  export function resolvePlayerParamTeams(
    teams: Match['teams'],
    selectedTeam: string,
    otherSelectedPlayerIds: number[],
  ): StrategyTeamOption[];
  export interface StrategyPlayerParamsProps {
    strategyId: string;
    params: StrategyParameter[];
    strategyParams: Record<string, unknown>;
    teams: Match['teams'];
    selectedTeam: string;
    onParamChange: (strategyId: string, paramId: string, value: unknown) => void;
  }
  export function StrategyPlayerParams(props: StrategyPlayerParamsProps): React.JSX.Element;
  ```
  - 振る舞い仕様:
    1. `findPlayerTeamId`: `teams.home.players` に一致すれば `teams.home.teamId`、`teams.away.players` なら `teams.away.teamId`、不一致なら `null`。
    2. `resolvePlayerParamTeams`: `selectedTeam !== 'all'` なら該当チームのみ 1 要素配列。`selectedTeam === 'all'` かつ `otherSelectedPlayerIds` のいずれかが `findPlayerTeamId` でヒットすれば該当チームのみ 1 要素配列。それ以外は `[teams.home, teams.away]`。
    3. 各 `param` に対しラベル（`text-xs text-[#71717A] mb-1 block`）と `NativeSelect`（`aria-label={param.label}`）を描画。先頭 `<option value="" className="bg-[#18181B] text-[#F4F4F5]">All Players</option>`。
    4. 2 チーム返却時は `<optgroup label={team.name}>` でグループ化、1 チーム返却時はフラットに `<option value={String(p.playerId)} className="bg-[#18181B] text-[#F4F4F5]">{p.name}</option>` を並べる。選択変更時は `e.target.value === '' ? null : Number(e.target.value)` を `onParamChange` に渡す。
    5. `params.length === 2` のとき、1 つ目と 2 つ目の間に Swap ボタン（`type="button"`, `aria-label="Swap passer and receiver"`, `ArrowUpDown` + `Swap`）を描画。両方未選択（`null` / `undefined`）のときは `disabled`。クリック時は `onParamChange(strategyId, first.id, secondVal ?? null)` と `onParamChange(strategyId, second.id, firstVal ?? null)` を順に呼ぶ。
    6. `slate-*` / `zinc-*` クラス禁止。既存ダークトークンのみ使用する。
- **Concrete Test Cases**:
  - `src/features/sidebar/components/__tests__/strategy-player-params.test.tsx`（内部 `vi.mock` 禁止）:
    - `resolvePlayerParamTeams`: `selectedTeam: 'all'` & 他方未選択 ➔ `[home, away]`。
    - `resolvePlayerParamTeams`: `selectedTeam: 'all'` & 他方に Home 選手選択済み ➔ `[home]` のみ。
    - `resolvePlayerParamTeams`: `selectedTeam: '2'`（Away）➔ `[away]` のみ。
    - `StrategyPlayerParams`: 両方未選択時は Swap が `disabled`。選択で数値 ID、空選択で `null` が `onParamChange` に渡る。
    - `StrategyPlayerParams`: Home 選手選択時、他方セレクトの `<option>` に Home 選手のみ存在し Away 選手が含まれない。
    - `StrategyPlayerParams`: Swap クリックで `(first.id, secondVal)` と `(second.id, firstVal)` が呼ばれる（片方のみ選択時も `null` と入れ替わる）。
- **Verification**:
  - `bun run ai:check src/features/sidebar/components/strategy-player-params.tsx src/features/sidebar/components/__tests__/strategy-player-params.test.tsx`

### Phase 4: StrategyFilter と MainSidebar への配線・結合テスト
- **Target Files**:
  - `[MODIFY]` `src/features/sidebar/components/StrategyFilter.tsx` (StrategyFilterProps, StrategyFilter, L9-L105)
  - `[MODIFY]` `src/features/sidebar/components/MainSidebar.tsx` (StrategyFilter 呼び出し箇所, L220-L230)
  - `[MODIFY]` `src/features/sidebar/components/__tests__/strategy-player-params.test.tsx` (StrategyFilter 経由の結合テスト追加)
- **Reference Files (Read-Only)**:
  - `src/features/sidebar/components/strategy-player-params.tsx`
- **Contract**:
  ```ts
  // src/features/sidebar/components/StrategyFilter.tsx
  interface StrategyFilterProps {
    activeStrategies: Set<string>;
    activeStrategyParams: Record<string, Record<string, unknown>>;
    teams: Match['teams'];
    selectedTeam: string;
    onStrategyToggle: (strategyId: string) => void;
    onStrategyParamChange: (strategyId: string, paramId: string, value: unknown) => void;
  }
  ```
  - 振る舞い仕様:
    1. `StrategyFilter.tsx` は `strategy.params` から `type === 'player'` パラメータ群を抽出し、1 件以上ある場合に `<StrategyPlayerParams ... />` を描画する（`length` / `zone` パラメータの既存描画は維持する。`slate-*` / `zinc-*` 禁止）。
    2. `MainSidebar.tsx` は `<StrategyFilter ... teams={teams} selectedTeam={selectedTeam} />` を渡す。
- **Concrete Test Cases**:
  - `src/features/sidebar/components/__tests__/strategy-player-params.test.tsx` に追記（内部 `vi.mock` 禁止・実 `eventStrategies` 使用）:
    - `StrategyFilter` で `activeStrategies: new Set(['pass-connection'])` を渡すと、`Pass Connection` ボタンおよび `From (Passer)` / `To (Receiver)` セレクトと `Swap` ボタンが描画され、操作で `onStrategyParamChange('pass-connection', ...)` が呼ばれる。
- **Verification**:
  - `bun run ai:check src/features/sidebar/components/StrategyFilter.tsx src/features/sidebar/components/MainSidebar.tsx src/features/sidebar/components/__tests__/strategy-player-params.test.tsx`
