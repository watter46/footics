# TASK-248b: 2.5D 戦術動画レンダラー v2.5（Task B: 選手名フェード・連動消去、カメラ遷移緩和、コールアウト中央統一・man_mark リード線）

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add badge boundary fades, adaptive hold camera transitions, centered callouts, and man_mark leaders`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2, Phase 3 (parallel after Wave 1)
  - Wave 3: Phase 4, Phase 5 (parallel after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/ai-director): DEFAULT_HOLD_CAMERA_TRANSITION_MS = 400`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. 新規追加するすべてのスキーマフィールド（`focusBadgeEndWithArrows`, `cameraTransitionEasing`, `targetManMarkArrowId`）は `.optional()` とし、`FocusBadgeBehaviorSchema` は既存 3 値（`'always' | 'dim_during_move' | 'hide_during_move'`）を維持しつつ `'pre_move_only'` を追加する。
  2. `Evaluated25DFrame.focusBadgeOpacity`（ビート全体倍率）は後方互換で維持し、選手ごとのビート境界フェード倍率は `ResolvedPlayerPin25D.focusBadgeOpacity?: number` で表現して描画時に乗算する。
  3. すべてのプロダクションファイルは 300 行以内（`MAX_FILE_LINES = 300`）を厳守する。新規依存追加および外部リポジトリ編集は禁止。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ビート境界フェード**: ビート 0（動画冒頭）は遅延なし `0.20s` フェードイン、ビート 1 以降の新規出現バッジは `0.10s` 微遅延＋`0.20s` フェードイン（短尺ビート時は自動短縮し、切替 1F 目は確実に `opacity < 0.25`）。次ビートで非表示になる選手は終了前 `0.15s` でフェードアウト、連続ビート継続選手は `1` を維持。
  2. **矢印連動消去**: `focusBadgeEndWithArrows: true` のビートで非マンマーク矢印が 1 本以上ある場合、それらの最大終了時刻 `arrowsEndSec` と `fadeOutSec`（既定 `0.15s`）に合わせてバッジを同時フェードアウトさせる。
  3. **バッジ配置安定化**: `SLOT_SPECS` 優先順を「直上（`top`）→ 直下（`bottom`）→ 斜め上 → 斜め下 → 左右」へ統一し、連続ビート継続選手には前ビート代表スロットを優先継承する（衝突・はみ出し時のみ自動再配置）。
  4. **カメラ遷移緩和**: 旧 `400ms / ease-out` 固定を廃止し、適応遷移（通常 `480ms`、`Δtilt >= 25°` または `Δzoom >= 0.30` は `780ms`）＋既定 `'ease-in-out'` へ完全置換。明示 `cameraTransitionEasing?: 'ease-out' | 'ease-in-out'` で上書き可。
  5. **コールアウト中央統一と `man_mark` リード線（静止中点接続）**: 位置未指定コールアウトの既定 `screenX` を `0.5`（上部中央、`screenY = 0.18`、上端被りのみ `0.78` 退避）へ統一。`targetManMarkArrowId` は `Ai25DCalloutPatch` で受け付け（`targetPlayerId` と排他）、パッチ適用時に同一ビート内の `kind === 'man_mark'` 矢印を検証した上で 2 選手中点を `DomainCallout.targetPitch` へ変換して静止接続する（`DomainCalloutSchema` は変更不要）。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx`
  - `video-studio/src/tactical-25d/ai-director/__tests__/patch-camera-and-validation.test.ts`
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`

## 2. Implementation Phases

### Phase 1: 共有ドメイン型・パッチスキーマ拡張とバッジ配置優先順の統一
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (FocusBadgeBehaviorSchema / Tactical25DBeatDisplayOverrideSchema / Tactical25DOverlayOverridesSchema)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DCalloutPatchSchema / Ai25DSlidePatchSchema / Ai25DBeatPatchSchema / Ai25DPatchSchema)
  - `[MODIFY]` `video-studio/src/tactical-25d/layout/badge-layout-types.ts` (SLOT_SPECS, L128-L137)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts` (直上→直下優先検証追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/layout/focus-badge-solver.ts`
