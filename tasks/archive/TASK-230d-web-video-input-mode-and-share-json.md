# TASK-230d: Web ボード動画入力モードデフォルト化 ＆ Share JSON 最適化 (Web UI/JSON)

- **Status**: `DONE`
- **Commit**: `feat(tactical): default board to video input mode, add lofted ball toggle and lightweight matchMeta share`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3, Phase 4 (parallel after Wave 1)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. 3 つの入口（試合詳細 `/match/[matchId]`・ホームのフリーボード `/tactical`・チーム `/teams/[teamId]`）と単一の `TacticalUnifiedPage` コアを維持すること。
  2. 3 入口いずれから遷移した直後も既定は「動画入力モード（`boardInputMode: 'video'`）」で起動し、ヘッダーの切替トグル 1 クリックで従来の「静止画・手動演出モード（`boardInputMode: 'still'`）」へ即切替できること。
  3. 静止画コピー・PNG/ZIP エクスポート時は従来通り選手顔写真（`photos`）を描画し、2.5D 動画 Share 送信時のみ未使用の `photos` を `{}` にして軽量化（500 KB 未満）すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`BoardInputMode` 状態配置**: `SessionUiState` に `readonly boardInputMode: 'video' | 'still'`（既定値 `'video'`）を追加し、`sessionStore` に `setBoardInputMode` / `toggleBoardInputMode` アクションを設ける。`boardInputMode === 'video'` へ戻した際は `activeTool` を `'select'` へリセットし、`workspaceMode` も `'board'` へ戻す。
  2. **動画入力モードでの UI 絞り込み**:
     - `FullTacticalCanvas.tsx`: `boardInputMode === 'video'` のとき `DrawingToolbar`（矢印・ゾーン・テキストの手動描画ツール）を非表示にする（`toolbar` prop 明示時は尊重）。
     - `TopBarCenter`: 「動画入力 / 静止画演出」切替トグルを常時表示。`Director` モード切替ボタンは `boardInputMode === 'still'` のみ表示する。
     - `RightPanel`: `boardInputMode === 'video'` のときはタブを `Formation` と `Squad` のみに絞り、`Pitch`（外観・手動エフェクト）・`Camera`・`Screen` タブは `boardInputMode === 'still'` で表示する。
  3. **`matchMeta` の自動保持・自動付与**:
     - `DomainTacticalProjectSchema` に `matchMeta: TacticalMatchMetaSchema.optional()` を追加（循環依存を防ぐため `TacticalMatchMetaSchema` は `src/lib/types/tactical/domain-hierarchy.ts` に定義し `share-payload.ts` から再エクスポートする）。
     - `buildMatchToDomainProject` で試合データ（`match.id`, `match.competition`, `match.date`, `minute`, `score`, `homeTeam` / `awayTeam` の `id`, `name`, `color`, `attackingDirection`）を `project.matchMeta` へ自動設定する。
     - `buildStudioExportPayload` は `project.matchMeta` があればそれをそのまま出力し、ない場合（フリーボード等）でも `project.homeColor.primary` / `awayColor.primary` と `aspectRatio`（縦なら `home: 'up', away: 'down'`、横なら `home: 'right', away: 'left'`）から最小限の `matchMeta.teams` を自動生成して付与する。
  4. **2.5D Share 時の `photos` 軽量化**:
     - `useExportShare` の `preparePayload` は `sessionStore.getState().boardInputMode === 'video'` のとき `packPlayerPhotos` を呼ばず `photos: {}` を渡す。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/acl/match-project-translator.ts`
  - `src/features/tactical-unified/stores/session-ui-state.ts`
  - `src/features/tactical-unified/stores/session-store.ts`
  - `src/features/tactical-unified/core/components/hud/ball-hud.tsx`
  - `src/features/tactical-unified/panels/toolbar/top-bar-center.tsx`
  - `src/features/tactical-unified/views/FullTacticalCanvas.tsx`
  - `src/features/tactical-unified/panels/right-panel/right-panel.tsx`
  - `src/features/tactical-unified/panels/export/build-studio-export-payload.ts`
  - `src/features/tactical-unified/panels/export/use-export-share.ts`

## 2. Implementation Phases

### Phase 1: `boardInputMode` セッション状態 ＆ `project.matchMeta` 自動保持
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (DomainTacticalProjectSchema matchMeta, L160-L195)
  - `[MODIFY]` `src/lib/tactical/acl/match-project-translator.ts` (buildMatchToDomainProject, L163-L244)
  - `[MODIFY]` `src/features/tactical-unified/stores/session-ui-state.ts` (BoardInputMode / SessionUiState / DEFAULT_SESSION_UI_STATE, L1-L122)
  - `[MODIFY]` `src/features/tactical-unified/stores/session-store.ts` (setBoardInputMode / toggleBoardInputMode, L25-L195)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
  - `src/types/index.ts`
- **Contract**:
  ```ts
  // session-ui-state.ts
  export type BoardInputMode = 'video' | 'still';
  // DEFAULT_SESSION_UI_STATE.boardInputMode = 'video'
  // session-store.ts
  readonly setBoardInputMode: (mode: BoardInputMode) => void;
  readonly toggleBoardInputMode: () => void;
  ```
  - 振る舞い仕様・境界条件:
    1. `DomainTacticalProjectSchema` に `matchMeta: TacticalMatchMetaSchema.optional()` を追加する（`share-payload.ts` との循環依存が起きないよう `TacticalMatchMetaSchema` 本体を `domain-hierarchy.ts` 側へ移設し `share-payload.ts` で re-export してもよい）。
    2. `buildMatchToDomainProject`: `match` から `matchId`, `competition`, `matchDate`（`match.date` 等存在時）, `minute`, `score`（`homeScore != null && awayScore != null` なら `"${home}-${away}"`）, `teams.home` / `teams.away`（`id`, `name`, `color`, `attackingDirection`: 縦比率なら home `'up'` / away `'down'`、横比率なら home `'right'` / away `'left'`）を自動生成して `project.matchMeta` に格納する。
    3. `setBoardInputMode('video')` 実行時は `activeTool: 'select'`, `workspaceMode: 'board'`, かつ `panels.rightPanelTab` が `'formation' | 'squad'` 以外なら `'formation'` へ正規化する。
- **Concrete Test Cases**:
  - Phase 3 / Phase 4 のストア結合テストで検証（`bun run ai:check` で型・循環参照ゼロを確認）。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts src/lib/tactical/acl/match-project-translator.ts src/features/tactical-unified/stores/session-ui-state.ts src/features/tactical-unified/stores/session-store.ts`

