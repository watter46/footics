# TASK-230a: 2.5D タイムライン 1 ビートずれ修正 ＆ コールアウト文字サイズ大幅拡大 (P0)

- **Status**: `DONE`
- **Commit**: `fix(tactical-25d): unify slide beat timeline and scale up 4:5 callout cards`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 4 (parallel)
  - Wave 2: Phase 2, Phase 3, Phase 5 (parallel after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d): __end_hold`
  - `rg(video-studio/src/tactical-25d/CalloutCards25D.tsx): CALLOUT_CARD_FONT_SIZE = 13`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `slides[0..N-1]` 全スライドについて単一の時間区間モデル（Single Source of Truth）を適用し、選手・ボール補間、2.5D オーバーレイ表示、`computeBeatPreviewFrames`、Web ボード再生のすべてが同一区間を参照すること。
  2. 新旧タイムラインのフォールバック分岐やダミーの終端スライド（`__end_hold`）を残さないこと。
  3. 4:5（1080×1350, `uiScale ≈ 1.0547`）基準でコールアウト本文が 24〜28px 相当に拡大され、画面外見切れ・選手ピン被りを防ぐこと。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **統一タイムライン規約 (`resolveEffectiveSlideSegments`)**:
     - `i = 0`（先頭スライド/ビート）: `playerMoveMs = 0`, `playerPauseMs = Math.max(0, slides[0].pauseMs ?? 500)`。区間 `[0, effectiveDurationMs]`。
     - `i = 1..N-1`（後続スライド/ビート）: `playerMoveMs = Math.max(0, slides[i].transitionDurationMs ?? 1000)`（`hold` ビート向けに `0` 許容）、`playerPauseMs = Math.max(0, slides[i].pauseMs ?? 500)`。`slides[i - 1] -> slides[i]` への移動（`playerMoveMs`）の後に `slides[i]` で静止（`playerPauseMs`）。
     - `slides.length === 0` のとき空配列。`slides.length === 1` のとき `slideIndex: 0` の 1 要素を返す。
  2. **コールアウト寸法定数の単一化**: `video-studio/src/tactical-25d/callout-metrics.ts` に拡大後定数とサイズ推定関数を集約し、`CalloutCards25D.tsx`・`ProjectedOverlay25D.tsx`・`deterministic-layout.ts` が共有する。
  3. **代表プレビューフレーム抽出**: 各ビート `i` の静止保持区間の中央 `seg.startTimeMs + seg.playerMoveMs + seg.playerPauseMs * 0.5` を基準とし、コールアウトフェードイン（`280ms`）完了後かつフェードアウト前となるよう `[seg.startTimeMs + Math.min(280, seg.effectiveDurationMs * 0.4), seg.startTimeMs + seg.effectiveDurationMs - 1]` へクランプする。
- **Consumers (同期更新対象)**:
  - `src/lib/tactical/engine/slide-timing.ts`
  - `src/lib/tactical/engine/timeline-evaluator.ts`
  - `src/features/tactical-unified/hooks/tactical-playback-controls.ts`
  - `src/lib/tactical/export/tactical-frame-effects.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`

## 2. Implementation Phases

### Phase 1: 単一タイムライン基盤の統一（`slide-timing` & `timeline-evaluator`）
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (DomainSlideSchema, L120-L145)
  - `[MODIFY]` `src/lib/tactical/engine/slide-timing.ts` (resolveEffectiveSlideSegments / calculateUnifiedTotalDuration / resolvePlaybackDurationMs, L35-L163)
  - `[MODIFY]` `src/lib/tactical/engine/timeline-evaluator.ts` (evaluateTimelineFrame, L139-L298)
  - `[MODIFY]` `src/lib/tactical/__tests__/timeline-evaluator.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-interpolator.ts`
- **Contract**:
  ```ts
  // DomainSlideSchema: transitionDurationMs を min(0) 許容へ変更
  // resolveEffectiveSlideSegments(slides): EffectiveSlideSegment[]
  //   i = 0: slideIndex = 0, startTimeMs = 0, playerMoveMs = 0, playerPauseMs = Math.max(0, slides[0].pauseMs ?? 500)
  //   i >= 1: slideIndex = i, playerMoveMs = Math.max(0, slides[i].transitionDurationMs ?? 1000), playerPauseMs = Math.max(0, slides[i].pauseMs ?? 500)
  // evaluateTimelineFrame(phase, timeMs): EvaluatedTimelineFrame
  //   resolveEffectiveSlideSegments(phase.slides) を直接参照し、
  //   elapsedInSeg < seg.playerMoveMs (i >= 1) で slide[i-1] -> slide[i] 補間、
  //   elapsedInSeg >= seg.playerMoveMs (または i === 0) で slide[i] 静止を返す。
  ```
  - 振る舞い仕様・境界条件:
    1. `slides.length === 1` でも `resolveEffectiveSlideSegments` は 1 要素（`slideIndex: 0, playerMoveMs: 0, playerPauseMs`）を返し、`calculateUnifiedTotalDuration` は全要素の `effectiveDurationMs` 合計を返す。
    2. `evaluateTimelineFrame` で `i = 0` 区間中は `slideIndex = 0, nextSlideIndex = 0, progress = 1, easedProgress = 1, isPaused = true, slide = slides[0]`。
    3. `i >= 1` の移動区間中（`elapsedInSeg < seg.playerMoveMs`）は `slideIndex = i - 1, nextSlideIndex = i, progress = elapsedInSeg / seg.playerMoveMs, isPaused = false, transitionSourceSlide = slides[i - 1], transitionTargetSlide = slides[i]` とし、`applyEasing(progress, slides[i].easing ?? 'linear')` で `interpolateSlide(slides[i - 1], slides[i], ease)` を評価する。
    4. `i >= 1` の静止区間中（`elapsedInSeg >= seg.playerMoveMs`）および `timeMs >= totalDurationMs` は `slideIndex = i, nextSlideIndex = i, progress = 1, easedProgress = 1, isPaused = true, slide = slides[i]` を返す。
    5. `cameraMode: 'continuous' | 'slow'` のカメラ拡張ロジックは `i >= 1` に対して既存通り適用する（`i = 0` は常に単独スパン）。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/timeline-evaluator.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `slide0 (pause=500ms), slide1 (transition=1000ms, pause=600ms)`:
      - `resolveEffectiveSlideSegments` が 2 要素（`[0..500]` と `[500..2100]`）を返し、`calculateUnifiedTotalDuration === 2100`。
      - `timeMs = 250` ➔ `slide0` 静止（`p1.x === 20`, `isPaused === true`）。
      - `timeMs = 1000`（`500 + 500`）➔ 進捗 `0.5`（`p1.x === 50`, `isPaused === false`）。
      - `timeMs = 1800`（`500 + 1000 + 300`）➔ `slide1` 静止（`p1.x === 80`, `isPaused === true`, `slideIndex === 1`）。
    - `hold` ビート（`transitionDurationMs = 0, pauseMs = 1800`）が `0ms` 移動として扱われ `100ms` へ強制丸めされないこと。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts src/lib/tactical/engine/slide-timing.ts src/lib/tactical/engine/timeline-evaluator.ts src/lib/tactical/__tests__/timeline-evaluator.test.ts`

