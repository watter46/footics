# TASK-238: v2.4 `hold` ビートカメラ `ease-out` 遷移の発動修正と統合テスト復旧

- **Status**: `DONE`
- **Commit**: `fix(tactical): preserve 0ms transitionDurationMs in slide normalizer and repair v2.4 hold camera tests`
- **Execution Waves**:
  - Wave 1: Phase 1
  - Wave 2: Phase 2 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(src/lib/tactical/acl): Math\.max\(100,\s*Math\.min\(30000,\s*s\.transitionDurationMs\)\)`
  - `rg(video-studio/src/tactical-25d/ai-director/__tests__): pitchDeg:`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `DomainSlideSchema`（`src/lib/types/tactical/domain-hierarchy.ts:194`）は `transitionDurationMs: z.number().min(0).max(30000).default(1000)`、`resolveEffectiveSlideSegments`（`src/lib/tactical/engine/slide-timing.ts:65`）は `Math.max(0, slide.transitionDurationMs ?? 1000)` であり、下流の `timeline-evaluator.ts` / `tactical-frame-effects.ts` / `timeline-25d.ts` はすべて `playerMoveMs === 0` のゼロ除算ガード済みである。
  2. 既存の通常スライド（`transitionDurationMs >= 100`、省略時デフォルト `1000`）の動作は一切変化しない。
  3. 場当たり的な回避ロジック（`slide-normalizer.ts` の `100ms` クランプを残したまま `buildBeatCameraKeyframes` だけ回避する二重仕様）は禁止し、正規化層の下限を `0` に統一して総尺ズレ（+0.1s/hold beat）とカメラ遷移不発を同時に解消する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. `src/lib/tactical/acl/slide-normalizer.ts` L127-L130 の `transitionDurationMs` 正規化下限を `Math.max(100, ...)` から `Math.max(0, ...)` へ統一する（`typeof s.transitionDurationMs === 'number' && Number.isFinite(s.transitionDurationMs)` かつ上限 `30000`、非数値・未指定時は従来通り `1000`）。
  2. `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` L357 の `buildBeatCameraKeyframes` の分岐条件 `beat.mode === 'hold' && i > 0 && moveEndSec <= startSec + 1e-6` は、`normalizeSlide` の `0ms` 保持によって `hold`（`transitionDurationMs: 0` 省略・明示）で `moveEndSec === startSec` となるためそのまま発動する（`hold` でも明示的に `transitionDurationMs > 0` を指定したケースのみ通常移動扱い）。追加フォールバックは入れない。
  3. `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts` の既存 FAIL 7 件をすべて現行スキーマ・現行仕様へ整合させ、`bun test` で全件 PASS させる：
     - L435-L465（`expands 3 slides into 5 beats...`）: 現行 `expandBeatsToScenes` は `end_hold` センチネルを追加しないため、`scenes` 件数は `5` に更新し、旧センチネル検証（`scenes[5]`）を削除する。
     - L1341-L1471（`expands preMoveMs arrow timings...`）: `camera` の誤キー `pitchDeg` をスキーマ正規キー `tilt` に修正する（2 箇所）。
     - L1473-L1644（v2.4 追加 5 件）: `.strict()` スキーマに存在しない `version: 1` を全 6 箇所から除去し、さらに `transitionDurationMs: 0` 明示指定ケース（`2a` ➔ `2b`、途中の `startSec + 0.1` にキーフレームなし、`startSec + 0.4` に `easing: 'ease-out'`、終端 `endSec` が `+0.1s` 膨張せず一致）を実 `applyAndValidateAi25DPatch` 経由で検証する。
- **Consumers (同期更新対象)**:
  - `src/lib/tactical/acl/slide-normalizer.ts`
  - `src/lib/tactical/export/__tests__/share-payload.test.ts`
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`

## 2. Implementation Phases