### Phase 2: ボール選択 HUD への「浮き球 / グラウンダー」切替追加
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/core/components/hud/ball-hud.tsx` (L1-L47)
  - `[ADD]` `src/features/tactical-unified/core/components/hud/__tests__/ball-hud.test.tsx` (~75 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-entities.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `BallHud` 内に既存のサイズスライダーと並べて「グラウンダー / 浮き球」切替ボタン（`aria-pressed={isLofted}`, `aria-label="浮き球パス"`）を追加する。
    2. トグル押下時、`dispatchSlide(activePhaseId, activeSlideId, { type: 'UPDATE_BALL', patch: { trajectory: { ...(activeSlide.ball.trajectory ?? { type: 'straight' }), lofted: !isLofted } } })` を発行し、既存の `type` / `controlPoint` / `curveOffset` を壊さず `lofted` のみ切り替える。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/core/components/hud/__tests__/ball-hud.test.tsx`（実 `TacticalStoreProvider` 接続・内部 `vi.mock` 禁止）:
    - 初期状態で「浮き球」ボタンが `aria-pressed="false"`。
    - クリックすると `documentStore` の対象スライド `ball.trajectory.lofted === true` になり、既存の `controlPoint` が維持される。再クリックで `false` に戻る。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/core/components/hud/ball-hud.tsx src/features/tactical-unified/core/components/hud/__tests__/ball-hud.test.tsx`

### Phase 3: 単一ボードのデフォルト動画入力モード ＆ 切替トグル UI
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/top-bar-center.tsx` (L40-L150)
  - `[MODIFY]` `src/features/tactical-unified/views/FullTacticalCanvas.tsx` (L37-L89)
  - `[MODIFY]` `src/features/tactical-unified/panels/right-panel/right-panel.tsx` (L35-L110)
  - `[MODIFY]` `src/features/tactical-unified/__tests__/tactical-unified-page-modes.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/stores/session-ui-state.ts`
  - `src/features/tactical-unified/tactical-unified-page.tsx`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `TopBarCenter`: 「動画入力 / 静止画演出」の 1 クリック切替ボタン（`data-testid="board-input-mode-toggle"`）を配置する。`boardInputMode === 'video'` の間はディレクターカメラ画面切替ボタンを非表示にし、`boardInputMode === 'still'` でのみ表示する。
    2. `FullTacticalCanvas`: `toolbar === undefined` かつ `boardInputMode === 'video'` のときは `DrawingToolbar` を描画しない。`boardInputMode === 'still'` に切り替えると `DrawingToolbar` を描画する。
    3. `RightPanel`: `boardInputMode === 'video'` のときはタブ一覧を `Formation`・`Squad` の 2 タブに絞り込み、`boardInputMode === 'still'` で従来の `Pitch`（＋Director 時の `Camera`・`Screen`）を表示する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/__tests__/tactical-unified-page-modes.test.tsx`（実 `TacticalStoreProvider` 接続・内部 `vi.mock` 禁止）:
    - 初期レンダリング直後は `boardInputMode === 'video'` で、手動描画ツールバー（矢印・ゾーン・テキストツール）および `Pitch` タブが非表示であること。
    - ヘッダー切替トグルを 1 クリックすると `boardInputMode === 'still'` へ切り替わり、手動描画ツールバーと `Pitch` タブが表示されること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/toolbar/top-bar-center.tsx src/features/tactical-unified/views/FullTacticalCanvas.tsx src/features/tactical-unified/panels/right-panel/right-panel.tsx src/features/tactical-unified/__tests__/tactical-unified-page-modes.test.tsx`

