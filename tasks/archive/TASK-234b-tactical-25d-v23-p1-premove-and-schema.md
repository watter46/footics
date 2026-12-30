# TASK-234b: 2.5D 戦術動画 v2.3 P1（`preMoveMs` 3 フェーズ展開 ＆ `flowDash`/`motionTrail` スキーマ基盤）

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): add preMoveMs 3-phase timeline and v2.3 flowDash/motionTrail schemas`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential — 共通型定義 `domain-hierarchy.ts` & ACL `slide-normalizer.ts`)
  - Wave 2: Phase 2, Phase 3 (parallel — 共通タイムラインエンジンと `ai-director` パッチスキーマ/ビート展開)
  - Wave 3: Phase 4 (sequential after Wave 2 — `apply-and-validate.ts` は Phase 1〜3 の型・セグメント仕様すべてに依存)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **`preMoveMs = 0`（省略時）の完全後方互換**: `preMoveMs` 未指定または `0` のスライドでは、`resolveEffectiveSlideSegments` の全数値・`evaluateTimelineFrame` の出力・`isPauseFrame`・ボード画面再生時間が 1ms も変化しないこと。
  2. **2.5D 専用演出の層分離**: `flowDash` / `flowDashSpeedPxPerSec` / `hideOnMoveStart` はボード本体ドメイン（`DomainArrowAnnotation`）を汚さず、`overlayOverrides.arrowTimings`（`Tactical25DArrowTimingOverride`）へ格納する（既存の `drawWithMotion` / `hideAfterMove` と同一パターン）。
  3. **ビート明示分割との両立**: 予告 `hold` ビート（`flowDash: true`）➔ 実行 `move` ビート（`motionTrail`）の分割運用でも、`preMoveMs` を使わずに `flowDash` と `motionTrail` が独立動作すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. `preMoveMs` 中（`elapsedInSeg < activeSeg.playerPreMoveMs`）は `interpolateSlide(slideA, slideB, 0)` により選手・ボールを始点 `slideA` 座標で静止させつつ、`slideB` のフォーカス情報等を維持し、`isPreMove: true, isPaused: false, progress: 0, easedProgress: 0` を返す。
  2. `preMoveMs === 0` のビートに `hideOnMoveStart: true` が誤指定された場合は、`hideOnMoveStart` を無視し `endSec = segEndSec` として安全に通常表示する。
  3. `preMoveMs > 0` の `move` ビートではカメラキーフレームを `startSec`（予告開始 `t=0`）から `moveEndSec = (startTimeMs + playerPreMoveMs + playerMoveMs) / 1000` へ先行遷移させる。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/acl/slide-normalizer.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
  - `src/lib/tactical/engine/timeline-evaluator.ts`
  - `src/lib/tactical/export/tactical-frame-effects.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`

## 2. Implementation Phases

### Phase 1: ドメイン型・オーバーライドスキーマ拡張と ACL 透過
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (L75-L185)
  - `[MODIFY]` `src/lib/tactical/acl/slide-normalizer.ts` (normalizeSlide L112-L179)
  - `[MODIFY]` `src/lib/tactical/__tests__/domain-schemas.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