- **Contract**:
  ```ts
  // domain-hierarchy.ts
  export const FocusBadgeBehaviorSchema = z.enum([
    'always',
    'dim_during_move',
    'hide_during_move',
    'pre_move_only',
  ]);
  // Tactical25DBeatDisplayOverrideSchema & Tactical25DOverlayOverridesSchema に追加:
  focusBadgeEndWithArrows: z.boolean().optional(),

  // patch-schema.ts（すべて .optional()）
  // Ai25DCalloutPatchSchema: targetManMarkArrowId: z.string().min(1).optional()
  //   ※ targetManMarkArrowId と targetPlayerId の同時指定は refine で拒否
  // Ai25DBeatPatchSchema: cameraTransitionEasing: z.enum(['ease-out', 'ease-in-out']).optional()
  // Ai25DBeatPatchSchema / Ai25DSlidePatchSchema / Ai25DPatchSchema: focusBadgeEndWithArrows: z.boolean().optional()

  // badge-layout-types.ts: SLOT_SPECS
  // top(0) -> bottom(8) -> top_left(16) / top_right(16) -> bottom_left(22) / bottom_right(22) -> left(28) / right(28)
  ```
  - 振る舞い仕様・境界条件:
    1. `domain-hierarchy.ts` は 300 行以内を維持すること。
    2. `SLOT_SPECS` は直上（`top`）が塞がった際に左右よりも直下（`bottom`）を優先する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`（純粋関数 I/O）:
    - `case (top -> bottom priority)`: 選手の直上が障害物（他ピン等）で塞がれており直下が空いている場合、`bottom` スロットが `top_left`/`left` より優先選択されること。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/layout/badge-layout-types.ts video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`

### Phase 2: 選手名ラベル境界フェード・`pre_move_only`・矢印連動消去コア実装
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/timeline/focus-badge-opacity.ts` (~120 lines)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/timeline-spans.ts` (computeFocusBadgeOpacity, L34-L53)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/timeline-types.ts` (ResolvedPlayerPin25D, L111-L125)
  - `[MODIFY]` `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx` (renderFocusBadgesLayer, L171-L239)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline/resolve-zones-and-marks.ts` (isManMarkArrow)
- **Contract**:
  ```ts
  // focus-badge-opacity.ts
  export function resolveSpanLabeledPlayerIds(
    span: SlideSpan | undefined,
    overlayOverrides: Tactical25DOverlayOverrides | null,
  ): ReadonlySet<string>;
  export function computePlayerBadgeBoundaryOpacityMap(params: {
    readonly spans: readonly SlideSpan[];
    readonly activeSpanIndex: number;
    readonly timeSec: number;
    readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  }): ReadonlyMap<string, number>;
  export function computeArrowsEndFadeOpacity(params: {
    readonly activeSpan: SlideSpan | undefined;
    readonly timeSec: number;
    readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  }): number;
  ```
  - 振る舞い仕様・境界条件:
    1. `computeFocusBadgeOpacity` に `'pre_move_only'` を追加: `!isMoveBeat` なら `1`、`isMoveBeat` 時は `!isPaused` で `Math.max(0, 1 - Math.min(1, elapsedMoveSec / 0.15))`、`isPaused`（移動後ポーズ）では `0`。
    2. `computePlayerBadgeBoundaryOpacityMap`: 前・現・次ビートのラベル表示対象集合を比較し、新規出現は `activeSpanIndex === 0` なら遅延 `0` + `fadeIn = min(0.20, dur * 0.4)`、`activeSpanIndex > 0` なら `delay = min(0.10, dur * 0.2)` + `fadeIn = min(0.20, max(0.05, dur * 0.35))` で `0 → 1`、次ビートで非表示になる選手は終了前 `fadeOut = min(0.15, dur * 0.3)` で `1 → 0`（最終ビートは終了フェードアウトなし、継続表示選手は `1`）。
    3. `computeArrowsEndFadeOpacity`: `activeSpan` の非マンマーク矢印（`!isManMarkArrow(a)`）が 1 本以上ある場合、`arrowsEndSec = max(ov?.endSec ?? activeSpan.endSec)` と `fadeOutSec = ov?.fadeOutSec ?? 0.15` を使い、`timeSec >= arrowsEndSec` で `0`、`[arrowsEndSec - fadeOutSec, arrowsEndSec]` で線形 `1 → 0` を返す（0 本なら `1`）。
    4. `ResolvedPlayerPin25D` に `readonly focusBadgeOpacity?: number;` を追加し、`renderFocusBadgesLayer` は `badgeOpacity = (player?.opacity ?? 1) * focusBadgeOpacity * (player?.focusBadgeOpacity ?? 1)` を使用し、`badgeOpacity <= 0.001` の個別バッジは描画しない。
