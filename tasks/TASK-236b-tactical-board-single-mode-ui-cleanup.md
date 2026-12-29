# TASK-236b: 戦術ボード単一モード化 Part 1 — UI レイヤーからレイアウト画面・カメラ・エフェクト・旧トグルを一掃

- **Status**: `DONE`
- **Commit**: `refactor(tactical-board): remove layout preview, camera, effect inspector, and mode toggles from UI`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4, Phase 5 (parallel after Wave 1)
- **Negative Contracts**:
  - `absent: src/features/tactical-unified/panels/layout-preview`
  - `absent: src/features/tactical-unified/panels/right-panel/camera-control-panel.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/camera-pan-control.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/camera-slider-field.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/director-cue-inspector.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/effect-inspector-panel.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/effect-number-slider.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/arrow-effect-section.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/marker-effect-section.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/player-trajectory-effect-section.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/zone-effect-section.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/screen-background-panel.tsx`
  - `absent: src/features/tactical-unified/panels/right-panel/screen-boundary-section.tsx`
  - `absent: src/features/tactical-unified/panels/timeline/director-camera-timeline.tsx`
  - `absent: src/features/tactical-unified/panels/timeline/director-action-track.tsx`
  - `absent: src/features/tactical-unified/panels/timeline/director-global-track.tsx`
  - `rg(src/features/tactical-unified/panels/right-panel,src/features/tactical-unified/panels/timeline,src/features/tactical-unified/panels/toolbar,src/features/tactical-unified/views,src/features/tactical-unified/tactical-unified-page.tsx): workspaceMode|boardInputMode|LayoutPreviewPanel|CameraControlPanel|EffectInspectorPanel|ScreenBackgroundPanel|DirectorCameraTimeline`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `src/lib/tactical/export/tactical-phase-frame-renderer.ts`、`src/lib/types/tactical/camera-config.ts`、`src/lib/types/tactical/effect-config.ts`、`src/lib/tactical/engine/director-camera.ts` は `video-studio/` および既存保存データの互換・Export プレビュー描画のため削除しない。
  2. Export モーダル内のプレビュー再生（`ExportPreviewPlayer`）と AI 指示メモ欄（`ExportAiDirectionPanel`）は維持し、`preview-player-photos.ts` の移設先から正常に選手写真を解決する。
  3. 戦術ボード画面は常に単一ボードモードで動作し、作図ツールバー（`DrawingToolbar`）および右パネル 3 タブ（`Formation` / `Squad` / `Pitch`）を常時提供する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. Store 層（`session-ui-state` / `session-store`）・Hooks・Export フックの型撤去は次タスク `TASK-236c` で実施する。本タスクでは UI コンポーネントと専用テストから参照を一掃し、単体で `tsc` / `vitest` グリーンを保つ。
  2. `TopBar.handleCopySlideImage` は `workspaceMode === 'director'` 専用オフスクリーン描画分岐を削除し、`canvasRef?.current?.copyToClipboard()` へ一本化する（未使用となる `renderTacticalPhaseFrameToCanvas` / `calculateBoundaryCrop` / `preloadSlidePlayerPhotos` / `selectDomainRenderSnapshot` import も削除）。
  3. `tactical-unified-page-modes.test.tsx` はモード切替専用テストのため削除し、単一ボード構成の検証は `tactical-unified-page-integration.test.tsx` に集約する。
- **Consumers (同期更新対象)**:
  - `src/features/tactical-unified/panels/export/export-modal-body.tsx`
  - `src/features/tactical-unified/tactical-unified-page.tsx`
  - `src/features/tactical-unified/views/FullTacticalCanvas.tsx`
  - `src/features/tactical-unified/panels/right-panel/right-panel.tsx`
  - `src/features/tactical-unified/panels/timeline/timeline-bar.tsx`
  - `src/features/tactical-unified/panels/timeline/playback-controls.tsx`
  - `src/features/tactical-unified/panels/toolbar/top-bar.tsx`
  - `src/features/tactical-unified/panels/toolbar/top-bar-center.tsx`

## 2. Implementation Phases