### Phase 1: `slide-normalizer` の `transitionDurationMs: 0` 保持と回帰テスト追加
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/acl/slide-normalizer.ts` (`normalizeSlide`, L127-L130)
  - `[MODIFY]` `src/lib/tactical/export/__tests__/share-payload.test.ts` (L580-L610)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  ```ts
  // src/lib/tactical/acl/slide-normalizer.ts (normalizeSlide)
  // transitionDurationMs:
  //   typeof s.transitionDurationMs === 'number' && Number.isFinite(s.transitionDurationMs)
  //     ? Math.max(0, Math.min(30000, s.transitionDurationMs))
  //     : 1000
  ```
  - 振る舞い仕様・境界条件:
    1. `transitionDurationMs: 0` のスライドを `normalizeSlide` / `sharePayloadToNormalizedProject` に通したとき、`100` にクランプされず `0` のまま返る。
    2. 負数（例: `-50`）は `0` に、`30000` 超（例: `40000`）は `30000` にクランプされ、`undefined` / `NaN` / 非数値は既定 `1000` になる。
    3. `transitionDurationMs: 0, pauseMs: 1800` の 2 枚目スライドに対して `resolveEffectiveSlideSegments` を適用したとき、`playerMoveMs === 0` かつ `effectiveDurationMs === 1800`（総尺に `+100ms` 膨張しない）となる。
- **Concrete Test Cases**:
  - `src/lib/tactical/export/__tests__/share-payload.test.ts`（純粋関数 I/O テスト・内部 `vi.mock` 禁止）:
    - `case 1 (preserves transitionDurationMs: 0)`: `scenes[0]`（`transitionDurationMs: 0, pauseMs: 800`）と `scenes[1]`（`transitionDurationMs: 0, pauseMs: 1800`）を `sharePayloadToNormalizedProject` へ渡したとき、両スライドの `transitionDurationMs` が `0` であり、`resolveEffectiveSlideSegments(phase.slides)` の `segs[1]` が `startTimeMs: 800, playerMoveMs: 0, effectiveDurationMs: 1800` であること。
    - `case 2 (clamps negative to 0 and keeps default 1000 when omitted)`: `transitionDurationMs: -100` は `0`、省略時は `1000` に正規化されること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/acl/slide-normalizer.ts src/lib/tactical/export/__tests__/share-payload.test.ts`

### Phase 2: `apply-and-validate.test.ts` の実パイプライン統合検証追加と既存 FAIL 7 件の修正
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts` (L435-L465, L1380-L1646)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
- **Contract**:
  ```ts
  // applyAndValidateAi25DPatch(basePayload, patch) の実パイプライン契約（モックなし）:
  // hold ビート (transitionDurationMs 省略 または 0, i > 0, 前ビートとカメラ差 >= 閾値)
  //   -> seg.playerMoveMs === 0, moveEndSec === startSec
  //   -> overlayOverrides.camera に:
  //      1) startSec + 0.1 の不要キーフレームが存在しない
  //      2) Math.min(endSec, startSec + (cameraTransitionMs ?? 400) / 1000) に easing: 'ease-out' キーフレームが存在する
  //      3) endSec (= startSec + pauseMs / 1000, +0.1s 膨張なし) に終端キーフレームが存在する
  ```
  - 振る舞い仕様・境界条件:
    1. L435-L465 の `beats` 展開テストを現行仕様（センチネルなし・`scenes` 長 `5`）に整合させ、テスト名から `with end sentinel` を除去する。
    2. L1387・L1412 の `pitchDeg` を `tilt` へ修正し、`preMoveMs` テストを PASS させる。
    3. L1473-L1644 の v2.4 テスト 5 件（`version: 1` 全 6 箇所）から `version: 1` を除去して全件 PASS させる。
    4. 実データ同等ケース（`2a`: `mode: 'hold', pauseMs: 800, camera: { zoom: 1.44, tilt: 46, yaw: 12 }` ➔ `2b`: `mode: 'hold', transitionDurationMs: 0, pauseMs: 1800, camera: { zoom: 0.98, tilt: 0, yaw: 0 }`）で、明示 `transitionDurationMs: 0` を含む実パイプライン統合検証を行い、`timeSec: 0.9`（`startSec + 0.1`）に不要キーフレームがないこと、`timeSec: 1.2`（`startSec + 0.4`）に `easing: 'ease-out'`・`rotateX: 0` が入ること、`timeSec: 2.6`（総尺ズレなし）で終端保持され、`timeSec: 2.7` が存在しないことを検証する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O テスト・内部 `vi.mock` 禁止）:
    - `case 1 (beats expansion without end sentinel)`: 3 スライド ➔ 5 beats 展開で `result.ok === true`, `beatMeta.length === 5`, `scenes.length === 5` であること。
    - `case 2 (preMoveMs arrow timings with tilt)`: `camera.tilt` 指定で `result.ok === true` かつ既存の `arr-premove` / `arr-hold` / `camera` / `motionTrail` アサーションがすべて PASS すること。
    - `case 3 (hold beat explicit transitionDurationMs: 0 end-to-end)`: `2a (pauseMs: 800)` ➔ `2b (mode: 'hold', transitionDurationMs: 0, pauseMs: 1800)` で `result.ok === true`、途中の `timeSec: 0.9` キーフレームなし、`timeSec: 1.2` に `easing: 'ease-out'` かつ `rotateX: 0`、最終キーフレームが `timeSec: 2.6`（`2.7` ではない）かつ `rotateX: 0` であること。
    - `case 4 (v2.4 existing cases repaired)`: `cameraTransitionMs: 250`（`timeSec: 1.05, easing: 'ease-out'`）、`cameraTransitionMs: 0`（`timeSec: 1.2` なし）、小差分スキップ、`labeledPlayerIds` 通過・未知 ID 拒否のすべてが PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
