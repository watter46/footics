# TASK-245: 参照ゼロ死蔵資産の削除・video-studio相対参照解消・完了済みタスクのアーカイブ整理

- **Status**: `DONE`
- **Commit**: `chore(cleanup): prune dead assets, resolve video-studio alias, and archive completed tasks`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4, Phase 5 (parallel after Wave 1)
- **Negative Contracts**:
  - `absent: data`
  - `absent: syntax/pipeline`
  - `absent: benchmarks`
  - `absent: src/app/demo/effect-studio`
  - `absent: src/features/effect-studio-demo`
  - `absent: src/app/api/syntax/save-tuning`
  - `absent: src/lib/types/syntax-integration.ts`
  - `absent: src/components/features/tactical-unified/canvas/PilotCanvas.tsx`
  - `absent: src/components/ui/PilotFeature.tsx`
  - `absent: src/stores/pilotStore.ts`
  - `absent: src/features/tactical-unified/panels/split-preview`
  - `absent: tasks/TASK-236a-prune-dead-assets-and-archive-tasks.md`
  - `rg: PilotCanvas`
  - `rg: PilotFeature`
  - `rg: pilotStore`
  - `rg: syntax-integration`
  - `rg(video-studio/src/tactical-25d/ai-director): \.\./\.\./tactical-video-adapter`
  - `rg(.agents/guardrails-baseline.json): PilotCanvas|PilotFeature|deterministic-layout\.ts`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **国際試合機能の完全維持**: `src/features/national-dashboard/`、`src/features/match/components/match-view-wrapper.tsx` の `matchType === 'national'` 分岐、`public/national_data/`、試合一覧の `National` フィルタ、`src/lib/data-loader.ts` の `processNationalMatch`、および `.agents/guardrails-baseline.json` の `NationalDashboard.tsx` エントリは一切削除・変更しない。
  2. 現行主要画面（`src/features/dashboard/`, `analysis/`, `match/`, `teams/`, `management/`, `sidebar/`, `tactical-unified/`, `extension/`）および `video-studio` 2.5D レンダリング・CLI の動作を一切壊さない。
  3. `tasks/archive/` 配下へ退避された過去タスクは、アクティブタスク検証（`listActiveTaskFiles`）および `ai:commit` の自動タスク検出対象から完全に除外されること。
  4. 未完了タスク（ステータスが `TODO` / `READY` / `IN_PROGRESS` のもの）および本タスクファイル自身（`tasks/TASK-245-prune-dead-assets-and-archive-tasks.md`）は `tasks/` 直下に残し、アーカイブしないこと。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. 削除対象 12 項目＋旧未コミット下書き（`tasks/TASK-236a-prune-dead-assets-and-archive-tasks.md`、`national-dashboard` 削除を含んでいた旧版）を物理削除し、空になった親ディレクトリ（`syntax`, `src/app/demo`, `src/app/api/syntax`, `src/components/features/tactical-unified` 等）も整理する。
  2. `video-studio` の深い相対参照（`../../tactical-video-adapter`）は専用エイリアス `@video/*`（`video-studio/src/*`）を `video-studio/tsconfig.json`・`video-studio/remotion.config.ts`・`vitest.config.ts` の 3 環境すべてに定義して統一解消する（フォールバックや再エクスポート用の中間ファイルは作らない）。
  3. Phase 5 のアーカイブ移動では、ファイルの先頭付近にあるステータス宣言行が `DONE` または `COMPLETED`（バッククォート有無問わず）に一致する過去タスクのみを `tasks/archive/` へ移動する（本文中の語句一致で本タスク `TASK-245` 自身を誤移動しないこと）。
  4. Planner の最終コミット時は `tasks/archive/` 移動差分を含めるため `bun run ai:commit --task tasks/TASK-245-prune-dead-assets-and-archive-tasks.md tasks/ tasks/archive/` を使用する。
