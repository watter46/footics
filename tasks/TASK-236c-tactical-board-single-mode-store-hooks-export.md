# TASK-236c: 戦術ボード単一モード化 Part 2 — Store・Hooks・Export から旧モード状態とショートカットを完全撤去

- **Status**: `DONE`
- **Commit**: `refactor(tactical-board): remove workspaceMode, boardInputMode, and layoutPreviewOpen from stores, hooks, and export`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4, Phase 5 (parallel after Wave 1)
- **Negative Contracts**:
  - `rg(src,extension): workspaceMode`
  - `rg(src,extension): boardInputMode`
  - `rg(src,extension): savedPanelStateBeforeDirector`
  - `rg(src,extension): transitionWorkspaceMode`
  - `rg(src,extension): setWorkspaceMode`
  - `rg(src,extension): toggleWorkspaceMode`
  - `rg(src,extension): setBoardInputMode`
  - `rg(src,extension): toggleBoardInputMode`
  - `rg(src,extension): layoutPreviewOpen`
  - `rg(src,extension): toggleLayoutPreview`
  - `rg(src,extension): setLayoutPreviewOpen`
  - `rg(src,extension): layoutPreviewTransition`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `ExportPreviewPlayer` のプレビュー再生・シーク・一時停止・エフェクト描画、および `ExportAiDirectionPanel` の動作は一切壊さない。
  2. 動画 Share リンク作成（`createShareLink`）および Studio JSON ダウンロード（`downloadStudioJson`）は、2.5D 動画制作（Antigravity + Remotion + Colab）仕様に準拠し、顔写真 Base64 を同梱せず常に `photos: {}` で軽量送信する。
  3. ボード画面でのキーボードショートカット（Undo/Redo, Copy/Paste/Duplicate, `d`/`f`/`r`, `Space`, `Escape`, `Mod+]`, `v`, `Delete`/`Backspace`）はすべて維持し、`Tab` によるレイアウトモード切替のみを廃止する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. フォールバックや optional 互換プロパティは一切残さず、`WorkspaceMode`, `BoardInputMode`, `SavedPanelState`, `RightPanelTab` の `'camera' | 'screen'`、`layoutPreviewOpen`、および対応アクション・遷移関数を物理削除する。
  2. `useExportShare.preparePayload` から `boardInputMode` と `packPlayerPhotos` 呼び出しを削除し、常に `photos: {}` を `buildStudioExportPayload` へ渡す。
  3. `useExportPreviewAnimation` から `workspaceMode` 購読と `workspaceMode === 'director'` 停止時 `seekTo` 同期フックを削除する（停止時の外部同期が不要になるため）。
  4. `board-playback-performance.test.tsx` は削除済みの `CameraControlPanel` / `DirectorCameraTimeline` / `LayoutPreviewPanel` 参照を除き、ボード再生時の `PlaybackControls` 非再レンダー保証テストへ純化する。
- **Consumers (同期更新対象)**:
  - `src/features/tactical-unified/stores/session-ui-state.ts`
  - `src/features/tactical-unified/stores/session-ui-transitions.ts`
  - `src/features/tactical-unified/stores/session-store.ts`
  - `src/features/tactical-unified/hooks/use-tactical-animation.ts`
  - `src/features/tactical-unified/hooks/use-keyboard-shortcuts.ts`
  - `src/features/tactical-unified/panels/export/use-export-preview-animation.ts`
  - `src/features/tactical-unified/panels/export/use-export-share.ts`

## 2. Implementation Phases

### Phase 1: `use-tactical-animation` と再生パフォーマンス回帰テストの単一モード化
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/hooks/use-tactical-animation.ts` (useTacticalAnimation, L27-L200)
  - `[MODIFY]` `src/features/tactical-unified/__tests__/board-playback-performance.test.tsx` (L1-L309)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/timeline/playback-controls.tsx`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `useTacticalAnimation` から `workspaceMode` 購読と `if (workspaceMode !== 'director')` / `if (workspaceMode === 'director')` 分岐を削除し、`playAnimation` および `isPlaying` 同期 `useEffect` が常に `startAnimationLoop()` を駆動するようにする。
    2. `board-playback-performance.test.tsx` から `LayoutPreviewPanel` / `CameraControlPanel` / `DirectorCameraTimeline` の import と director 専用テストケース（case 2, case 4）を削除し、ボード再生中の `playbackStore.setTimeMs` 連続実行で `PlaybackControls` が再レンダーされないこと、および `startPlayback()` で rAF ループが起動することを検証する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/__tests__/board-playback-performance.test.tsx`（実 `TacticalStoreProvider` 接続、内部 `vi.mock` 禁止）:
    - `case 1`: `playbackStore.setTimeMs` を連続実行しても `PlaybackControls` が再レンダーされないこと。
    - `case 2`: `playbackStore.startPlayback()` で `useTacticalAnimation` が rAF ループを起動し、再生停止で解除すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/hooks/use-tactical-animation.ts src/features/tactical-unified/__tests__/board-playback-performance.test.tsx`