### Phase 2: Web ボード側タイムライン Consumers の同期更新
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/hooks/tactical-playback-controls.ts` (getSlideSnapTime, L12-L30)
  - `[MODIFY]` `src/lib/tactical/export/tactical-frame-effects.ts` (isPauseFrame / computeFrameEffects, L88-L165)
  - `[MODIFY]` `src/features/tactical-unified/__tests__/tactical-animation.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `getSlideSnapTime(slides, targetIndex)`: `targetIndex <= 0` は `0`。`targetIndex >= 1` は `segments.find((s) => s.slideIndex === clampedIndex)` を参照し、`destSegment.startTimeMs + moveDurationInSeg` を返す（`segments[clampedIndex - 1]` 依存を廃止）。
    2. `computeFrameEffects`: `activeSlide = slides[seg.slideIndex] ?? slides[0]` へ修正（旧 `seg.slideIndex - 1` オフバイワンを除去）。
    3. `isPauseFrame`: `slideIndex === 0`（`playerMoveMs === 0, playerPauseMs > 0`）も含め、`seg.playerPauseMs > 0 && timeMs - seg.startTimeMs >= seg.playerMoveMs` で正しく静止判定する。
    4. 既存テスト `tactical-animation.test.ts` の期待時刻を単一タイムライン規約に合わせて更新する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/__tests__/tactical-animation.test.ts`（内部 `vi.mock` 禁止）:
    - `getSlideSnapTime`: `slide0 (pause=500), slide1 (move=1000, pause=500)` で `targetIndex=0 ➔ 0`, `targetIndex=1 ➔ 1500`。
    - `isPauseFrame`: `timeMs = 200`（slide0 静止中）➔ `true`, `timeMs = 900`（slide1 移動中）➔ `false`, `timeMs = 1600`（slide1 静止中）➔ `true`。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/hooks/tactical-playback-controls.ts src/lib/tactical/export/tactical-frame-effects.ts src/features/tactical-unified/__tests__/tactical-animation.test.ts`

