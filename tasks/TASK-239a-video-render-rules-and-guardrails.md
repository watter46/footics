# TASK-239a: 動画生成領域の設計ルール新設・既存ルール拡張・Guardrails 編入・深い相対パス統一

- **Status**: `DONE`
- **Commit**: `chore(video-studio): add video-render rules, expand guardrails, and unify share-payload aliases`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
  - Wave 3: Phase 4 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src): \.\./\.\./\.\./\.\./src/`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **`syntax` 外部契約パスの維持**: `video-studio/` ディレクトリ名、`video-studio/src/tactical-25d/projection.ts`（`pitchLocalToScreenNorm` export）、および `video-studio/src/tactical-25d/ai-director/{extract-motion,apply-patch,render-stills,push-share}-cli.ts` のパス・CLI 引数・出力スキーマを変更しない。
  2. **Colab 互換の維持**: `colab/render_video.ipynb` から呼ばれる `run_render.main(...)` の公開エントリと引数を変更しない。
  3. **一方向依存の維持**: `video-studio/src/** -> src/**` の一方向のみ許可し、`src/** -> video-studio/**` の逆方向依存（`.dependency-cruiser.cjs` 保護済み）を破らない。
  4. **既存テスト・検証の無破壊**: 既存の `src/**`, `extension/**`, `.agents/**` に対する `code-guardrails` / `biome` / `bun test ./.agents` の挙動を壊さない。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **本タスクと次タスク（`TASK-239b`）の責務境界**:
     - `TASK-239a`（本タスク）: glob Rule 新設・既存 Rule 拡張・`code-guardrails.ts` 編入・深い相対パス 2 本の `@/` 統一・既存違反のベースライン凍結までを完了する。
     - `TASK-239b`（次タスク）: 旧 2D 動画（`TacticalBoardComposition.tsx` + `sample-project.json`）削除、既存 TypeScript 型エラー 61 件・既存テスト失敗 28 件の全修復、および `vitest.config.ts` / `type-check-scoped.ts` / `check-worker.ts` / `preflight.ts` への検証ゲート全面開通を行う。
  2. **CLI エントリの `console.log` 免除**: `video-studio/src/**/*-cli.ts` は標準出力へ JSON / 処理結果を出力する CLI 契約のため、`code-guardrails.ts` の `consoleLog` 検査および `biome.json` の `noConsole` から明示的に免除する（通常の `.ts` / `.tsx` は従来どおり `console.log` 禁止）。
  3. **命名方針**: `video-studio/src/**` の新規作成・分割ファイルは Footics 本体と同じ `kebab-case` に統一する。既存の PascalCase コンポーネント 6 本は本タスクで `.agents/guardrails-baseline.json` に凍結し、後続の部品分割タスク（`TASK-242`）で解消する。
  4. **内部相対パス 1 件の扱い**: `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` の `../../tactical-video-adapter` は `TASK-243` の構造再編で解消するため、本タスクではベースライン凍結（カウント 1）とし、本体共有データ参照の `../../../../src/...` 2 本を `@/` へ完全置換する。

- **Consumers (同期更新対象)**:
  - `.agents/rules/video-render-architecture.md`
  - `.agents/rules/coding-standards.md`
  - `.agents/rules/testing-standards.md`
  - `.agents/scripts/lib/code-guardrails.ts`
  - `.agents/scripts/__tests__/code-guardrails.test.ts`
  - `video-studio/src/tactical-25d/ai-director/push-share-cli.ts`
  - `video-studio/src/tactical-25d/ai-director/share-client.ts`
  - `biome.json`
  - `.agents/guardrails-baseline.json`

## 2. Implementation Phases

### Phase 1: 動画生成領域専用 Rule の新設と既存 Rule の glob 拡張
- **Target Files**:
  - `[ADD]` `.agents/rules/video-render-architecture.md` (~110 lines)
  - `[MODIFY]` `.agents/rules/coding-standards.md` (frontmatter globs L1-L12)
  - `[MODIFY]` `.agents/rules/testing-standards.md` (frontmatter globs L1-L10)
- **Reference Files (Read-Only)**:
  - `.agents/rules/tactical-domain-architecture.md`
- **Contract**:
  ```yaml
  ---
  description: "Footics 動画生成（video-studio）および Colab レンダリング（colab）の設計規約（層分離・決定論的描画・一方向依存・サイズ上限・外部契約維持）"
  globs:
    - "video-studio/**"
    - "colab/**"
  ---
  ```
  - 新設ルール本文（6 原則を「禁止事項 ⇔ 推奨構成」で記述）:
    1. **層分離**: 純粋計算層（timeline / geometry / projection / layout / ai-director 純粋ロジック）から `remotion`・DOM・Node I/O を分離し、Remotion コンポーネント層は薄い描画シェル、CLI エントリ（`*-cli.ts`）は薄い引数解析・I/O シェルに徹する。
    2. **決定論的レンダリング**: `Math.random()`、`Date.now()`、非決定的な `useEffect`、CSS アニメーションを禁止し、フレーム番号と入力 props のみから決定論的に描画する。
    3. **一方向依存とエイリアス**: `video-studio/src/**` から `src/lib/tactical/**`・`src/lib/types/tactical/**` への一方向のみ許可。深い相対パスを禁止し `@/` エイリアスを使用する。
    4. **ファイルサイズ上限と命名**: 300 行上限（テストファイル除外）を遵守し、新規・分割ファイルは `kebab-case` に統一する（CLI エントリは `*-cli.ts` のみ `console.log` を許可）。
    5. **外部契約・Colab 互換**: `video-studio/` フォルダ名、projection エントリの `pitchLocalToScreenNorm` export、ai-director 配下の CLI 4 本、および Colab 実行スクリプトの `run_render.main(...)` 公開 IF を破壊しない。
    6. **ディレクトリ構造の指針**: `video-studio/src/tactical-25d/` 配下は `components/`, `timeline/`, `geometry/`, `layout/`, `theme/`, `ai-director/` へ責務分離する。
  - 既存ルール 2 本の更新:
    1. コーディング規約の frontmatter `globs` に `"video-studio/src/**"` を追加し、冒頭本文の適用対象にも追記する。
    2. テスト規約の frontmatter `globs` に `"video-studio/**/__tests__/**"` を追加する。
- **Concrete Test Cases**:
  - ドキュメント・ルール定義のみ（コード変更なし）。frontmatter YAML 構文と glob 記述を確認する。
- **Verification**:
  - `bun run ai:check .agents/rules/video-render-architecture.md .agents/rules/coding-standards.md .agents/rules/testing-standards.md`

### Phase 2: `code-guardrails.ts` への `video-studio/src/` 編入と単体テスト拡張
- **Target Files**:
  - `[MODIFY]` `.agents/scripts/lib/code-guardrails.ts` (isScopedSourceFile L52-L57, computeFileMetrics L71-L130)
  - `[MODIFY]` `.agents/scripts/__tests__/code-guardrails.test.ts` (L115-L177)
- **Reference Files (Read-Only)**:
  - `scripts/lint/check-file-size.ts`
- **Contract**:
  ```ts
  export function isScopedSourceFile(normFile: string): boolean;
  export function computeFileMetrics(normFile: string, content: string): FileMetrics;
  ```
  - 振る舞い仕様・境界条件:
    1. `isScopedSourceFile(normFile)`:
       - `video-studio/node_modules/` および `video-studio/out/` 配下は `false` を返す。
       - 拡張子フィルタ（`/\.[tj]sx?$/` かつ `!.d.ts`）を通過したうえで、`src/`、`extension/`、`video-studio/src/` のいずれかで始まるパスに `true` を返す（`video-studio/remotion.config.ts` 等 `video-studio/src/` 外は `false`）。
    2. `computeFileMetrics(normFile, content)`:
       - `isCliEntry = /^video-studio\/src\/.*-cli\.ts$/.test(normFile)` を追加し、`consoleLog` カウント条件を `nonTest && !isLogger && !isCliEntry` にする。
       - その他すべてのメトリクス（`lines`, `explicitAny`, `reactFc`, `customEvent`, `tacticalSingleton`, `deepRelativeImport`, `eslintDisable`, `useClientViolation`, `isPascalComponent`）は `video-studio/src/` にも既存と同一基準で適用する。
- **Concrete Test Cases**:
  - `.agents/scripts/__tests__/code-guardrails.test.ts`（純粋関数 I/O テスト、モック不使用）:
    - `video-studio/src/tactical-25d/new-helper.ts` の 301 行超過・`console.log`・深い相対インポートがエラーになること。
    - `video-studio/src/tactical-25d/NewPanel.tsx` の PascalCase が `[R8: Naming]` エラーになり、`new-panel.tsx` は通過すること。
    - `video-studio/src/tactical-25d/ai-director/sample-cli.ts` の `console.log` は許可されるが、深い相対インポートと 301 行超過はエラーになること。
    - `video-studio/node_modules/remotion/index.ts`、`video-studio/out/bundle.js`、`video-studio/remotion.config.ts` は `isScopedSourceFile` が `false` となり検査対象外であること。
- **Verification**:
  - `bun run ai:check .agents/scripts/lib/code-guardrails.ts .agents/scripts/__tests__/code-guardrails.test.ts`

### Phase 3: 深い相対パスの `@/` エイリアス統一と Biome CLI 例外設定
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/push-share-cli.ts` (L1-L5)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/share-client.ts` (L1-L6)
  - `[MODIFY]` `biome.json` (overrides L151-L161)
- **Reference Files (Read-Only)**:
  - `video-studio/tsconfig.json`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `push-share-cli.ts`: `../../../../src/lib/tactical/export/share-payload` を `@/lib/tactical/export/share-payload` に置換する。他のロジック・CLI 引数処理・標準出力形式は一切変更しない。
    2. `share-client.ts`: `../../../../src/lib/tactical/export/share-payload` を `@/lib/tactical/export/share-payload` に置換する。他のロジック・定数・型定義は一切変更しない。
    3. `biome.json`: `overrides` の `noConsole: "off"` 対象 `includes` へ `"video-studio/src/**/*-cli.ts"` を追加する（既存 `scripts/**`, `.agents/**`, `src/lib/agents/logger.ts` の設定を維持する）。