- **Contract**:
  ```ts
  export const MotionTrailModeSchema = z.enum(['none', 'focus', 'moving']);
  export type MotionTrailMode = z.infer<typeof MotionTrailModeSchema>;

  export const Tactical25DArrowTimingOverrideSchema = z
    .object({
      startSec: z.number().min(0),
      endSec: z.number().min(0),
      drawDurationSec: z.number().positive().optional(),
      flowDash: z.boolean().optional(),
      flowDashSpeedPxPerSec: z.number().finite().positive().max(400).optional(),
      hideOnMoveStart: z.boolean().optional(),
      fadeInSec: z.number().finite().min(0).optional(),
      fadeOutSec: z.number().finite().min(0).optional(),
    })
    .strict();
  export type Tactical25DArrowTimingOverride = Readonly<
    z.infer<typeof Tactical25DArrowTimingOverrideSchema>
  >;
  ```
  - 振る舞い仕様・境界条件:
    1. `Tactical25DBeatDisplayOverrideSchema` および `Tactical25DOverlayOverridesSchema` に `motionTrail: MotionTrailModeSchema.optional()`、`motionTrailFadeAfterMove: z.boolean().optional()` を追加。
    2. `Tactical25DOverlayOverridesSchema.arrowTimings` の値スキーマを `Tactical25DArrowTimingOverrideSchema` に拡張（既存 v2.2 データの `{ startSec, endSec, drawDurationSec? }` と完全互換）。
    3. `DomainSlideSchema` に `preMoveMs: z.number().min(0).max(10000).optional()` を追加。
    4. `normalizeSlide`: `typeof s.preMoveMs === 'number' && Number.isFinite(s.preMoveMs) && s.preMoveMs > 0` の場合のみ `preMoveMs: Math.min(10000, s.preMoveMs)` を設定し、未指定・`0` 以下では `undefined` とする（既存正規化出力と完全一致）。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/domain-schemas.test.ts`（内部 `vi.mock` 禁止・純粋スキーマ/ACL I/O）:
    - `DomainSlideSchema` が `preMoveMs: 600` を受理し、`preMoveMs` 省略時も既存通りパースできること。
    - `Tactical25DOverlayOverridesSchema` が v2.2 既存形式と v2.3 新規項目（`motionTrail`, `motionTrailFadeAfterMove`, `arrowTimings.*.flowDash/hideOnMoveStart/fadeOutSec`）の両方を受理し、未知キーは `.strict()` で拒否すること。
    - `normalizeSlide({ preMoveMs: 550 }, 1)` が `preMoveMs: 550` を透過し、`normalizeSlide({}, 1).preMoveMs` が `undefined` であること。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts src/lib/tactical/acl/slide-normalizer.ts src/lib/tactical/__tests__/domain-schemas.test.ts`