### Phase 3: 2.5D タイムラインの `buildSlideSpans` 1 対 1 整合
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (buildSlideSpans, L199-L250)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `buildSlideSpans(slides, totalSec)` は `resolveEffectiveSlideSegments(slides)` の各 `seg` について、`slides[seg.slideIndex]` をそのまま 1 対 1 で `SlideSpan` へ変換する（`startSec = seg.startTimeMs / 1000`, `endSec = Math.min(totalSec, (seg.startTimeMs + seg.effectiveDurationMs) / 1000)`, `transitionSec = seg.playerMoveMs / 1000`）。
    2. 末尾スライドが `totalSec` より短い場合のみ最終スパンの `endSec` を `totalSec` へ揃える。旧来の `i = 0..N-2` へ `segs[i]` をずらし割り当てする処理を削除する。
    3. 矢印の描画開始遅延 `delaySec` は `seg.playerMoveMs === 0` の静止ビートでも即座に描画完了し、保持中央で `opacity === 1, progress === 1` になること。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O）:
    - 3 ビート（`beat-0a` hold 1800ms, `beat-1a` move 1000ms + pause 1400ms, `beat-2a` move 800ms + pause 1600ms）で各ビートのコールアウト・矢印・ゾーン ID を別々に設定し、各ビート保持中央時刻で評価したとき、それぞれの `beatId` に属するコールアウト・矢印・ゾーンのみが `opacity === 1` で表示され、1 ビートずれがゼロであること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 4: 4:5 最適化コールアウト寸法モジュール ＆ 拡大描画
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/callout-metrics.ts` (~70 lines)
  - `[MODIFY]` `video-studio/src/tactical-25d/CalloutCards25D.tsx` (L1-L96)
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (callout leader & anchor rendering, L190-L236)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/callout-metrics.test.ts` (~60 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/geometry.ts`
- **Contract**:
  ```ts
  export const CALLOUT_CARD_FONT_SIZE = 25;       // 4:5 (uiScale=1.0547) で ~26.4px
  export const CALLOUT_CARD_LINE_HEIGHT = 34;
  export const CALLOUT_CARD_PADDING_X = 24;
  export const CALLOUT_CARD_PADDING_Y = 14;
  export const CALLOUT_CARD_BORDER_RADIUS = 14;
  export const CALLOUT_CARD_BORDER_WIDTH = 2;
  export const CALLOUT_LEADER_STROKE_WIDTH = 2.2;

  export interface EstimatedCalloutCardBox {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly halfWidthPx: number;
    readonly halfHeightPx: number;
  }

  export function computeCalloutCardHalfHeight(lineCount: number, uiScale: number): number;
  export function estimateCalloutCardBox(
    lines: readonly string[],
    uiScale: number,
    canvasWidth: number,
  ): EstimatedCalloutCardBox;
  ```
  - 振る舞い仕様・境界条件:
    1. `estimateCalloutCardBox`: 各行の視覚文字幅（全角 `1.0em` / 半角 `0.58em`）の最大値 × `CALLOUT_CARD_FONT_SIZE * uiScale` + `CALLOUT_CARD_PADDING_X * 2 * uiScale` + `CALLOUT_CARD_BORDER_WIDTH * 2 * uiScale` を算出し、`canvasWidth * 0.82` を上限としてクランプする。1 行 16 文字の日本語（4:5 1080px, `uiScale=1.0547`）で幅約 `475px〜680px`（画面幅 44〜78% の範囲）に収まる。
    2. `CalloutCards25D.tsx` は `./callout-metrics` の定数をすべて使用し、`maxWidth: '82%'`・拡大後の `boxShadow` を適用する。
    3. `ProjectedOverlay25D.tsx` のリーダー線幅を `CALLOUT_LEADER_STROKE_WIDTH * uiScale`、二重アンカー円半径を比例拡大し、`computeCalloutCardHalfHeight` を `./callout-metrics` から import する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/callout-metrics.test.ts`（純粋関数 I/O）:
    - 4:5（`width = 1080`, `uiScale = 1.0547`）で `CALLOUT_CARD_FONT_SIZE * uiScale` が `24` 以上 `28` 以下。
    - 16 文字の日本語 1 行で `estimateCalloutCardBox` の `widthPx / 1080` が `0.40`〜`0.78` の範囲、2 行で `heightPx` が 1 行より `CALLOUT_CARD_LINE_HEIGHT * uiScale` 大きいこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/callout-metrics.ts video-studio/src/tactical-25d/CalloutCards25D.tsx video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/__tests__/callout-metrics.test.ts`

### Phase 5: ビート展開のダミー廃止・プレビューフレーム整合・拡大カード衝突回避
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` (resolveCalloutScreenPosition / expandBeatsToScenes / computeBeatPreviewFrames, L175-L346)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/callout-metrics.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `expandBeatsToScenes`: 末尾のダミー `sentinel`（`__end_hold`）生成を削除し、`beats.length` と完全に一致する `scenes` 配列（長さ `N`）を返す。
    2. `computeBeatPreviewFrames`: `resolveEffectiveSlideSegments(meta.phase.slides)` から `entry.slideIndex`（`0..N-1` すべて必ず存在）を取得し、静止保持区間の中央 `seg.startTimeMs + seg.playerMoveMs + seg.playerPauseMs * 0.5` を算出。コールアウトフェードイン（`280ms`）完了後を保証するため `minAfterFadeIn = seg.startTimeMs + Math.min(280, seg.effectiveDurationMs * 0.4)` と `maxBeforeFadeOut = seg.startTimeMs + Math.max(0, seg.effectiveDurationMs - 120)` でクランプし、`beat-0a` でも `frame > 0`（完全表示フレーム）を出力する。
    3. `resolveCalloutScreenPosition`: `estimateCalloutCardBox(callout.lines, layout.uiScale, width)` を用いて、水平クランプ範囲を `[halfW / width + 0.04, 1 - halfW / width - 0.04]`、垂直クランプ範囲を `[halfH / height + 0.05, 1 - halfH / height - 0.08]` に動的設定し、拡大カードの画面見切れとターゲット選手との矩形重なり（`abs(sx - tx) < halfW/width + 0.05 && abs(sy - ty) < halfH/height + 0.07` 時は反対側へ退避）を回避する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`（純粋関数 I/O）:
    - 6 ビート入力で `expandBeatsToScenes` が長さ `6`（`__end_hold` なし）を返すこと。
    - `computeBeatPreviewFrames` で `beat-0a`（`slideIndex: 0, pauseMs: 1800`）の `timeSec` が `0.9` 秒付近（`frame > 0`、フェードイン後）になり、全 6 ビートの `timeSec` が単調増加かつ各自の `[startSec, endSec]` 静止区間内に入ること。
    - 4:5（1080×1350）で 16 文字コールアウトの自動配置結果が `screenX ± halfW/width` ともに `[0.03, 0.97]` に収まり見切れないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/deterministic-layout.ts video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`
