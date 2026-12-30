# TASK-234c: 2.5D 戦術動画 v2.3 P1（`flowDash` マーチングアンツ ＆ `motionTrail` ゴースト軌道描画）

- **Status**: `DONE`
- **Commit**: `feat(video-studio): render 2.5D flowDash marching-ants arrows and player motion trails`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential — `timeline-25d.ts` の公開型 `ResolvedArrow25D`, `ResolvedMotionTrail25D`, `Evaluated25DFrame` を確定)
  - Wave 2: Phase 2 (sequential after Wave 1 — `PitchSurface25D.tsx` 描画)
- **Negative Contracts**:
  - `rg(video-studio/src): @keyframes`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **Remotion 決定論レンダリング**: `flowDash` の破線アニメーションに CSS `@keyframes` を一切使用せず、`timeSec`（=`frame / fps`）から `strokeDashoffset` を純粋関数で決定論計算する。
  2. **描画レイヤー階層**: ゴースト軌道（`motionTrail`）は `PitchSurface25D.tsx`（ピッチ平面 SVG 層・選手アイコンより下層）に描画し、選手マーカーや名前バッジを一切遮蔽しない。矢じりは付けない。
  3. **移動経路の一致**: ゴースト軌道の曲線は `slide-interpolator.ts` と同じ `calculateBezierPoint`（`currPlayer.trajectory`）または線形補間を用いて `t = 0 ➔ trailProgress` をサンプリングし、選手位置と 1px もずれないこと。
  4. **完全後方互換**: `motionTrail` 未指定（既定 `'none'`）・`flowDash` 未指定（既定 `false`）時は従来と完全同一の描画出力になること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ピッチローカル座標系（`viewBox="0 0 100 100"`）での `flowDash` 定数**: `FLOW_DASH_LEN_PITCH = 1.6`, `FLOW_DASH_GAP_PITCH = 1.1`（周期 `2.7`、`10:7` 比率準拠）、`DEFAULT_FLOW_DASH_SPEED_PX = 48`。速度は `(speedPxPerSec * uiScale) / Math.max(1, pitchW / 100)` でピッチ単位/秒へ換算し、`dashOffset = -((Math.max(0, elapsedSec) * speedPitchUnitsPerSec) % cycle)` で根元➔矢先方向へ負シフトする。
  2. **ゴースト軌道の配色ルール（承認済み推奨案）**: 注目選手（`highlightedIds.has(p.id)`）は高視認ゴールド `#FDE047`（`BLUE_CHARCOAL_V2_PALETTE.arrowMove`）、注目外の移動選手はチーム強調色（`home`: `#60A5FA`、`away`: `#CBD5E1`、`neutral`: `#E2E8F0`）を使用する。
  3. **ゴースト軌道の余韻不透明度**: `motionTrailFadeAfterMove: false`（既定）時は移動完了後 `0.25s` かけて `1.0 ➔ 0.60` へ滑らかに落ち着かせて残置。`true` 時は移動後 `0.6s` で `1.0 ➔ 0.0` フェードアウト。
  4. **`preMoveMs` 中のバッジ・浮き球・軌跡連携**: `isPreMove === true` の間は選手静止のため `focusBadgeOpacity = 1`、浮き球パスは未発射（`progress = 0`）、ゴースト軌道は未生成とし、移動開始（`startSec + preMoveSec`）と同時に開始する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/PitchSurface25D.tsx`

## 2. Implementation Phases

### Phase 1: `timeline-25d.ts` での `preMoveMs`・`flowDash`・`hideOnMoveStart`・`motionTrail` 評価
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (L100-L286, L425-L540, L895-L1085, L1145-L1435)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-timing.ts`
  - `src/lib/tactical/engine/timeline-evaluator.ts`
  - `src/lib/tactical/engine/trajectory.ts`
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  ```ts
  export const FLOW_DASH_LEN_PITCH = 1.6;
  export const FLOW_DASH_GAP_PITCH = 1.1;
  export const DEFAULT_FLOW_DASH_SPEED_PX = 48;

  export function computeFlowDashOffset(
    elapsedSec: number,
    speedPxPerSec: number,
    pitchW: number,
    uiScale: number,
  ): number;

  export interface ResolvedMotionTrail25D {
    readonly id: string;
    readonly playerId: string;
    readonly team: 'home' | 'away' | 'neutral';
    readonly d: string;
    readonly startX: number;
    readonly startY: number;
    readonly endX: number;
    readonly endY: number;
    readonly color: string;
    readonly opacity: number;
  }

  // ResolvedArrow25D に追加:
  readonly dashOffset?: number;
  readonly flowDash?: boolean;

  // Evaluated25DFrame に追加:
  readonly motionTrails: readonly ResolvedMotionTrail25D[];
  ```
  - 振る舞い仕様・境界条件:
    1. **`SlideSpan` / `MergedItem` の `preMoveSec`**: `seg.playerPreMoveMs / 1000` を保持。`elapsedMoveSec = Math.max(0, timeSec - (activeSpan.startSec + activeSpan.preMoveSec))`、`elapsedPauseSec = Math.max(0, timeSec - (activeSpan.startSec + activeSpan.preMoveSec + activeSpan.transitionSec))`、`repTimeSec` も `preMoveSec` を加算して余韻中央を計算する。`timelineFrame.isPreMove === true` のときは `focusBadgeOpacity = 1`。
    2. **`computeFadeAlpha` の前後フェード分離**: `fadeInSec` と `fadeOutSec` を個別引数で受け取り（既定は同値）、矢印で `timingOverride?.fadeInSec ?? FADE_ARROW_SEC`・`timingOverride?.fadeOutSec ?? FADE_ARROW_SEC` を使用する。これにより `hideOnMoveStart` の `endSec = moveStartSec + 0.15, fadeOutSec = 0.15` が移動開始時に `opacity: 1 ➔ 0` へ厳密に `0.15s` でフェードアウトする。
    3. **`flowDash` 計算**: `timingOverride?.flowDash === true` の矢印は `dashArray = "${FLOW_DASH_LEN_PITCH} ${FLOW_DASH_GAP_PITCH}"`、`dashOffset = computeFlowDashOffset(timeSec - startSec, timingOverride.flowDashSpeedPxPerSec ?? DEFAULT_FLOW_DASH_SPEED_PX, layout.pitchW, layout.uiScale)`、`flowDash: true` を設定する（`hold` ビート中も `timeSec` 経過に伴い連続流動）。
    4. **`isBallSyncTransition` / `isAfterArrival`**: `isBallSyncTransition` に `!timelineFrame.isPreMove` 条件を追加、`isAfterArrival` の移動完了時刻を `entry.startSec + entry.preMoveSec + entry.transitionSec` に修正。
    5. **`motionTrails` 生成**:
       - `motionTrailMode = slideOverride?.motionTrail ?? overlayOverrides?.motionTrail ?? 'none'`、`fadeAfterMove = slideOverride?.motionTrailFadeAfterMove ?? overlayOverrides?.motionTrailFadeAfterMove ?? false`。
       - `motionTrailMode === 'none'` または `!activeSpan` または `activeSpan.slideIndex === 0` または `activeSpan.transitionSec <= 0` または `timelineFrame.isPreMove === true` なら空配列。
       - `prevSlide = phase.slides[activeSpan.slideIndex - 1]` と `currSlide = activeSpan.slide` 両方に存在する `area === 'pitch'` 選手（`teamVisibility` 通過）についてピッチ距離 `distPitch = Math.hypot(p1.x - p0.x, p1.y - p0.y)` を算出。`'focus'` は `highlightedIds.has(p.id) && distPitch >= 4.0`、`'moving'` は `distPitch >= 6.0` を選定。
       - `trailProgress = timelineFrame.isPaused ? 1 : timelineFrame.easedProgress`（`<= 0.01` 除外）。`steps = 20` で `t = 0 ➔ trailProgress` をサンプリングして SVG パス `M x0 y0 L ...` を構築（`currPlayer.trajectory && currPlayer.trajectory.type !== 'straight'` なら `calculateBezierPoint` ➔ `clampToScreenNorm` ➔ `screenNormToPitchLocal`）。
       - `opacity`: 移動中は `1`、余韻中は `fadeAfterMove ? Math.max(0, 1 - elapsedPauseSec / 0.6) : 1 - 0.4 * Math.min(1, elapsedPauseSec / 0.25)`（`<= 0` 除外）。
       - `color`: `highlightedIds.has(p.id) ? BLUE_CHARCOAL_V2_PALETTE.arrowMove : currPlayer.team === 'home' ? BLUE_CHARCOAL_V2_PALETTE.homePlayerStroke : currPlayer.team === 'away' ? '#CBD5E1' : '#E2E8F0'`。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `computeFlowDashOffset`: `elapsedSec = 0` で `0`、`elapsedSec = 0.2` ➔ `0.4` で負方向へ決定論的にシフトし、1 周期（`2.7`）で循環すること。
    - `flowDash` + `hideOnMoveStart` + `preMoveMs = 600`: 予告中（`t = startSec + 0.3`）は `opacity === 1` かつフレーム進行で `dashOffset` が負方向変化、`moveStartSec + 0.075` で `opacity ≈ 0.5`、`moveStartSec + 0.16` で矢印が消滅すること。
    - `hold` ビートでの `flowDash`: `transitionDurationMs = 0` の静止ビートでも `timeSec` 進行に伴い `dashOffset` が連続変化すること。
    - `motionTrail`:
      - `'none'` で空配列。
      - `'focus'` で `distPitch >= 4.0` の注目選手のみ生成され、`distPitch < 4.0` や非注目選手は除外されること。
      - `'moving'` で `distPitch >= 6.0` の全移動選手が生成され、注目選手は `#FDE047`、注目外ホーム選手は `#60A5FA` になること。
      - 移動中間（`easedProgress ≈ 0.5`）で `endX/endY` が中間位置、`pauseMs` 突入 `0.3s` 後（`fadeAfterMove: false`）に `opacity ≈ 0.60` で残置、`fadeAfterMove: true` の `0.65s` 後に消滅すること。
      - `preMoveMs` 中は `motionTrails` が空かつ `focusBadgeOpacity === 1` であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 2: `PitchSurface25D.tsx` マーチングアンツ描画 ＆ ゴースト軌道レイヤー描画
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/PitchSurface25D.tsx` (renderArrow L121-L159, defs L225-L295, Layer 7.5 L400-L421)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  ```tsx
  // <defs> 内に各 trail ごとの linearGradient を定義
  <linearGradient
    key={`motion-trail-grad-${trail.id}`}
    id={`motion-trail-grad-${trail.id}`}
    gradientUnits="userSpaceOnUse"
    x1={trail.startX}
    y1={trail.startY}
    x2={trail.endX}
    y2={trail.endY}
  >
    <stop offset="0%" stopColor={trail.color} stopOpacity={0} />
    <stop offset="55%" stopColor={trail.color} stopOpacity={0.35} />
    <stop offset="100%" stopColor={trail.color} stopOpacity={0.85} />
  </linearGradient>
  ```
  - 振る舞い仕様・境界条件:
    1. **`renderArrow`**: `<path>` に `strokeDashoffset={arrow.dashOffset}` を適用し、`<g>` に `data-flow-dash={arrow.flowDash ? 'true' : undefined}` を付与する。矢じり `<polygon>` には `strokeDashoffset` を付けず先端固定描画とし、`<g opacity={arrow.opacity}>` で一体フェードアウトさせる。
    2. **ゴースト軌道レイヤー（Layer 7.5: Man-marks 後・Arrows 前）**: `frameData.motionTrails` を描画。`<path key={trail.id} data-motion-trail={trail.playerId} d={trail.d} fill="none" stroke={`url(#motion-trail-grad-${trail.id})`} strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round" opacity={trail.opacity} />`（矢じりなし）。
    3. CSS `@keyframes` および非決定論タイマーは一切使用しない。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`（内部 `vi.mock` 禁止・純粋描画検証）:
    - `flowDash: true` 矢印を描画したとき、`<path>` の `stroke-dashoffset` が `frameData.arrows[0].dashOffset`（負数値）と一致し、`<polygon>` 矢じりが独立描画されていること。
    - 異なる 2 フレームの `frameData` で `stroke-dashoffset` が負方向へ決定論的に変化すること。
    - `motionTrails` を持つ `frameData` を描画したとき、`<linearGradient gradientUnits="userSpaceOnUse">`（stopOpacity `0` / `0.35` / `0.85`）と `data-motion-trail="<playerId>"` パスが出力され、矢じり `<polygon>` を持たないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/PitchSurface25D.tsx video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`