- **Concrete Test Cases**:
  - Phase 4 の `focus-badge-v25.test.ts` で全経路検証（本 Phase は `ai:check` で型・サイズ・既存テスト通過を確認）。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline/focus-badge-opacity.ts video-studio/src/tactical-25d/timeline/timeline-spans.ts video-studio/src/tactical-25d/timeline/timeline-types.ts video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx`

### Phase 3: カメラ遷移緩和（項目 4）＋ コールアウト中央統一・`targetManMarkArrowId`（項目 5）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-camera-and-validation.ts` (resolveHoldCameraTransitionMs / buildBeatCameraKeyframes / keys)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-position-resolver.ts` (resolveCalloutScreenPosition / validateCalloutManMarkTargets / resolveCalloutWithManMarkTarget)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-slide-applier.ts` (NormalizedEntry / validateAndResolveEntries)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (コールアウト変換呼び出し)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-entity-converters.ts`
  - `video-studio/src/tactical-25d/geometry/camera-25d.ts`
- **Contract**:
  ```ts
  // patch-camera-and-validation.ts
  export function resolveHoldCameraTransitionMs(
    prev: BeatCamera | undefined,
    next: BeatCamera | undefined,
  ): number;
  // !hasSignificantCameraDelta -> 0
  // |Δtilt| >= 25 || |Δzoom| >= 0.30 -> 780
  // otherwise -> 480

  // patch-position-resolver.ts
  export function validateCalloutManMarkTargets(
    entryKey: string,
    callouts: readonly Ai25DCalloutPatch[],
    arrows: readonly Ai25DArrowPatch[],
    errors: string[],
  ): void;
  export function resolveCalloutWithManMarkTarget(
    callout: Ai25DCalloutPatch,
    resolvedArrows: ReadonlyMap<string, readonly PitchLocalPoint[]>,
  ): Ai25DCalloutPatch;
  ```
  - 振る舞い仕様・境界条件:
    1. `buildBeatCameraKeyframes`: `DEFAULT_HOLD_CAMERA_TRANSITION_MS = 400` を削除し、`beat.cameraTransitionMs ?? resolveHoldCameraTransitionMs(prevEndCamera, beat.camera)` を使用。イージングは `beat.cameraTransitionEasing ?? 'ease-in-out'`。
    2. `PATCH_GLOBAL_KEYS`, `SLIDE_OVERRIDE_KEYS`, `OverlayOverrideEntryLike`, `NormalizedEntry` に `focusBadgeEndWithArrows` を配線する。
    3. `resolveCalloutScreenPosition`: 既定横位置を常に中央 `screenX = callout.screenX ?? 0.5` とし、`screenY = callout.screenY ?? (ty < 0.35 ? 0.78 : 0.18)`。`overlapsTarget` 時も `callout.screenY === undefined` なら `screenY` を上下反転して `screenX = 0.5` を維持する。
    4. `validateCalloutManMarkTargets`: `c.targetManMarkArrowId` が同一 entry 内の `arrows` に存在し、かつ `kind === 'man_mark'` であることを検証する（不在・別種別なら `errors.push(...)`）。
    5. `resolveCalloutWithManMarkTarget`: `c.targetManMarkArrowId` 指定時、解決済み `man_mark` 矢印の始点 `pts[0]` と終点 `pts[pts.length - 1]` の中点 `{ x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }` を `targetPitch` として付与したコールアウト（`targetManMarkArrowId` 解決済み）を返し、`apply-and-validate.ts` で位置計算・`convertCalloutPatch` の両方に使用する。
    6. 全 4 ファイルは 300 行以内を厳守すること（ロジックは余裕のある `patch-position-resolver.ts` 側へ寄せる）。
- **Concrete Test Cases**:
  - Phase 5 で既存テスト更新＋新規テスト一括検証。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/patch-camera-and-validation.ts video-studio/src/tactical-25d/ai-director/patch-position-resolver.ts video-studio/src/tactical-25d/ai-director/patch-slide-applier.ts video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`

### Phase 4: タイムライン配線統合（境界フェード・矢印連動消去・連続ビートスロット継承）と単体テスト
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (evaluate25DFrame, L163-L285)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/resolve-players-and-ball.ts` (ResolvePlayersAndBallParams / resolvePlayersAndBall25D)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/resolve-callouts.ts` (resolveCalloutsAndBadgeSlots25D, 連続ビート前スロット継承)
  - `[ADD]` `video-studio/src/tactical-25d/timeline/__tests__/focus-badge-v25.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline/focus-badge-opacity.ts`