### Phase 2: `preMoveMs` 3 フェーズタイムラインエンジン拡張
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/engine/slide-timing.ts` (L4-L156)
  - `[MODIFY]` `src/lib/tactical/engine/timeline-evaluator.ts` (L17-L44, L101-L279)
  - `[MODIFY]` `src/lib/tactical/export/tactical-frame-effects.ts` (isPauseFrame L88-L103)
  - `[MODIFY]` `src/lib/tactical/__tests__/timeline-evaluator.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-interpolator.ts`
- **Contract**:
  ```ts
  export type SlideTimingLike = {
    transitionDurationMs?: number;
    pauseMs?: number;
    preMoveMs?: number;
    cameraTransitionMode?: CameraTransitionMode;
    cameraDurationMs?: number;
    duration?: number;
    pauseDuration?: number;
  };

  export interface EffectiveSlideSegment {
    slideIndex: number;
    startTimeMs: number;
    effectiveDurationMs: number;
    playerPreMoveMs: number;
    playerMoveMs: number;
    playerPauseMs: number;
    cameraSpanStartSlideIdx: number;
    cameraSpanEndSlideIdx: number;
    cameraSpanStartTimeMs: number;
    cameraSpanDurationMs: number;
    cameraMode: CameraTransitionMode;
  }

  // EvaluatedTimelineFrame に追加
  readonly isPreMove?: boolean;
  ```
  - 振る舞い仕様・境界条件:
    1. `resolveEffectiveSlideSegments`: `slideIndex === 0` は `playerPreMoveMs: 0`。`slideIndex >= 1` は `playerPreMoveMs = Math.max(0, slide.preMoveMs ?? 0)`、`baseDurationMs = playerPreMoveMs + playerMoveMs + playerPauseMs`。`sync`/`continuous` カメラスパン時間は `intermediateSum + segEndRaw.playerPreMoveMs + segEndRaw.playerMoveMs`。
    2. `evaluateTimelineFrame`（`activeSeg.slideIndex >= 1`）の 3 フェーズ分岐：
       - Phase 1（`elapsedInSeg < activeSeg.playerPreMoveMs`）: `interpolateSlide(slideA, slideB, 0)` を返し、`slideIndex: activeSeg.slideIndex - 1`, `nextSlideIndex: activeSeg.slideIndex`, `progress: 0`, `easedProgress: 0`, `isPaused: false`, `isPreMove: true`, `transitionSourceSlide: slideA`, `transitionTargetSlide: slideB`。
       - Phase 2（`elapsedInSeg < activeSeg.playerPreMoveMs + activeSeg.playerMoveMs`）: `moveElapsed = elapsedInSeg - activeSeg.playerPreMoveMs`、`rawT = activeSeg.playerMoveMs > 0 ? Math.min(1, Math.max(0, moveElapsed / activeSeg.playerMoveMs)) : 1`、`isPaused: false`, `isPreMove: false`。
       - Phase 3（`elapsedInSeg >= activeSeg.playerPreMoveMs + activeSeg.playerMoveMs`）: 従来通り `activeSlide` で静止、`progress: 1`, `easedProgress: 1`, `isPaused: true`, `isPreMove: false`。
    3. `isPauseFrame`（`tactical-frame-effects.ts`）: `seg.playerPauseMs > 0 && timeMs - seg.startTimeMs >= seg.playerPreMoveMs + seg.playerMoveMs` に更新。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/timeline-evaluator.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `preMoveMs = 600, transitionDurationMs = 1000, pauseMs = 500` の 2 スライド構成（slide0 pauseMs=500）:
      - `resolveEffectiveSlideSegments`: `seg[1].playerPreMoveMs === 600`, `effectiveDurationMs === 2100`, `cameraSpanDurationMs === 1600`。
      - `t = 500ms`〜`1099ms`（予告中）: `isPreMove === true`, `isPaused === false`, `progress === 0`, 選手座標が始点 `slide0` に完全一致。
      - `t = 1600ms`（移動中間 `moveElapsed = 500ms`）: `isPreMove === false`, `isPaused === false`, `progress === 0.5`、選手座標が中間点。
      - `t = 2100ms`（余韻開始）: `isPreMove === false`, `isPaused === true`, `progress === 1`、選手座標が終点 `slide1`。
    - `preMoveMs` 省略・`0` の既存テストが全件そのまま通過すること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/engine/slide-timing.ts src/lib/tactical/engine/timeline-evaluator.ts src/lib/tactical/export/tactical-frame-effects.ts src/lib/tactical/__tests__/timeline-evaluator.test.ts`

### Phase 3: パッチスキーマ ＆ ビート展開・静止画プレビュー時刻対応
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (L84-L183)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` (expandBeatsToScenes, computeBeatPreviewFrames L245-L352)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  ```ts
  // patch-schema.ts 追加フィールド
  // Ai25DArrowPatchSchema:
  flowDash: z.boolean().optional(),
  flowDashSpeedPxPerSec: z.number().finite().positive().max(400).optional(),
  hideOnMoveStart: z.boolean().optional(),
  // Ai25DBeatPatchSchema:
  preMoveMs: z.number().finite().min(0).max(10000).optional(),
  motionTrail: MotionTrailModeSchema.optional(),
  motionTrailFadeAfterMove: z.boolean().optional(),
  // Ai25DSlidePatchSchema / Ai25DPatchSchema:
  motionTrail: MotionTrailModeSchema.optional(),
  motionTrailFadeAfterMove: z.boolean().optional(),
  ```
  - 振る舞い仕様・境界条件:
    1. `expandBeatsToScenes`: `beat.mode === 'move'` かつ `beat.preMoveMs !== undefined && beat.preMoveMs > 0` のとき `cloned.preMoveMs = beat.preMoveMs` を設定する（`beat.mode === 'hold'` や未指定・`0` では設定しない）。
    2. `computeBeatPreviewFrames`: `baseSampleMs` を `seg.playerPauseMs > 0 ? seg.startTimeMs + seg.playerPreMoveMs + seg.playerMoveMs + seg.playerPauseMs * 0.5 : seg.startTimeMs + seg.effectiveDurationMs * 0.5` とし、予告＋移動完了後の余韻中央を静止画プレビュー対象にする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `expandBeatsToScenes`: `mode: 'move', preMoveMs: 550` が展開先シーンの `preMoveMs: 550` に転写され、`mode: 'hold'` や省略時は未設定になること。
    - `computeBeatPreviewFrames`: `preMoveMs: 600, transitionDurationMs: 1000, pauseMs: 800` のビートのサンプル時刻が余韻中央（`startTimeMs + 600 + 1000 + 400` 付近）になること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/ai-director/deterministic-layout.ts video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`

