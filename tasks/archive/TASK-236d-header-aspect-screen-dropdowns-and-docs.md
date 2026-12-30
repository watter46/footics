# TASK-236d: ヘッダー 2 ドロップダウン刷新・デフォルト `4:5` 境界線統一・ドキュメント同期

- **Status**: `DONE`
- **Commit**: `feat(tactical-board): unify 4:5 default boundary box, add aspect/screen header menus, and sync docs`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 3, Phase 5 (parallel)
  - Wave 2: Phase 2, Phase 4 (parallel after Wave 1)
- **Negative Contracts**:
  - `absent: src/features/tactical-unified/panels/toolbar/boundary-preset-menu.tsx`
  - `absent: src/features/tactical-unified/panels/toolbar/__tests__/boundary-preset-menu.test.tsx`
  - `rg(src,extension): BoundaryPresetMenu`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **既存保存プロジェクトの非破壊互換**: 既存プロジェクト読み込み時（`normalizeTacticalProject` / `resolveBoundaryBox`）に既に `boundaryBox` が存在するフェーズはそのまま維持し、上書きしない。
  2. **静止画出力・コピー・サムネイルの正常動作**: `boundaryBox`（`enabled` / `visible` / 座標）と `project.screenBackground`（`cinematic` / `dark`）の変更が `BoundaryBoxOverlay`・`konva-slide-export.ts`・`tactical-phase-frame-renderer.ts` へ即座に反映され、Undo/Redo で復元可能であること。
  3. **コンポーネント責務・ホスト境界の厳守**: 新設ドロップダウンは `src/components/ui/menu`（`DropdownMenu` / `DropdownMenuTrigger` / `DropdownMenuContent`）を利用し、ホスト固有 API（`chrome.*` 等）に依存しない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **デフォルト `4:5` 境界線の統一**:
     - `DEFAULT_BOUNDARY_BOX_4_5` は `{ ...createXBoundaryBox('4:5'), enabled: true, visible: true }`（16:9 ステージ上で `x: 27.5, y: 0, width: 45, height: 100, enabled: true, visible: true, fitTarget: 'canvas'`）へ統一する。
     - `DEFAULT_INITIAL_BOUNDARY_BOX`（`factory.ts`）および `createDefaultTacticalProject()`（`tactical-store-provider.tsx`）は `{ ...DEFAULT_BOUNDARY_BOX_4_5 }` を使用する。
     - `DEFAULT_BOUNDARY_BOX_16_9` / `DEFAULT_BOUNDARY_BOX_9_16` / `DEFAULT_BOUNDARY_BOX_1_1` / `DEFAULT_BOUNDARY_BOX_FULL` は既存レガシー互換のため `{ ...BASE_BOX }` を維持する。
     - `ProjectCreateForm` の新規作成時は選択された `aspectRatio` に対して `{ ...createXBoundaryBox(aspectRatio), enabled: true, visible: true }` を初期 `boundaryBox` として設定する（デフォルト選択は `'4:5'`）。
  2. **ヘッダー中央の 2 つの同形式ドロップダウン**:
     - **ピッチ比率ドロップダウン（`AspectRatioMenu`）**: トリガーはピッチ向きアイコン（縦比率は `RectangleVertical`、横比率は `RectangleHorizontal`、正方は `Square`）＋現在比率（`4:5` 等）＋ `ChevronDown`。ポップオーバーで `4:5` / `16:9` / `9:16` / `1:1` を選択し `CHANGE_PHASE_ASPECT_RATIO` をディスパッチ。
     - **Screen（境界線＆背景）ドロップダウン（`ScreenSettingsMenu`）**: トリガーは `Crop` アイコン＋現在の境界線ラベル（`enabled && visible !== false` なら判定比率 `4:5`/`16:9`/`9:16`/`1:1` または `Custom`、OFF/非表示時は `OFF`）＋ `ChevronDown`。ポップオーバー内に ① 境界線表示 ON/OFF スイッチ、② 境界線比率プリセット 4 択（`4:5` / `16:9` / `9:16` / `1:1`、`UPDATE_PHASE` で `{ ...createXBoundaryBox(ratio), enabled: true, visible: true }` 適用）、③ ピッチ外周背景 2 択（`ダークシネマティック` `cinematic` / `単色ダーク` `dark`、`UPDATE_PROJECT_META` で適用）を配置する。
     - 死蔵していた `boundary-preset-menu.tsx` とそのテストは完全削除し、`panels/toolbar/index.ts` のエクスポートも差し替える（二重持ち禁止）。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/pitch-config.ts`
  - `src/lib/types/tactical/factory.ts`
  - `src/features/tactical-unified/stores/tactical-store-provider.tsx`
  - `src/features/tactical-unified/panels/dialogs/project-create-form.tsx`
  - `src/features/tactical-unified/panels/toolbar/top-bar-center.tsx`
  - `src/features/tactical-unified/panels/toolbar/index.ts`
  - `AGENTS.md`, `docs/app-overview.md`, `docs/spec/overview.md`, `docs/spec/export.md`

## 2. Implementation Phases

### Phase 1: デフォルト `4:5` 境界線の定数・ファクトリ・ストア統一
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/pitch-config.ts` (DEFAULT_BOUNDARY_BOX_4_5, createXBoundaryBox, L24-L68)
  - `[MODIFY]` `src/lib/types/tactical/factory.ts` (DEFAULT_INITIAL_BOUNDARY_BOX, L81-L84)
  - `[MODIFY]` `src/features/tactical-unified/stores/tactical-store-provider.tsx` (createDefaultTacticalProject, L55-L70)
  - `[MODIFY]` `src/features/tactical-unified/panels/dialogs/project-create-form.tsx` (handleSubmit, L64-L102)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/acl/slide-normalizer.ts` (`resolveBoundaryBox`, L180-L210)
- **Contract**:
  ```ts
  // createXBoundaryBox('4:5') -> { x: 27.5, y: 0, width: 45, height: 100, enabled: true, visible: false, fitTarget: 'canvas' }
  export const DEFAULT_BOUNDARY_BOX_4_5: BoundaryBox; // x: 27.5, y: 0, width: 45, height: 100, enabled: true, visible: true, fitTarget: 'canvas'
  export const DEFAULT_INITIAL_BOUNDARY_BOX: BoundaryBox; // { ...DEFAULT_BOUNDARY_BOX_4_5 }
  ```
  - 振る舞い仕様・境界条件:
    1. `pitch-config.ts` で `DEFAULT_BOUNDARY_BOX_4_5` を `{ x: 27.5, y: 0, width: 45, height: 100, enabled: true, visible: true, fitTarget: 'canvas' }`（`createXBoundaryBox('4:5')` と同一座標＋`visible: true`）に設定する（ホイスティング依存に注意し値オブジェクトまたは `createXBoundaryBox` 定義順を整合させる）。
    2. `factory.ts` の `DEFAULT_INITIAL_BOUNDARY_BOX` を `{ ...DEFAULT_BOUNDARY_BOX_4_5 }` とする。
    3. `tactical-store-provider.tsx` の `createDefaultTacticalProject()` は `boundaryBox: { ...DEFAULT_INITIAL_BOUNDARY_BOX }` を使用する。
    4. `project-create-form.tsx` の `handleSubmit` は選択された `aspectRatio` に応じて `{ ...createXBoundaryBox(aspectRatio), enabled: true, visible: true }` を初期 `boundaryBox` に設定する。
- **Concrete Test Cases**:
  - Phase 1 は型・実装を確定し、テスト同期は Phase 2 で確認する。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/pitch-config.ts src/lib/types/tactical/factory.ts src/features/tactical-unified/stores/tactical-store-provider.tsx src/features/tactical-unified/panels/dialogs/project-create-form.tsx`

