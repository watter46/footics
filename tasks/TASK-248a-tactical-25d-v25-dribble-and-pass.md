# TASK-248a: 2.5D 戦術動画レンダラー v2.5（Task A: ドリブル矢先修正 ＋ 浮き球パス 2 段階演出・軌道同期）

- **Status**: `DONE`
- **Commit**: `feat(video-studio): fix dribble arrowhead alignment and add two-stage pass animation with ball-center loft sync`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
  - Wave 3: Phase 4 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/components): -r \* 0\.6 - ball\.loftHeightPx`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `Ai25DArrowPatchSchema` への追加フィールド（`drawInPreMove`, `drawDurationMs`）はすべて `.optional()` とし、既存 `beats-patch.json` の後方互換を維持する。
  2. `projection.ts`・Share API・`syntax` 契約 CLI 4 本のシグネチャおよび既存 `flowDash` + `hideOnMoveStart`（非 `pass` 矢印）の動作を壊さない。
  3. すべてのプロダクションファイルは 300 行以内（`MAX_FILE_LINES = 300`）を厳守する。新規パッケージ追加は禁止。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. ドリブル矢先（`headX`, `headY`, `headAngleDeg`）は波適用前の基準ポリライン `trimmed` の末尾 2 点から算出する。波位相は始点からの累積弧長 `acc` 基準で固定し、始点・先端は固定距離（`1.8` pitch units、短線分時は割合クランプ）の smoothstep テーパーで 0 へ落とす。
  2. 浮き球アーチとボール球体の縦オフセットは単一関数 `computeBallCenterOffsetY(depthScale, sizeScale, uiScale)`（`= 8.0 * depthScale * sizeScale * uiScale * 0.6`）へ統合し、`projLoft` と `renderBall25D` の双方で共用する（二重計算を廃止）。
  3. パス 2 段階演出（`hideOnMoveStart: true` かつ `preMoveSec > 0`、`kind === 'pass'` は既定 `drawInPreMove = true`）では、`preMove` 前半 65%（または `drawDurationMs` を `preMoveSec * 0.9` 上限で自動スケール）で伸長し、`move` 開始と同時に `0.18s` でフェードアウトする。このとき `isSyncTx` を強制無効化し、フェードアウト中に縮み戻らないようにする。
  4. 同時描画モード（`isSync` かつ `hideOnMoveStart !== true`）では、`preMoveMs > 0` の待機中に先行伸長させず、`startSec + preMoveSec` から `easedProgress` と完全同期させる。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx`
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

## 2. Implementation Phases

