# TASK-233a: 2.5D戦術動画 v2.2 P0（浮き球矢尻・影廃止・ボール軌道同期）＆ `focusBadgeBehavior` スキーマ・タイムライン基盤

- **Status**: `DONE`
- **Commit**: `fix(tactical-25d): fix lofted arrow angle, remove ground shadow, sync ball trajectory, and add focusBadgeBehavior`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 3 (parallel)
  - Wave 2: Phase 2, Phase 4 (parallel after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/PitchSurface25D.tsx): data-lofted-arrow-shadow`
  - `rg(video-studio/src/tactical-25d/timeline-25d.ts): Math\.atan2\(dy, dx\) \* 180\) / Math\.PI \+ 90`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **完全後方互換**: `focusBadgeBehavior` はすべて `.optional()`（未指定時 `'always'`）とし、既存プロジェクトデータ・既存 `beats-patch.json`・既存 `overlayOverrides` を壊さない。Web ボード・レイアウト画面・拡張機能には一切影響しない。
  2. **通常矢印の不変性**: 浮き球（`isLofted === true`）以外の矢印（地上パス・ラン・ドリブル・`man_mark`・`structure_line`）の描画・角度・短縮ルールは一切変更しない。
  3. **静止画プレビュー互換**: `focusBadgeBehavior` が `'dim_during_move'` または `'hide_during_move'` でも、`hold` ビートおよび `move` ビートの `pauseMs` 中盤（`>= 0.2s` 経過後、すなわち `render:stills` の撮影時点）では `focusBadgeOpacity === 1` となること。
  4. **静止単独浮き球矢印の後方互換**: 前スライドからのボール移動が存在しない単独スライドの `lofted: true` パス矢印は、従来の矢印座標ベースの 3D アーチ経路を維持しつつ、共通の高さ関数と修正済み矢尻角度（`+ 90` なし）で描画する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **浮き球矢尻角度の `+ 90` 完全削除**: Layer 2 の `<polygon points="0,0 -11,-5.5 -11,5.5">` は 0°（+X）基準であるため、`timeline-25d.ts` の `headAngleDeg` は `(Math.atan2(dy, dx) * 180) / Math.PI` とする。
  2. **浮き球矢印の地面点線影の完全廃止**: `PitchSurface25D.tsx` の `renderArrow` で `if (arrow.isLofted) return null;` とし、`data-lofted-arrow-shadow` は一切描画しない（フォールバック分岐なし）。
  3. **浮き球パス矢印とボール軌道の共通ヘルパー統合**:
     - `computeLoftHeightPx(t, distPitch, depthScale, uiScale)` と `evaluateBallPitchPointAt(srcBall, dstBall, t, aspectRatio)` を `timeline-25d.ts` に実装し、ボール評価と浮き球パス矢印評価の双方で同一関数を使用する。
     - `MergedItem` に `firstSlideIndex: number` を追加。`isLofted && a.arrowType === 'pass'` かつ直前スライド `phase.slides[entry.firstSlideIndex - 1]` から当該スライドへのボール移動距離 `ballDistPitch > 1e-3` がある場合は**ボール同期モード**とする。
     - ボール同期モードの移動トランジション中（`!timelineFrame.isPaused && timelineFrame.nextSlideIndex === entry.firstSlideIndex`）は `clampedProgress = timelineFrame.easedProgress`・`endT = clampedProgress`（短縮なし）・`startSec = timingOverride?.startSec ?? entry.startSec`（`delaySec` 非加算）で評価し、矢印先端 `(headX, headY)` とボール `(ball.screenX, ball.screenY - ball.loftHeightPx)` を完全一致させる。
     - ボール同期モードの到達後（`timelineFrame.isPaused || timeSec >= entry.startSec + entry.transitionSec`）は `clampedProgress = 1` とし、着弾したボールと矢尻が重ならない最小クリアランス `endT = ballDistPitch > 4 ? Math.max(0.92, 1 - 1.5 / ballDistPitch) : 1` で滑らかに終点手前へ接続する。
  4. **`focusBadgeBehavior` の不透明度カーブ (`computeFocusBadgeOpacity`)**:
     - `'always'` または `hold` ビート（`activeSpan.transitionSec <= 0` または `activeSpan.slideIndex === 0`）: 常に `1.0`。
     - `'dim_during_move'`: 移動開始から `0.15s` で `1.0 → 0.3` へ線形減光し移動中 `0.3` を維持、停止（`pauseMs`）突入から `0.2s` で `0.3 → 1.0` へ線形復帰。
     - `'hide_during_move'`: 移動開始から `0.15s` で `1.0 → 0.0` へ線形フェードアウトし移動中 `0.0` を維持、停止突入から `0.2s` で `0.0 → 1.0` へ線形復帰。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/PitchSurface25D.tsx`
  - `video-studio/src/tactical-25d/timeline-25d.ts`