### Phase 2: デフォルト `4:5` 境界線関連テストの同期更新
- **Target Files**:
  - `[MODIFY]` `src/lib/types/__tests__/tactical-factory.test.ts` (L10-L35)
  - `[MODIFY]` `src/lib/types/__tests__/tactical-phase-and-coords.test.ts` (L25-L85)
  - `[MODIFY]` `src/lib/tactical/__tests__/slide-modes-and-reset.test.ts` (L115-L150)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/pitch-config.ts`
  - `src/lib/types/tactical/factory.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `tactical-factory.test.ts`: `createDefaultProject` / `createDefaultPhase` の初期 `boundaryBox` が `DEFAULT_BOUNDARY_BOX_4_5`（`x: 27.5, y: 0, width: 45, height: 100, enabled: true, visible: true, fitTarget: 'canvas'`）であることを検証する。
    2. `tactical-phase-and-coords.test.ts`: 新規作成テストは `DEFAULT_BOUNDARY_BOX_4_5`（`visible: true`）を検証し、`normalizeTacticalProject` でレガシー `boundaryBox` 欠損（デフォルト `4:5` 正規化）時に `DEFAULT_BOUNDARY_BOX_4_5` が返ること、かつ既存 `boundaryBox` を持つデータはそのまま保持されることを検証する。
    3. `slide-modes-and-reset.test.ts`: `RESET_SLIDE_KEEP_SQUAD` 時の `getDefaultBoundaryBoxForAspect(p.aspectRatio)` の期待値が `4:5` / `16:9` で正しく一致することを確認・同期する。