- **Concrete Test Cases**:
  - 既存テストで挙動不変を確認:
    - `bun test video-studio/src/tactical-25d/ai-director/__tests__/share-client.test.ts video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts` が全件 PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/push-share-cli.ts video-studio/src/tactical-25d/ai-director/share-client.ts biome.json`

### Phase 4: `guardrails-baseline.json` への既存 `video-studio/src/` 違反の最小凍結
- **Target Files**:
  - `[MODIFY]` `.agents/guardrails-baseline.json` (maxLinesOver300, explicitAny, deepRelativeImport, pascalCaseComponents)
- **Reference Files (Read-Only)**:
  - `.agents/scripts/lib/code-guardrails.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. 既存エントリを一切消さず、以下の `video-studio/src/` 既存違反のみを追加登録する（数値は必ず実ファイルの `content.split('\n').length` 実測値と一致させること）:
       - `maxLinesOver300`（10 ファイル）: `video-studio/src/tactical-video-adapter.ts`, `video-studio/src/tactical-25d/PitchSurface25D.tsx`, `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`, `video-studio/src/tactical-25d/focus-badge-layout.ts`, `video-studio/src/tactical-25d/geometry.ts`, `video-studio/src/tactical-25d/projection.ts`, `video-studio/src/tactical-25d/timeline-25d.ts`, `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`, `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`, `video-studio/src/tactical-25d/ai-director/extract-motion.ts`
       - `explicitAny`（1 ファイル）: `"video-studio/src/Root.tsx": 2`
       - `deepRelativeImport`（1 ファイル）: `"video-studio/src/tactical-25d/ai-director/deterministic-layout.ts": 1`（`push-share-cli.ts` と `share-client.ts` は登録禁止）
       - `pascalCaseComponents`（6 ファイル）: `video-studio/src/Root.tsx`, `video-studio/src/TacticalBoardComposition.tsx`, `video-studio/src/TacticalBoard25DComposition.tsx`, `video-studio/src/tactical-25d/CalloutCards25D.tsx`, `video-studio/src/tactical-25d/PitchSurface25D.tsx`, `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
    2. `consoleLog` に `video-studio/src/` ファイルを追加してはならない（Phase 2 の `*-cli.ts` 免除により不要）。
- **Concrete Test Cases**:
  - `video-studio/src/` 配下の既存全 `.ts` / `.tsx` ファイル（テスト除く）を `bun scripts/lint/check-file-size.ts` および `bun run ai:check` へ渡した際に、ベースライン超過・規約違反エラーが 0 件であること。
- **Verification**:
  - `bun run ai:check .agents/guardrails-baseline.json`
  - `bun test ./.agents/scripts/__tests__/code-guardrails.test.ts`