### Phase 1: ドリブル波線矢印の矢先角・位相固定修正
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/geometry/polyline-utils.ts` (applyDribbleWave, L175-L214)
  - `[MODIFY]` `video-studio/src/tactical-25d/geometry/arrow-and-mark-geometry.ts` (buildArrowPath25D, L136-L198)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts` (dribble 進行度別矢先角・位相テスト追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/geometry.ts`
- **Contract**:
  ```ts
  // polyline-utils.ts
  export function applyDribbleWave(
    points: readonly PitchLocalPoint[],
  ): PitchLocalPoint[];
  // テーパー定数: DRIBBLE_START_TAPER_LEN = 1.8, DRIBBLE_END_TAPER_LEN = 1.8
  // smoothstep(t) = c * c * (3 - 2 * c), c = clamp(t, 0, 1)
  // startTaperLen = Math.min(DRIBBLE_START_TAPER_LEN, total * 0.25)
  // endTaperLen   = Math.min(DRIBBLE_END_TAPER_LEN, total * 0.3)
  // taper = smoothstep(acc / startTaperLen) * smoothstep((total - acc) / endTaperLen)
  ```
  - 振る舞い仕様・境界条件:
    1. `applyDribbleWave` の波位相は始点からの累積弧長 `acc` のみで決まり（`Math.sin((acc / DRIBBLE_WAVELENGTH) * Math.PI * 2)`）、`total` に依存する位相変化を起こさない。
    2. 始点・先端（矢先接続部 `1.8` pitch units）は smoothstep で振幅を滑らかに `0` へ収束させ、先頭点・末尾点は基準ポリライン上に一致する。
    3. `buildArrowPath25D` は `headX` / `headY` / `headAngleDeg` を波適用前の `trimmed` の末尾 2 点（`trimmed[trimmed.length - 1]`, `trimmed[Math.max(0, trimmed.length - 2)]`）から算出し、`d` のみに `finalPoints` を用いる。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`（純粋関数 I/O、内部 `vi.mock` 禁止）:
    - `case 7 (dribble head angle)`: 直線経路（`{ x: 10, y: 80 } -> { x: 70, y: 20 }`）および曲線経路（`curveType: 'curved'`）に対し `arrowType: 'dribble'` で `progress = 0.25 / 0.5 / 0.75 / 1.0` を評価し、全進捗で `headAngleDeg` が同一経路の `arrowType: 'pass'`（波なし基準角）と `±2°` 以内、かつ末尾点の波オフセットが `0`（`headX / headY` が `d` の最終点と一致）であること。
    - `case 8 (dribble phase stability)`: 同一経路で `progress = 0.5` と `progress = 1.0` の前半区間（先端テーパー手前）の法線方向オフセットが一致し、伸長中に波位相がずれないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/geometry/polyline-utils.ts video-studio/src/tactical-25d/geometry/arrow-and-mark-geometry.ts video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`

### Phase 2: パス 2 段階演出スキーマとタイミング展開
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DArrowPatchSchema, L85-L103)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-slide-applier.ts` (buildArrowTimings, L189-L254)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (hasAnyArrowTimingFlags, L135-L143)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/arrow-timings-v25.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  // Ai25DArrowPatchSchema に追加（すべて .optional()）
  drawInPreMove: z.boolean().optional(),
  drawDurationMs: z.number().finite().positive().max(10000).optional(),
  ```
  - 振る舞い仕様・境界条件:
    1. `apply-and-validate.ts` の `hasAnyArrowTimingFlags` および `buildArrowTimings` のスキップ判定に `arrow.drawInPreMove !== undefined || arrow.drawDurationMs !== undefined` を含める。
    2. `buildArrowTimings` で `useHide = arrow.hideOnMoveStart === true && preMoveSec > 0`、`usePreMoveDraw = preMoveSec > 0 && (arrow.drawInPreMove === true || (arrow.kind === 'pass' && useHide && arrow.drawInPreMove !== false))` とする。
    3. `useHide && usePreMoveDraw`（パス 2 段階演出）時: `startSec = segStartSec`、`fadeOutSec = 0.18`、`endSec = Math.min(segEndSec, moveStartSec + 0.18)`、`drawDurationSec = arrow.drawDurationMs !== undefined ? Math.min(preMoveSec * 0.9, arrow.drawDurationMs / 1000) : preMoveSec * 0.65`、`fadeInSec = Math.min(0.12, Math.max(0.04, drawDurationSec * 0.25))`、`hideOnMoveStart: true`。
    4. `useHide && !usePreMoveDraw`（既存 `move` + `flowDash` + `hideOnMoveStart` 等）は既存挙動（`drawDurationSec = Math.min(0.15, Math.max(0.05, preMoveSec * 0.3))`, `fadeInSec: 0.15`, `fadeOutSec: 0.15`）を維持する。
    5. `!useHide` かつ `arrow.drawDurationMs !== undefined` のとき、`drawDurationSec = arrow.drawInPreMove === true && preMoveSec > 0 ? Math.min(preMoveSec * 0.9, arrow.drawDurationMs / 1000) : arrow.drawDurationMs / 1000` とする。
    6. `patch-slide-applier.ts` および `apply-and-validate.ts` は 300 行以内を維持すること。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/arrow-timings-v25.test.ts`（純粋関数 I/O、`applyAndValidateAi25DPatch` 実呼び出し）:
    - `case 1`: `kind: 'pass'`, `hideOnMoveStart: true`, `preMoveMs: 600`（`drawInPreMove` 省略）➔ `startSec === segStartSec`, `drawDurationSec ≈ 0.39`（65%）, `endSec ≈ moveStartSec + 0.18`, `fadeOutSec === 0.18`, `hideOnMoveStart === true`。
    - `case 2`: 上記に `drawDurationMs: 1200` 指定 ➔ `preMoveSec * 0.9`（`0.54s`）へ自動スケールされること。
    - `case 3`: `kind: 'pass'`, `hideOnMoveStart: true`, `drawInPreMove: false` ➔ 短縮高速描画（`<= 0.15s`）となること。
    - `case 4`: 既存パッチ（新規フィールド未指定）がエラーなく後方互換で通ること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/ai-director/patch-slide-applier.ts video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/arrow-timings-v25.test.ts`

### Phase 3: 浮き球パス軌道・ボール中心高さ整合と 2 段階/同時描画分離
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/resolve-arrows-loft.ts` (computeBallCenterOffsetY / projLoft / buildLoftedArrow25D)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/resolve-arrows.ts` (resolveArrows25D, L92-L229)
  - `[MODIFY]` `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx` (renderBall25D, L84-L100)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/__tests__/resolve-arrows.test.ts` (2段階演出・同時描画同期テスト追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/layout/badge-layout-types.ts` (BALL_BASE_RADIUS = 8.0)
  - `video-studio/src/tactical-25d/timeline/resolve-players-and-ball.ts`
- **Contract**:
  ```ts
  // resolve-arrows-loft.ts
  export const BALL_CENTER_Y_RATIO = 0.6;
  export function computeBallCenterOffsetY(
    depthScale: number,
    sizeScale: number,
    uiScale: number,
  ): number; // 8.0 * depthScale * sizeScale * uiScale * 0.6

  // BuildLoftedArrowParams に追加
  readonly hideOnMoveStart?: boolean;
  readonly ballSizeScale?: number;
  ```
  - 振る舞い仕様・境界条件:
    1. `renderBall25D` は `const ballCy = -computeBallCenterOffsetY(ball.depthScale, ball.sizeScale, uiScale) - ball.loftHeightPx;` を使い、旧式 `-r * 0.6 - ball.loftHeightPx` を削除する。
    2. `projLoft` は `y: p.sy - computeBallCenterOffsetY(p.depthScale, ballSizeScale, lay.uiScale) - computeLoftHeightPx(t, dist, p.depthScale, lay.uiScale).loftHeightPx` とし、浮き球アーチ全区間（始点・滞空中・着地点）をボール球体中心高さと一致させる。
    3. `resolveArrows25D` で `isPreMoveHide = ov?.hideOnMoveStart === true` とし:
       - `isSyncTx = isSync && !isPreMoveHide && !isPaused && !isPreMove && nextSlideIndex === e.firstSlideIndex`（2 段階演出モードでは `move` 開始後のフェードアウト中に `isSyncTx` へ切り替えない）。
       - 同時描画モード（`isSync && !isPreMoveHide`）かつ `e.preMoveSec > 0` の場合、デフォルト `startSec` を `e.startSec + e.preMoveSec` とし、`timeSec < startSec` では先行伸長させずスキップする。
       - `isPreMoveHide && e.preMoveSec > 0` のとき、`dur = Math.min(e.preMoveSec * 0.9, ov?.drawDurationSec ?? e.preMoveSec * 0.65)` として地上パス・浮き球パスともに `preMoveMs` 内に収まるよう自動スケールする。
    4. `buildLoftedArrow25D` で `isSync && bSrc && bDst` のとき:
       - `hideOnMoveStart === true` なら `cpProg = clamp01(progress); endT = cpProg;`（`preMove` で `0→1` へ伸長完了後、フェードアウト中も `1` を維持）。
       - `hideOnMoveStart !== true` なら `isSyncTx` 時に `cpProg = endT = clamp01(easedProgress)`、`isPaused || timeSec >= settleSec` 時に `cpProg = 1`・`endT = bDist > 4 ? Math.max(0.92, 1 - 1.5 / bDist) : 1`、それ以外（未開始 `preMove` 等）は `return null`。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/timeline/__tests__/resolve-arrows.test.ts`（純粋関数 I/O）:
    - `case 1 (2-stage lofted pass)`: `preMoveMs = 600` + `hideOnMoveStart: true` の浮き球パスで、`preMove` 前半（`+0.15s`）に `0 < progress < 1`、`preMove` 終盤（`+0.50s`）に `progress === 1`、`move` 開始直後（`+0.68s`）は `progress === 1` のまま減衰（`0 < opacity < 1`、縮み戻りなし）、フェード終了後（`+0.85s`）は非表示であること。
    - `case 2 (sync lofted pass with preMoveMs)`: `preMoveMs = 600` + `hideOnMoveStart` なしの浮き球パスで、`preMove` 中は描画されず、`move` 中（`easedProgress = 0.25 / 0.5 / 0.75`）に `headX`・`headY` がボール中心座標（`ballScreenY - computeBallCenterOffsetY(...) - loftHeightPx`）と `<= 0.5px` で一致すること。
    - `case 3 (ground pass drawDurationSec clamp)`: `hideOnMoveStart: true` + `preMoveMs = 500` + 過大 `drawDurationSec: 2.0` の地上パスが `preMove` 終了前に `progress === 1` 到達すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline/resolve-arrows-loft.ts video-studio/src/tactical-25d/timeline/resolve-arrows.ts video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx video-studio/src/tactical-25d/timeline/__tests__/resolve-arrows.test.ts`

### Phase 4: 統合タイムラインテストのボール中心高さ新基準更新と E2E 検証追加
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts` (L883-L922 / L1227-L1341 更新 + v2.5 浮き球テスト追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline/resolve-arrows-loft.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. L883-L922（着地時テスト）および L1227-L1341（同時描画同期テスト）の期待 `headY` を、ボール中心高さ基準（`groundProj.sy - computeBallCenterOffsetY(...)` / `ball.screenY - computeBallCenterOffsetY(...) - ball.loftHeightPx`）へ更新する。
    2. `evaluate25DFrame` 通しで `preMoveMs: 600` 浮き球 2 段階演出（`hideOnMoveStart: true`）が `preMove` で伸び切り、`move` 開始後に消去されボールのみ飛ぶことを検証するテストを追加する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O）:
    - `case 1`: 同時描画モードで `t = 0.25 / 0.5 / 0.75` の `lofted.headX`・`lofted.headY` がボール中心描画座標（`ball.screenX`, `ball.screenY - computeBallCenterOffsetY(ball.depthScale, ball.sizeScale, frame.layout.uiScale) - ball.loftHeightPx`）と `<= 0.5px` 一致。
    - `case 2`: `preMoveMs: 600` + `hideOnMoveStart: true` で `preMove` 中に伸び切り、`move` 開始 0.25s 後には `loftedArrows` 空かつボールのみ飛行中であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