- **Concrete Test Cases**:
  - 上記 3 テストファイル（純粋関数 I/O テスト、内部 `vi.mock` 禁止）が全件 PASS すること。
- **Verification**:
  - `bun run ai:check src/lib/types/__tests__/tactical-factory.test.ts src/lib/types/__tests__/tactical-phase-and-coords.test.ts src/lib/tactical/__tests__/slide-modes-and-reset.test.ts`

### Phase 3: ヘッダー 2 ドロップダウン実装と `TopBarCenter` 置換・旧 `BoundaryPresetMenu` 削除
- **Target Files**:
  - `[ADD]` `src/features/tactical-unified/panels/toolbar/aspect-ratio-menu.tsx` (~95 lines)
  - `[ADD]` `src/features/tactical-unified/panels/toolbar/screen-settings-menu.tsx` (~180 lines)
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/top-bar-center.tsx` (TopBarCenter, L1-L150)
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/index.ts` (L1-L11)
  - `[DELETE]` `src/features/tactical-unified/panels/toolbar/boundary-preset-menu.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/toolbar/__tests__/boundary-preset-menu.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/components/ui/menu.tsx`
  - `src/features/tactical-unified/panels/toolbar/top-bar-more-menu.tsx`
- **Contract**:
  ```ts
  export function AspectRatioMenu(): React.ReactElement;
  export function ScreenSettingsMenu(): React.ReactElement;
  export function detectBoundaryPresetRatio(
    boundaryBox: BoundaryBox | undefined,
  ): AspectRatio | 'custom' | null;
  ```
  - 振る舞い仕様・境界条件:
    1. `AspectRatioMenu` と `ScreenSettingsMenu` はヘッダー上で同一高さ・同一ボーダースタイル・アイコン＋現在値ラベル＋`ChevronDown` の統一トリガーデザインとする。
    2. `AspectRatioMenu` は `4:5` / `16:9` / `9:16` / `1:1` の 4 選択肢を持ち、クリックで `CHANGE_PHASE_ASPECT_RATIO` をディスパッチしてメニューを閉じる。トリガーの `aria-label` は `"ピッチ比率"`（現在比率 `4:5` 等を表示）。
    3. `ScreenSettingsMenu` は `detectBoundaryPresetRatio(boundaryBox)` で 16:9 ステージ基準の現在比率（`4:5`/`16:9`/`9:16`/`1:1`、`enabled && visible !== false` でなければ `null` → トリガーに `OFF` 表示）を判定し、ポップオーバー内で以下 3 機能を提供する：
       - 境界線表示 ON/OFF スイッチ（`UPDATE_PHASE` で `enabled: next, visible: next` を切替）
       - 境界線アスペクトプリセット 4 択（`4:5` / `16:9` / `9:16` / `1:1`、`UPDATE_PHASE` で `{ ...createXBoundaryBox(ratio), enabled: true, visible: true }` を適用）
       - ピッチ外周背景 2 択（`cinematic`「ダークシネマティック」/ `dark`「単色ダーク」、`UPDATE_PROJECT_META` で `{ screenBackground: { type } }` を適用）
    4. `TopBarCenter` は従来の `aspectRatio` 用 `SegmentedControl` を `<AspectRatioMenu />` と `<ScreenSettingsMenu />` の 2 ボタンへ置換する。
    5. `panels/toolbar/index.ts` から `BoundaryPresetMenu` を削除し、`AspectRatioMenu` / `ScreenSettingsMenu` をエクスポートする。