### Phase 4: `apply-and-validate.ts` でのカメラ先行遷移・矢印寿命制御・`motionTrail` 反映
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (buildBeatCameraKeyframes L282-L357, slideOverrides and arrowTimings L905-L1085)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `buildBeatCameraKeyframes`: `moveEndSec = (seg.startTimeMs + seg.playerPreMoveMs + seg.playerMoveMs) / 1000` に更新し、`preMoveMs > 0` のときカメラが予告開始 `startSec` から移動終了 `moveEndSec` にかけて先行遷移するキーフレームを生成する。
    2. `motionTrail` / `motionTrailFadeAfterMove`: トップレベル指定は `nextOverlayOverrides` へ、ビート/スライド単位指定は `nextOverlayOverrides.slideOverrides[sceneId]` へ転写する。
    3. `hasAnyArrowTimingFlags`: `drawWithMotion === true || hideAfterMove === true || flowDash === true || hideOnMoveStart === true` を判定対象に含める。
    4. `arrowTimings[arrow.id]` 生成（`explicitArrowTimings?.[arrow.id]` 未指定時、`preMoveSec = seg.playerPreMoveMs / 1000`, `moveStartSec = segStartSec + preMoveSec`, `moveEndSec = moveStartSec + moveSec`）:
       - `hideOnMoveStart === true && preMoveSec > 0`: `startSec = segStartSec`, `endSec = Math.min(segEndSec, moveStartSec + 0.15)`, `drawDurationSec = Math.min(0.15, Math.max(0.05, preMoveSec * 0.3))`, `fadeInSec = 0.15`, `fadeOutSec = 0.15`, `hideOnMoveStart = true`。
       - `hideOnMoveStart === true && preMoveSec === 0`: `hideOnMoveStart` を無視し、`endSec = segEndSec` として安全に通常描画する。
       - `drawWithMotion === true`（`hideOnMoveStart` 非有効時）: `startSec = moveStartSec`, `drawDurationSec = moveSec > 0 ? moveSec : 0.4`。
       - `hideAfterMove === true`（`hideOnMoveStart` 非有効時）: `endSec = Math.min(segEndSec, moveEndSec + 0.3)`。
       - `flowDash === true`: `flowDash: true` と任意の `flowDashSpeedPxPerSec` を付与し、`drawDurationSec` 未確定なら `0.15` を設定する（`hold` ビートでも全長がすぐ現れて流動し続ける）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `preMoveMs: 600` + `arrows: [{ flowDash: true, flowDashSpeedPxPerSec: 60, hideOnMoveStart: true }]` のパッチ適用結果:
      - `arrowTimings[id]` が `startSec === segStartSec`, `endSec === moveStartSec + 0.15`, `fadeOutSec === 0.15`, `flowDash === true`, `flowDashSpeedPxPerSec === 60`, `hideOnMoveStart === true` になること。
      - `camera` キーフレームが `startSec` から `moveEndSec`（`preMoveMs + transitionDurationMs` 後）へ遷移すること。
    - `preMoveMs: 0`（または `hold` ビート）で `hideOnMoveStart: true` を指定しても `endSec === segEndSec` へ安全フォールバックすること。
    - トップレベルおよびビート単位の `motionTrail` / `motionTrailFadeAfterMove` が `overlayOverrides` / `slideOverrides` へ正しく反映され、既存の v2.2 パッチがそのまま通ること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