- **Consumers (同期更新対象)**:
  - `video-studio/tsconfig.json`
  - `video-studio/remotion.config.ts`
  - `vitest.config.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
  - `.agents/scripts/validate-task.ts`
  - `.agents/scripts/__tests__/validate-task.test.ts`
  - `.agents/guardrails-baseline.json`

## 2. Implementation Phases

### Phase 1: 参照ゼロの死蔵ディレクトリ・ファイル一括削除
- **Target Files**:
  - `[DELETE]` `data`
  - `[DELETE]` `syntax/pipeline`
  - `[DELETE]` `benchmarks`
  - `[DELETE]` `src/app/demo/effect-studio`
  - `[DELETE]` `src/features/effect-studio-demo`
  - `[DELETE]` `src/app/api/syntax/save-tuning`
  - `[DELETE]` `src/lib/types/syntax-integration.ts`
  - `[DELETE]` `src/components/features/tactical-unified/canvas/PilotCanvas.tsx`
  - `[DELETE]` `src/components/features/tactical-unified/canvas/__tests__/PilotCanvas.test.tsx`
  - `[DELETE]` `src/components/ui/PilotFeature.tsx`
  - `[DELETE]` `src/stores/pilotStore.ts`
  - `[DELETE]` `src/features/tactical-unified/panels/split-preview`
  - `[DELETE]` `tasks/TASK-236a-prune-dead-assets-and-archive-tasks.md`
- **Reference Files (Read-Only)**:
  - `package.json`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. 上記 `[DELETE]` 対象 13 項目をすべてディスクから削除し、空になった親ディレクトリ（`syntax`, `src/app/demo`, `src/app/api/syntax`, `src/components/features/tactical-unified/canvas`, `src/components/features/tactical-unified` 等）も削除する。
    2. `src/features/national-dashboard/` および `public/national_data/` には一切触れない。
    3. `src/`・`extension/`・`tests/` に削除対象への残存参照が存在しないことを `rg` で確認する。
- **Concrete Test Cases**:
  - 削除対象のため新規テストなし。既存型チェック・ビルドに影響がないことを検証する。
- **Verification**:
  - `bun run ai:check`

### Phase 2: `video-studio` の `@video/*` パスエイリアス定義と深い相対参照の解消
- **Target Files**:
  - `[MODIFY]` `video-studio/tsconfig.json` (L14-L19)
  - `[MODIFY]` `video-studio/remotion.config.ts` (L8-L26)
  - `[MODIFY]` `vitest.config.ts` (L17-L33)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` (L1-L20)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-video-adapter.ts` (`resolveTacticalVideoMetadata`)
  - `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`
- **Contract**:
  ```ts
  // video-studio/tsconfig.json compilerOptions.paths に追加
  // "@video/*": ["./src/*"]
  // video-studio/remotion.config.ts resolve.alias に追加
  // '@video': path.resolve(process.cwd(), 'src')
  // vitest.config.ts test.alias に追加
  // '@video': path.resolve(__dirname, './video-studio/src')
  import { resolveTacticalVideoMetadata } from '@video/tactical-video-adapter';
  ```
  - 振る舞い仕様・境界条件:
    1. `video-studio/tsconfig.json` の `compilerOptions.paths` に `"@video/*": ["./src/*"]` を追加する（既存の `@/*`, `zod`, `gsap` は維持）。
    2. `video-studio/remotion.config.ts` の `resolve.alias` に `'@video': path.resolve(process.cwd(), 'src')` を追加する（既存の `'@': srcPath` は維持）。
    3. `vitest.config.ts` の `test.alias` に `'@video': path.resolve(__dirname, './video-studio/src')` を追加する（既存エイリアスは維持）。
    4. `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` の `../../tactical-video-adapter` import を `@video/tactical-video-adapter` へ変更する（ロジック本体・export シグネチャは一切変更しない）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`（既存純粋関数テスト群が `@video/tactical-video-adapter` 解決込みで全件 PASS すること）:
    - `case 1`: `computeBeatPreviewFrames` が `resolveTacticalVideoMetadata` 経由で `fps`・`durationInFrames`・`beats` を従来通り算出すること。
    - `case 2`: `npm --prefix video-studio run typecheck` がエラー 0 で通ること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/deterministic-layout.ts video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts vitest.config.ts video-studio/remotion.config.ts && npm --prefix video-studio run typecheck`

### Phase 3: `validate-task.ts` の `tasks/archive/` 除外対応
- **Target Files**:
  - `[MODIFY]` `.agents/scripts/validate-task.ts` (`listActiveTaskFiles`, L422-L441)
  - `[MODIFY]` `.agents/scripts/__tests__/validate-task.test.ts`
- **Reference Files (Read-Only)**:
  - `.agents/scripts/commit.ts` (`findTaskTitle`, L64-L89)
- **Contract**:
  ```ts
  export function isActiveTaskPath(filePath: string): boolean;
  export function listActiveTaskFiles(cwd?: string): string[];
  ```
  - 振る舞い仕様・境界条件:
    1. `isActiveTaskPath(filePath)` は `tasks/` 直下の `TASK-*.md`（例: `tasks/TASK-245-foo.md`）のみ `true` を返し、`tasks/archive/...` 配下および `tasks/` 直下以外のパスはすべて `false` を返す（Windows 区切り文字 `\` も `/` へ正規化して判定する）。
    2. `listActiveTaskFiles(cwd)` は `git status --porcelain -uall tasks/` の出力から `isActiveTaskPath(f)` を満たすパスのみを返す（`tasks/TASK-001.md -> tasks/archive/TASK-001.md` のようなリネーム行も移動先がアーカイブ配下のため除外される）。
- **Concrete Test Cases**:
  - `.agents/scripts/__tests__/validate-task.test.ts`（純粋関数 I/O テスト）:
    - `case 1`: `isActiveTaskPath('tasks/TASK-245-foo.md')` ➔ `true`
    - `case 2`: `isActiveTaskPath('tasks/archive/TASK-001-foo.md')` ➔ `false`
    - `case 3`: `isActiveTaskPath('tasks/archive/sub/TASK-002.md')` ➔ `false`
    - `case 4`: `isActiveTaskPath('tasks/README.md')` ➔ `false`
    - `case 5`: `isActiveTaskPath('tasks\\TASK-245-foo.md')` ➔ `true`、`isActiveTaskPath('tasks\\archive\\TASK-001.md')` ➔ `false`
- **Verification**:
  - `bun test ./.agents/scripts/__tests__/validate-task.test.ts && bun run ai:check .agents/scripts/validate-task.ts .agents/scripts/__tests__/validate-task.test.ts`

### Phase 4: `.agents/guardrails-baseline.json` の同期更新
- **Target Files**:
  - `[MODIFY]` `.agents/guardrails-baseline.json` (L71-L171)
- **Reference Files (Read-Only)**:
  - `.agents/scripts/lib/code-guardrails.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `pascalCaseComponents` 配列から削除済みの `"src/components/features/tactical-unified/canvas/PilotCanvas.tsx"` と `"src/components/ui/PilotFeature.tsx"` の 2 件を削除する。`"src/features/national-dashboard/components/NationalDashboard.tsx"` は削除せず維持する。
    2. `deepRelativeImport` オブジェクトから `"video-studio/src/tactical-25d/ai-director/deterministic-layout.ts": 1` を削除し、`video-studio` 配下の `deepRelativeImport` エントリを 0 件化する。
    3. 有効な JSON フォーマットを維持する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` に対する `ai:check`（Guardrails R9 検証）が baseline エントリなしで PASS すること。
  - `bun test ./.agents/scripts/__tests__/code-guardrails.test.ts` が PASS すること。
- **Verification**:
  - `bun test ./.agents/scripts/__tests__/code-guardrails.test.ts && bun run ai:check video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`

### Phase 5: 完了済みタスクの `tasks/archive/` 一括移動
- **Target Files**:
  - `[ADD]` `tasks/archive/.gitkeep`
- **Reference Files (Read-Only)**:
  - `.agents/scripts/validate-task.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `tasks/archive/` ディレクトリを作成し、`tasks/archive/.gitkeep`（空ファイル）を配置する。
    2. `tasks/` 直下の `TASK-*.md`（ただし実行中の本タスクファイル `tasks/TASK-245-prune-dead-assets-and-archive-tasks.md` は除外）のうち、行頭のステータス宣言（`/^[-*]?\s*\*\*Status\*\*:\s*`?(DONE|COMPLETED)`?\b/m`）が `DONE` または `COMPLETED` に一致する全件（`TASK-236b`〜`TASK-244` を含む完了済みタスク）を `tasks/archive/` へ移動する。
    3. ステータスが `TODO` / `READY` / `IN_PROGRESS` の未完了タスク（`TASK-064`, `TASK-066`, `TASK-067`, `TASK-068`, `TASK-070`, `TASK-074`, `TASK-075`, `TASK-076`, `TASK-096`, `TASK-130`, および `TASK-245`）は `tasks/` 直下に残す。
    4. 移動後に `bun run task:validate tasks/TASK-245-prune-dead-assets-and-archive-tasks.md` がエラー 0 で通ること、および `listActiveTaskFiles` が `tasks/archive/` 内のファイルを返さないことを確認する。
- **Concrete Test Cases**:
  - `bun test ./.agents/scripts/__tests__/validate-task.test.ts` および `bun test ./.agents/scripts/__tests__/commit.test.ts` が全件 PASS すること。
- **Verification**:
  - `bun run task:validate tasks/TASK-245-prune-dead-assets-and-archive-tasks.md && bun test ./.agents/scripts/__tests__/validate-task.test.ts ./.agents/scripts/__tests__/commit.test.ts`