### Phase 4: Share JSON `matchMeta` 自動付与 ＆ 2.5D Share `photos` 軽量化
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/build-studio-export-payload.ts` (L12-L71)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/use-export-share.ts` (L23-L130)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
  - `src/lib/tactical/export/share-photos.ts`
- **Contract**:
  ```ts
  // buildStudioExportPayload(input):
  //   project.matchMeta が存在すればそのまま payload.matchMeta に付与。
  //   存在しない場合でも project.homeColor / awayColor と aspectRatio から
  //   teams: { home: { name: 'Home', color, attackingDirection }, away: { name: 'Away', color, attackingDirection } } を自動付与。
  // useExportShare:
  //   boardInputMode === 'video' のときは packPlayerPhotos をスキップし photos: {} で送信。
  //   boardInputMode === 'still' のときは従来通り packPlayerPhotos(currentSlides) を送信。
  ```
  - 振る舞い仕様・境界条件:
    1. `buildStudioExportPayload` の戻り値に必ず `matchMeta` が含まれ、`scenes[].ball.trajectory.lofted` も欠落せず出力される。
    2. `useExportShare` で `boardInputMode === 'video'`（既定）のまま Share 送信した場合、POST ボディの `photos` は `{}` であり、選手に大きな Base64 写真が紐づいていてもペイロードサイズが `500 KB` 未満（数十 KB）に収まる。
    3. `boardInputMode === 'still'` 時は従来通り `photos` がパックされる。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`（実 `TacticalStoreProvider` 接続・`fetch` 外部境界のみスタブ）:
    - 試合由来プロジェクト（`project.matchMeta` あり）＋選手顔写真データあり、既定 `boardInputMode: 'video'` で `createShareLink` 実行 ➔ 送信 JSON に `matchMeta` がそのまま含まれ、`photos` が `{}`、かつ `JSON.stringify(payload).length < 500_000` であること。
    - `boardInputMode: 'still'` で `createShareLink` 実行 ➔ `photos` が従来通り含まれること。
    - フリーボードプロジェクト（`project.matchMeta` なし）でも `buildStudioExportPayload` が `matchMeta.teams`（`home` / `away` の色・攻撃方向）を自動付与すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/build-studio-export-payload.ts src/features/tactical-unified/panels/export/use-export-share.ts src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`