### Phase 1: `preview-player-photos.ts` 移設と `layout-preview/` 完全削除
- **Target Files**:
  - `[ADD]` `src/features/tactical-unified/panels/export/preview-player-photos.ts` (~25 lines)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/export-modal-body.tsx` (L1-L25, import path)
  - `[DELETE]` `src/features/tactical-unified/panels/layout-preview`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/layout-preview/preview-player-photos.ts`
- **Contract**:
  ```ts
  export function buildPlayerPhotoRecord(
    playerPhotos: ReadonlyMap<string, HTMLImageElement>,
  ): Record<string, HTMLImageElement>;
  ```
  - 振る舞い仕様・境界条件:
    1. 旧 `panels/layout-preview/preview-player-photos.ts` の公開関数 `buildPlayerPhotoRecord`（および既存のシグネチャ・実装）をそのまま `panels/export/preview-player-photos.ts` へ移設する。
    2. `export-modal-body.tsx` の import を `./preview-player-photos` へ更新する。
    3. `src/features/tactical-unified/panels/layout-preview/` ディレクトリ（配下のテスト含む）を完全削除する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`（既存実 StoreProvider テスト）が変更なく PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/preview-player-photos.ts src/features/tactical-unified/panels/export/export-modal-body.tsx src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`

### Phase 2: 右パネルの 3 タブ固定化とカメラ・エフェクト・旧 Screen パネル削除
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/right-panel/right-panel.tsx` (RightPanel, L1-L181)
  - `[MODIFY]` `src/features/tactical-unified/panels/right-panel/__tests__/right-panel-tabs.test.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/camera-control-panel.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/camera-pan-control.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/camera-slider-field.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/director-cue-inspector.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/effect-inspector-panel.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/effect-number-slider.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/arrow-effect-section.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/marker-effect-section.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/player-trajectory-effect-section.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/zone-effect-section.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/screen-background-panel.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/screen-boundary-section.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/__tests__/camera-control-panel.test.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/__tests__/camera-slider-field.test.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/__tests__/effect-inspector-panel.test.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/__tests__/ball-trajectory-inspector.test.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/right-panel/__tests__/screen-background-panel.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/stores/session-ui-state.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `RightPanel` から `workspaceMode` / `boardInputMode` / `VIDEO_BOARD_TABS` / `DIRECTOR_TABS` を削除し、`BOARD_TABS`（`formation` / `squad` / `pitch`）の 3 タブを常時表示する。
    2. `<EffectInspectorPanel />`、`CameraControlPanel`、`ScreenBackgroundPanel` の import とレンダリングを削除する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/right-panel/__tests__/right-panel-tabs.test.tsx`（実 `TacticalStoreProvider` 接続、内部 `vi.mock` 禁止）:
    - `case 1`: 展開・折りたたみいずれの状態でも `Formation` / `Squad` / `Pitch` の 3 タブのみ表示され、`Camera` / `Screen` タブやエフェクトインスペクタは表示されないこと。
    - `case 2`: タブ切替で `FormationPanel` / `SquadSubPanel` / `PitchAppearancePanel` が切り替わること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/right-panel/right-panel.tsx src/features/tactical-unified/panels/right-panel/__tests__/right-panel-tabs.test.tsx`