### Phase 2: `use-keyboard-shortcuts` から `Tab` モード切替ショートカット撤去
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/hooks/use-keyboard-shortcuts.ts` (useKeyboardShortcuts, L1-L150)
  - `[MODIFY]` `src/features/tactical-unified/hooks/__tests__/use-keyboard-shortcuts.test.ts` (L810-L830)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/hooks/keyboard-shortcut-handlers.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `use-keyboard-shortcuts.ts` から `tab` ホットキー登録（`sessionStore.getState().toggleWorkspaceMode()` 呼び出し）およびヘッダーコメントの `Tab (Workspace Mode)` 表記を削除する。
    2. 他の全ショートカット（Undo/Redo, Copy/Paste/Duplicate, `d`/`f`/`r`, `Space`, `Escape`, `Mod+]`, `v`, `Delete`/`Backspace`）は一切変更しない。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/hooks/__tests__/use-keyboard-shortcuts.test.ts`（実 `TacticalStoreProvider` 接続、内部 `vi.mock` 禁止）:
    - `case 1`: 旧 `Tab キーで WorkspaceMode (board <-> director) がトグルされる` テストを削除し、他の全ショートカットテストが PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/hooks/use-keyboard-shortcuts.ts src/features/tactical-unified/hooks/__tests__/use-keyboard-shortcuts.test.ts`

### Phase 3: Export フック（`use-export-share` / `use-export-preview-animation`）のモード分岐整理
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/use-export-share.ts` (preparePayload, L32-L56)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts` (L495-L535)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/use-export-preview-animation.ts` (useExportPreviewAnimation, L75-L90, L265-L280)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/use-export-preview-animation.test.ts` (L365-L420)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/export/build-studio-export-payload.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `use-export-share.ts` は `boardInputMode` 取得と `packPlayerPhotos` import／呼び出しを削除し、`preparePayload` は常に `photos: {}` を `buildStudioExportPayload` へ渡す。
    2. `use-export-preview-animation.ts` は `workspaceMode` 購読、`stateRef` 内の `workspaceMode`、および `workspaceMode === 'director'` 時の停止同期 `useEffect` を削除する（`playbackStore.subscribe` による外部シーク反映・`drawFrame`・`togglePlay`・`handleReset` は維持）。
- **Concrete Test Cases**:
  - `use-export-share.test.ts`: `createShareLink` および `downloadStudioJson` が常に `photos: {}` でペイロードを構築すること（旧 `packs player photos when boardInputMode is still` ケースを常時軽量送信の検証へ置換）。
  - `use-export-preview-animation.test.ts`: 旧 `in director mode` ケースを削除し、外部 `playbackStore.seekTo` 反映および通常の再生・停止・フレーム描画が PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/use-export-share.ts src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts src/features/tactical-unified/panels/export/use-export-preview-animation.ts src/features/tactical-unified/panels/export/__tests__/use-export-preview-animation.test.ts`

### Phase 4: `session-ui-state` / `session-ui-transitions` の型・遷移関数撤去
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/stores/session-ui-state.ts` (L1-L126)
  - `[MODIFY]` `src/features/tactical-unified/stores/session-ui-transitions.ts` (L1-L104)
  - `[MODIFY]` `src/features/tactical-unified/stores/__tests__/session-ui-transitions.test.ts`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/stores/session-store.ts`
- **Contract**:
  ```ts
  export type RightPanelTab = 'formation' | 'squad' | 'pitch';

  export interface PanelState {
    sidebarOpen: boolean;
    inspectorOpen: boolean;
    rightPanelTab: RightPanelTab;
    isRightPanelOpen: boolean;
    exportModalOpen: boolean;
    projectManagerModalOpen: boolean;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `session-ui-state.ts` から `BoardInputMode`, `WorkspaceMode`, `SavedPanelState`, `RightPanelTab` の `'camera' | 'screen'`, `PanelState.layoutPreviewOpen`, `SessionUiState` の `workspaceMode` / `boardInputMode` / `savedPanelStateBeforeDirector` および `DEFAULT_SESSION_UI_STATE` 内の該当初期値を削除する。
    2. `session-ui-transitions.ts` から `transitionWorkspaceMode` と `layoutPreviewTransition` を削除し、`CLEARED_SELECTION` / `selectObjectTransition` / `selectObjectsTransition` のみをエクスポートする。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/stores/__tests__/session-ui-transitions.test.ts`（純粋関数 I/O テスト）:
    - `case 1`: 旧 `transitionWorkspaceMode` / `layoutPreviewTransition` のテストを削除し、`selectObjectTransition` / `selectObjectsTransition`（単一選択・複数選択・選択解除）のテストが全件 PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/stores/session-ui-state.ts src/features/tactical-unified/stores/session-ui-transitions.ts src/features/tactical-unified/stores/__tests__/session-ui-transitions.test.ts`

### Phase 5: `session-store` アクション撤去とストア結合テスト更新
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/stores/session-store.ts` (SessionStoreState, createSessionStore, L1-L236)
  - `[MODIFY]` `src/features/tactical-unified/stores/__tests__/three-frequency-stores.test.ts` (L265-L340)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/stores/session-ui-state.ts`
  - `src/features/tactical-unified/stores/session-ui-transitions.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `SessionStoreState` および `createSessionStore` から `setWorkspaceMode`, `toggleWorkspaceMode`, `setBoardInputMode`, `toggleBoardInputMode`, `toggleLayoutPreview`, `setLayoutPreviewOpen` および対応 import を完全削除する。
    2. `setRightPanelTab` / `toggleSidebar` / `toggleRightPanel` / `openExportModal` / `closeExportModal` / `resetSession` 等の残存アクションはそのまま動作を維持する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/stores/__tests__/three-frequency-stores.test.ts`（実 Store I/O テスト）:
    - `case 1`: 旧 `director への切替` および `layoutPreviewOpen` テストを削除し、初期 `panels.rightPanelTab === 'formation'`、3 タブ（`formation` / `squad` / `pitch`）切替、サイドバー・右パネル・モーダル開閉、3 周波数ストア分離がすべて PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/stores/session-store.ts src/features/tactical-unified/stores/__tests__/three-frequency-stores.test.ts`