- **Concrete Test Cases**:
  - Phase 3 では型・Lint を検証し、UI 結合テストは Phase 4 で実施する。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/toolbar/aspect-ratio-menu.tsx src/features/tactical-unified/panels/toolbar/screen-settings-menu.tsx src/features/tactical-unified/panels/toolbar/top-bar-center.tsx src/features/tactical-unified/panels/toolbar/index.ts`

### Phase 4: ヘッダー 2 ドロップダウンの結合テスト整備
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/__tests__/top-bar-center.test.tsx`
  - `[ADD]` `src/features/tactical-unified/panels/toolbar/__tests__/screen-settings-menu.test.tsx` (~120 lines)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/toolbar/aspect-ratio-menu.tsx`
  - `src/features/tactical-unified/panels/toolbar/screen-settings-menu.tsx`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `top-bar-center.test.tsx` は実 `TacticalStoreProvider` に接続し、ピッチ比率ドロップダウン経由で `4:5` / `16:9` / `9:16` / `1:1` へ切り替えられること、および Screen ドロップダウントリガーが表示されることを検証する。
    2. `screen-settings-menu.test.tsx` は実 `TacticalStoreProvider` に接続し、初期 `4:5` 表示・境界線 ON/OFF 切替（`OFF` 表示遷移含む）・4 比率プリセット適用（`createXBoundaryBox` 座標＋`enabled: true, visible: true`）・外周背景切替（`cinematic` ↔ `dark`）を検証する。
- **Concrete Test Cases**:
  - `top-bar-center.test.tsx`（実 `TacticalStoreProvider` 接続、内部 `vi.mock` 禁止）:
    - `case 1`: デフォルト `4:5` がピッチ比率トリガーに表示され、メニューから `16:9` / `9:16` / `1:1` へ切替できること。
    - `case 2`: 攻守反転・リセット・Both/Home/Away の既存機能が維持されること。
  - `screen-settings-menu.test.tsx`（実 `TacticalStoreProvider` 接続、内部 `vi.mock` 禁止）:
    - `case 1`: 初期状態で `4:5` が表示され、ON/OFF トグルで `enabled: false, visible: false`（トリガー `OFF` 表示）へ切り替わること。
    - `case 2`: `16:9` / `9:16` / `1:1` / `4:5` 各プリセット選択で対応する `boundaryBox`（`enabled: true, visible: true`）がフェーズへ反映されること。
    - `case 3`: 外周背景を `単色ダーク`（`dark`）↔ `ダークシネマティック`（`cinematic`）へ切り替え、`project.screenBackground.type` が更新されること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/toolbar/__tests__/top-bar-center.test.tsx src/features/tactical-unified/panels/toolbar/__tests__/screen-settings-menu.test.tsx`

### Phase 5: `AGENTS.md` および `docs/` の現行制作フローへの同期
- **Target Files**:
  - `[MODIFY]` `AGENTS.md` (L1-L15)
  - `[MODIFY]` `docs/app-overview.md`
  - `[MODIFY]` `docs/spec/overview.md`
  - `[MODIFY]` `docs/spec/export.md`
- **Reference Files (Read-Only)**:
  - `docs/spec/tactical-board.md`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `AGENTS.md` 冒頭に `syntax` × `footics` の役割境界（`footics` は戦術ボード最小入力・PNG 書き出し・Share API 送信・2.5D Remotion/Colab パイプライン・暫定拡張に特化し、ブラウザ手動 3D レイアウト/カメラ編集は廃止）を 1〜2 行で簡潔に追記する。
    2. `docs/app-overview.md`・`docs/spec/overview.md`・`docs/spec/export.md` から、廃止済みの「ブラウザ手動 3D レイアウト/カメラ編集」「ブラウザ内 MP4/WebM (`mediabunny`) 書き出し」「iPhone `/export` PWA エンコード」の古い記述を現行フロー（戦術ボード単一モード＋PNG/ZIP/Copy＋Share API → Antigravity CLI 演出生成 → Colab Remotion 60fps 本焼き）へ更新する。
- **Concrete Test Cases**:
  - ドキュメント変更のためテストなし。`bun run ai:check` に影響がないこと、およびマークダウンリンク切れがないこと。
- **Verification**:
  - `bun run ai:check`