- **Contract**:
  ```ts
  // ResolvePlayersAndBallParams に追加
  readonly playerBadgeOpacityById?: ReadonlyMap<string, number>;
  ```
  - 振る舞い仕様・境界条件:
    1. `timeline-25d.ts`: `focusBadgeEndWithArrows = slideOverride?.focusBadgeEndWithArrows ?? overlayOverrides?.focusBadgeEndWithArrows ?? false`。有効時は `focusBadgeOpacity *= computeArrowsEndFadeOpacity({ activeSpan, timeSec, overlayOverrides })`。
    2. `timeline-25d.ts`: `playerBadgeOpacityById = computePlayerBadgeBoundaryOpacityMap({ spans, activeSpanIndex, timeSec, overlayOverrides })` を算出し、`resolvePlayersAndBall25D` へ渡して各 `ResolvedPlayerPin25D.focusBadgeOpacity` へ格納する。
    3. `resolve-callouts.ts`: 前ビート（`activeSpan.slideIndex > 0`）にも継続表示されている選手がいる場合、前ビート代表時点のレイアウトから計算したスロットを `preferredSlots` として現ビート代表 `resolveFocusBadgeLayouts` へ渡し、連続ビート間のスロット急変を抑える（衝突・はみ出し時は既存フォールバックが自動再配置）。
    4. `timeline-25d.ts` および `resolve-callouts.ts` は 300 行以内を厳守すること。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/timeline/__tests__/focus-badge-v25.test.ts`（純粋関数 I/O、`evaluate25DFrame` 実呼び出し）:
    - `case 1 (beat boundary 1F fade-in)`: 2 ビート構成でビート 1 に新規出現する選手のビート切替 1F 目（`startSec + 1/60`）の `player.focusBadgeOpacity < 0.25`、中盤（`startSec + 0.5`）で `1` であること。
    - `case 2 (continuous & fade-out)`: ビート 0→1 継続表示の選手は境界で `1` を維持し、ビート 0 のみ表示の選手はビート 0 終了前 `0.05s` で `0 < focusBadgeOpacity < 1` へフェードアウトすること。
    - `case 3 (pre_move_only)`: `preMoveMs: 600` + `focusBadgeBehavior: 'pre_move_only'` で `preMove` 中は `1`、移動開始後 `0.2s` および移動後ポーズ中は `focusBadgeOpacity === 0` であること。
    - `case 4 (focusBadgeEndWithArrows)`: `hold` ビートで非マンマーク矢印が `endSec = 1.2s` に消えるとき、`focusBadgeEndWithArrows: true` で `1.25s` 以降 `focusBadgeOpacity === 0` になること。
    - `case 5 (slot continuity)`: 連続ビートで継続表示される選手の `preferredBadgeSlots` が前ビートから安定維持されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/timeline/resolve-players-and-ball.ts video-studio/src/tactical-25d/timeline/resolve-callouts.ts video-studio/src/tactical-25d/timeline/__tests__/focus-badge-v25.test.ts`

### Phase 5: カメラ遷移・コールアウト中央配置・`targetManMarkArrowId` のテスト更新と新規検証
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/patch-camera-and-validation.test.ts`
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts` (L1470-L1546 の 2 件を v2.5 既定へ更新)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/v25-camera-and-callout.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-camera-and-validation.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-position-resolver.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `patch-camera-and-validation.test.ts` および `apply-and-validate.test.ts`（L1470-L1546）の旧 `400ms / ease-out` 期待値を v2.5 既定（大遷移 `780ms` / 通常 `480ms` / 既定 `ease-in-out`）へ更新する。
    2. `deterministic-layout.test.ts` に位置未指定コールアウトがターゲット左右位置に関わらず `screenX === 0.5`（上部中央）へ統一されるテストを追加する。
    3. `v25-camera-and-callout.test.ts` に全 v2.5 AI Director 契約テストを追加する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/v25-camera-and-callout.test.ts`（純粋関数 I/O、`applyAndValidateAi25DPatch` 実呼び出し）:
    - `case 1 (adaptive hold camera)`: `2a (tilt: 46, zoom: 1.44) -> 2b (tilt: 0, zoom: 0.98)` の大角度遷移で `780ms` の `'ease-in-out'` キーフレームが生成され、小遷移（`Δtilt = 10, Δzoom = 0.1`）では `480ms` の `'ease-in-out'`、明示 `cameraTransitionEasing: 'ease-out'` で `'ease-out'` になること。
    - `case 2 (targetManMarkArrowId valid)`: `man_mark` 矢印（2 選手 `(30, 40)` と `(50, 60)`）を指す `targetManMarkArrowId` が、解決済み `DomainCallout.targetPitch` として 2 選手中点 `(40, 50)`（screenNorm 変換値）へ接続され、`evaluate25DFrame` でリード線端点座標が生成されること。
    - `case 3 (targetManMarkArrowId invalid)`: 存在しない ID・`kind: 'pass'` 矢印 ID・`targetPlayerId` との同時指定がいずれも `ok: false` エラーになること。
    - `case 4 (overlayOverrides wiring)`: `focusBadgeBehavior: 'pre_move_only'` および `focusBadgeEndWithArrows: true` がトップレベル／ビート単位の両方で `overlayOverrides` / `slideOverrides` へ正しく配線されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/__tests__/patch-camera-and-validation.test.ts video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts video-studio/src/tactical-25d/ai-director/__tests__/v25-camera-and-callout.test.ts`