### Phase 3: タイムライン単一化とディレクターカメラトラック削除
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/timeline/timeline-bar.tsx` (TimelineBar, L42-L299)
  - `[MODIFY]` `src/features/tactical-unified/panels/timeline/playback-controls.tsx` (PlaybackControls, L18-L91)
  - `[MODIFY]` `src/features/tactical-unified/panels/timeline/__tests__/timeline-bar.test.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/timeline/director-camera-timeline.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/timeline/director-action-track.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/timeline/director-global-track.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/timeline/__tests__/director-camera-timeline.test.tsx`
  - `[DELETE]` `src/features/tactical-unified/panels/timeline/__tests__/director-tracks-popover.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/stores/tactical-store-provider.tsx`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `TimelineBar` から `workspaceMode` 購読・`h-24` 分岐・`DirectorCameraTimeline` 分岐を削除し、常に `h-16` でスライドカード一覧・一括設定ボタン・ショートカットヒントを描画する。
    2. `PlaybackControls` から未使用になる `workspaceMode` 購読および分岐（再生時間表示等のモード分岐があればボード単一表示へ統一）を削除する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/timeline/__tests__/timeline-bar.test.tsx`（実 `TacticalStoreProvider` 接続、内部 `vi.mock` 禁止）:
    - `case 1`: 旧 `Director Workspace Mode` describe ブロックを削除し、スライド追加・複製・並び替え・一括設定・シーク同期がすべて維持されること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/timeline/timeline-bar.tsx src/features/tactical-unified/panels/timeline/playback-controls.tsx src/features/tactical-unified/panels/timeline/__tests__/timeline-bar.test.tsx`

### Phase 4: ツールバー（`TopBar` / `TopBarCenter`）からの旧モード・コピー分岐撤去
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/top-bar.tsx` (TopBar, handleCopySlideImage, L68-L144)
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/__tests__/top-bar-copy.test.tsx`
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/top-bar-center.tsx` (TopBarCenter, L45-L181)
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/__tests__/top-bar-center.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/core/types.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `TopBar.handleCopySlideImage` は `workspaceMode === 'director'` 分岐を削除し、`if (canvasRef?.current?.copyToClipboard) { await canvasRef.current.copyToClipboard(); }`＋トースト表示のみを実行する。
    2. `TopBarCenter` から `boardInputMode` / `toggleBoardInputMode` / `workspaceMode` / `toggleWorkspaceMode` の購読と、「動画入力／静止画演出」トグルボタン・`Toggle Layout Mode`（`Clapperboard`）ボタンを削除する（ピッチ比率・Screen ドロップダウンへの刷新は `TASK-236d` で実施）。
- **Concrete Test Cases**:
  - `top-bar-copy.test.tsx`: `Copy` ボタン押下で `canvasRef.current.copyToClipboard()` が呼ばれトーストが表示されること（旧 `director` モード専用テストケース 2 件を削除）。
  - `top-bar-center.test.tsx`: 旧 `Toggle Layout Mode` テストケースを削除し、攻守反転・リセット・Both/Home/Away・比率切替が正常動作し、旧モードトグルボタンが存在しないこと。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/toolbar/top-bar.tsx src/features/tactical-unified/panels/toolbar/__tests__/top-bar-copy.test.tsx src/features/tactical-unified/panels/toolbar/top-bar-center.tsx src/features/tactical-unified/panels/toolbar/__tests__/top-bar-center.test.tsx`

### Phase 5: 戦術ボードページ＆キャンバスの単一モード固定化
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/tactical-unified-page.tsx` (TacticalUnifiedPageContent, L45-L51, L118-L120, L260-L276)
  - `[MODIFY]` `src/features/tactical-unified/views/FullTacticalCanvas.tsx` (FullTacticalCanvasInner, L37-L95)
  - `[MODIFY]` `src/features/tactical-unified/__tests__/tactical-unified-page-integration.test.tsx` (L155-L185)
  - `[DELETE]` `src/features/tactical-unified/__tests__/tactical-unified-page-modes.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/toolbar/drawing-toolbar.tsx`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `tactical-unified-page.tsx` から `LayoutPreviewPanel` の `dynamic` import、`workspaceMode` 購読、`isDirectorMode` 分岐を削除し、中央エリアは常に `<main ...><FullTacticalCanvas ref={canvasRef} /></main>` を描画する。
    2. `FullTacticalCanvas.tsx` から `boardInputMode` 購読を削除し、`resolvedToolbar` は `toolbar !== undefined ? toolbar : <DrawingToolbar />` として作図ツールバーを常時表示する。
- **Concrete Test Cases**:
  - `tactical-unified-page-integration.test.tsx`（実 `TacticalStoreProvider` 接続、内部 `vi.mock` 禁止）:
    - `case 1`: `initialSession` の `layoutPreviewOpen` 指定および `Toggle Layout Mode` ボタン検証を削除し、初期表示でキャンバス・作図ツールバー・右パネル 3 タブが揃い `Toggle Layout Mode` ボタンが存在しないことを検証する。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/tactical-unified-page.tsx src/features/tactical-unified/views/FullTacticalCanvas.tsx src/features/tactical-unified/__tests__/tactical-unified-page-integration.test.tsx`