## 2. Implementation Phases

### Phase 1: `focusBadgeBehavior` スキーマ追加（ドメイン ＆ AI ディレクターパッチ）
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (FocusBadgeModeSchema, Tactical25DBeatDisplayOverrideSchema, Tactical25DOverlayOverridesSchema, L101-L144)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DSlidePatchSchema, Ai25DBeatPatchSchema, Ai25DPatchSchema, L1-L18, L125-L179)
  - `[MODIFY]` `src/lib/tactical/__tests__/video-preset-acl.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
- **Contract**:
  ```ts
  // src/lib/types/tactical/domain-hierarchy.ts
  export const FocusBadgeBehaviorSchema = z.enum([
    'always',
    'dim_during_move',
    'hide_during_move',
  ]);
  export type FocusBadgeBehavior = z.infer<typeof FocusBadgeBehaviorSchema>;
  // Tactical25DBeatDisplayOverrideSchema / Tactical25DOverlayOverridesSchema へ追加:
  //   focusBadgeBehavior: FocusBadgeBehaviorSchema.optional(),

  // video-studio/src/tactical-25d/ai-director/patch-schema.ts
  // FocusBadgeBehaviorSchema を import し、
  // Ai25DSlidePatchSchema / Ai25DBeatPatchSchema / Ai25DPatchSchema へ追加:
  //   focusBadgeBehavior: FocusBadgeBehaviorSchema.optional(),
  ```
  - 振る舞い仕様・境界条件:
    1. 既存の `.strict()` 制約を維持し、`'always' | 'dim_during_move' | 'hide_during_move'` 以外の値は拒否する。
    2. `focusBadgeBehavior` 未指定の既存 JSON / payload は変更前と同様にパスする。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/video-preset-acl.test.ts`（純粋スキーマ I/O テスト・内部 `vi.mock` 禁止）:
    - `accepts focusBadgeBehavior on Tactical25DOverlayOverridesSchema and slideOverrides`: トップレベル `'dim_during_move'`、および `slideOverrides.s1.focusBadgeBehavior: 'hide_during_move'` を受理すること。
    - `rejects invalid focusBadgeBehavior values and stays backward-compatible when omitted`: `'invalid_mode'` で `safeParse().success === false`、未指定時は `success === true` かつ `focusBadgeBehavior === undefined`。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts src/lib/tactical/__tests__/video-preset-acl.test.ts`

### Phase 2: `apply-and-validate.ts` への `focusBadgeBehavior` 結線
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (NormalizedEntry, entries 収集 L630-L695, slideOverrides/nextOverlayOverrides 構築 L900-L965)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `FocusBadgeBehavior` 型を `@/lib/types/tactical/domain-hierarchy` から import し、`NormalizedEntry` に `readonly focusBadgeBehavior?: FocusBadgeBehavior;` を追加する。
    2. `patch.beats` および `patch.slides` の各要素から `focusBadgeBehavior` を `entries` へ転記する。
    3. `collectedSlideOverrides` 構築ループのスキップ条件に `entry.focusBadgeBehavior === undefined` を追加し、指定がある場合は `mergedEntry` に `focusBadgeBehavior: entry.focusBadgeBehavior` を含める。
    4. トップレベル `nextOverlayOverrides` 構築条件に `patch.focusBadgeBehavior !== undefined` を追加し、指定がある場合は `nextOverlayOverrides.focusBadgeBehavior` へ転記する。
    5. `focusBadgeBehavior` 未指定時は `overlayOverrides` および `slideOverrides` に余計なキーを生成しない（後方互換）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 `applyAndValidateAi25DPatch` I/O テスト・内部 `vi.mock` 禁止）:
    - `wires top-level and per-beat focusBadgeBehavior into overlayOverrides and slideOverrides`: トップレベル `focusBadgeBehavior: 'dim_during_move'`、ビート 0 に `focusBadgeBehavior: 'hide_during_move'`、ビート 1 未指定のパッチを適用し、`payload.overlayOverrides?.focusBadgeBehavior === 'dim_during_move'`、`slideOverrides[beat0SceneId]?.focusBadgeBehavior === 'hide_during_move'`、`slideOverrides[beat1SceneId]` が未設定であることを検証。
    - `keeps backward compatibility when focusBadgeBehavior is omitted and rejects invalid enum`: 未指定パッチで `ok: true` かつ `overlayOverrides?.focusBadgeBehavior === undefined`、不正文字列（`'blink'` 等）で `ok: false` となること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`

### Phase 3: 浮き球矢印の地面点線影の完全廃止（P0-2）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/PitchSurface25D.tsx` (renderArrow, L121-L150)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  - `renderArrow` の `if (arrow.isLofted)` 分岐:
    1. `if (arrow.isLofted) return null;` とし、Layer 1（ピッチ面）に浮き球矢印の地面点線影（`data-lofted-arrow-shadow`）および矢尻を一切描画しない。
    2. `arrow.isLofted === false` の通常矢印描画（`pass` / `move` / `dribble` / `structure_line`）は一切変更しない。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`（`renderToStaticMarkup` 直接検証・内部 `vi.mock` 禁止）:
    - 既存浮き球テストを `does not render ground dashed shadow or polygon for lofted pass arrows` に更新: `lofted: true` のパス矢印を含む実 `evaluate25DFrame` 結果をレンダリングし、HTML に `data-lofted-arrow-shadow`、`stroke-dasharray="1.8 1.4"`、`<polygon` のいずれも**含まれない**こと。
    - 既存の通常パス/移動/ドリブル矢印テストが引き続き通過すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/PitchSurface25D.tsx video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`

### Phase 4: 浮き球矢尻角度修正・ボール軌道完全同期・`focusBadgeOpacity` 算出（P0-1, P0-3, P1-1 タイムライン部）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (Evaluated25DFrame, MergedItem, mergeAcrossConsecutiveSlides, evaluate25DFrame, L177-L208, L397-L462, L816-L1119)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-interpolator.ts`
  - `src/lib/tactical/engine/trajectory.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  // video-studio/src/tactical-25d/timeline-25d.ts 新規純粋ヘルパー
  export function computeLoftHeightPx(
    t: number,
    distPitch: number,
    depthScale: number,
    uiScale: number,
  ): { readonly loftNormalized: number; readonly loftHeightPx: number };

  export function computeFocusBadgeOpacity(params: {
    readonly behavior: FocusBadgeBehavior;
    readonly isMoveBeat: boolean;
    readonly isPaused: boolean;
    readonly elapsedMoveSec: number;
    readonly elapsedPauseSec: number;
  }): number;

  // Evaluated25DFrame へ追加:
  //   readonly focusBadgeOpacity: number;
  ```
  - 振る舞い仕様・境界条件:
    1. **P0-1 矢尻角度修正**: `loftedArrows` 生成の `headAngleDeg` 計算から `+ 90` を削除し、`Math.hypot(dx, dy) > 1e-6 ? (Math.atan2(dy, dx) * 180) / Math.PI : 0` とする。
    2. **P0-3 共通ヘルパー**:
       - `computeLoftHeightPx`: `clampedT = Math.max(0, Math.min(1, t))`, `loftNormalized = Math.sin(Math.PI * clampedT)`, `maxLoftPx = Math.min(88, Math.max(36, distPitch * 1.15)) * depthScale * uiScale`, `loftHeightPx = loftNormalized * maxLoftPx`。ボール評価と浮き球矢印評価の両方でこれを使う。
       - 内部ヘルパー `evaluateBallPitchPointAt(srcBall, dstBall, t, aspectRatio)`: `dstBall.trajectory && dstBall.trajectory.type !== 'straight'` なら `calculateBezierPoint({ x: srcBall.x, y: srcBall.y }, { x: dstBall.x, y: dstBall.y }, t, dstBall.trajectory)` + `clampToScreenNorm`、それ以外は線形補間 + `clampToScreenNorm` を算出し、`screenNormToPitchLocal(..., aspectRatio)` を返す（`slide-interpolator.ts` の `interpolateBallState` と完全一致）。
    3. **P0-3 ボール同期モード**:
       - `MergedItem<T>` に `readonly firstSlideIndex: number` を追加（`mergeAcrossConsecutiveSlides` で初回出現の `span.slideIndex` を記録）。
       - `isLofted && a.arrowType === 'pass'` で `prevSlide = phase.slides[entry.firstSlideIndex - 1]` と `currSlide = phase.slides[entry.firstSlideIndex]` が存在し、`ballDistPitch = Math.hypot(dstBallPitch.x - srcBallPitch.x, dstBallPitch.y - srcBallPitch.y) > 1e-3` のときボール同期モードを有効化する。
       - 同期モードかつトランジション進行中（`!timelineFrame.isPaused && timelineFrame.nextSlideIndex === entry.firstSlideIndex`）は:
         - フェード開始 `startSec` は `timingOverride?.startSec ?? entry.startSec`（`delaySec` を足さない）。
         - `clampedProgress = Math.max(0, Math.min(1, timelineFrame.easedProgress))`、`endT = clampedProgress`。
       - 同期モードかつ到達後（`timelineFrame.isPaused || timeSec >= entry.startSec + entry.transitionSec`）は:
         - `clampedProgress = 1`、`endT = ballDistPitch > 4 ? Math.max(0.92, 1 - 1.5 / ballDistPitch) : 1`。
       - 同期モードの 3D アーチ点列は `steps = 24` で `i = 0..steps` の `t = (endT * i) / steps` を `evaluateBallPitchPointAt` ➔ `projectPitchToScreen` ➔ `y = proj.sy - computeLoftHeightPx(t, ballDistPitch, proj.depthScale, layout.uiScale).loftHeightPx` で生成する（`endT <= 1e-6` のときは `t = 0` の 1 点のみ）。
       - 同期モード非該当（単独スライド等）は従来の `resamplePolyline24` + `cumU` 経路を使い、`computeLoftHeightPx(u, distPitch, ...)` と `+ 90` 削除済み `headAngleDeg` を使う。
    4. **P1-1 `focusBadgeOpacity` 算出**:
       - `focusBadgeBehavior: FocusBadgeBehavior = slideOverride?.focusBadgeBehavior ?? overlayOverrides?.focusBadgeBehavior ?? 'always'`。
       - `isMoveBeat = (activeSpan?.slideIndex ?? 0) > 0 && (activeSpan?.transitionSec ?? 0) > 0`。
       - `elapsedMoveSec = Math.max(0, timeSec - (activeSpan?.startSec ?? 0))`、`elapsedPauseSec = Math.max(0, timeSec - ((activeSpan?.startSec ?? 0) + (activeSpan?.transitionSec ?? 0)))`。
       - `computeFocusBadgeOpacity`:
         - `behavior === 'always' || !isMoveBeat` ➔ `1`。
         - `behavior === 'dim_during_move'`: `!isPaused` なら `1 - 0.7 * Math.min(1, elapsedMoveSec / 0.15)`（下限 `0.3`）、`isPaused` なら `0.3 + 0.7 * Math.min(1, elapsedPauseSec / 0.2)`（上限 `1`）。
         - `behavior === 'hide_during_move'`: `!isPaused` なら `1 - Math.min(1, elapsedMoveSec / 0.15)`（下限 `0`）、`isPaused` なら `Math.min(1, elapsedPauseSec / 0.2)`（上限 `1`）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O テスト・内部 `vi.mock` 禁止）:
    - `computes lofted arrow headAngleDeg aligned with movement tangent without +90 offset`: 水平右向き（`x: 30 -> 70`, `y: 50`）の浮き球矢印の着地時（`progress = 1`）において、末尾 2 点 `(prev -> head)` の `Math.atan2(dy, dx) * 180 / Math.PI` と `lofted.headAngleDeg` が `toBeCloseTo(..., 3)` で 0° 誤差一致し、`+90°` ズレていないこと。
    - `synchronizes lofted pass arrow tip and height with moving ball trajectory during transition`: 2 スライド間でボールが `arc_right`・`lofted: true` で移動するフェーズ（`easing: 'easeInOut'`）のトランジション中複数時点（`25%`, `50%`, `75%`）で、`loftedArrow.progress === timelineFrame.easedProgress`、`loftedArrow.headX` が `ball.screenX` と `0.5px` 以内、`loftedArrow.headY` が `ball.screenY - ball.loftHeightPx` と `0.5px` 以内で完全一致すること。停止中（`pauseMs` 中）は `progress === 1` かつボール着弾点のすぐ手前に位置すること。
    - `evaluates focusBadgeOpacity for always, dim_during_move, and hide_during_move across move and pause`: `move` ビートの移動中盤（`elapsedMoveSec = 0.4`）で `'always' -> 1`、`'dim_during_move' -> 0.3`、`'hide_during_move' -> 0`、停止突入 `0.1s` 後で中間の復帰値、停止 `0.3s` 後（静止画プレビュー相当）で全モード `1` となること。`hold` ビート（`transitionSec = 0`）では全モード常に `1`。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
