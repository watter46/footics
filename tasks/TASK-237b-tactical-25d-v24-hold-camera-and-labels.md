# TASK-237b: 2.5D 戦術動画レンダラー v2.4 — hold ビートカメラ補間と名前ラベル分離

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add hold beat camera ease-out transition and labeledPlayerIds filter (v2.4 part 2)`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. 本タスクは `TASK-237a` 完了後に実行する（`TASK-237a` で追加された `easing` / `cameraTransitionMs` / `labeledPlayerIds` スキーマに依存）。
  2. `easing` 省略時のカメラキーフレーム補間は従来通り `ease-in-out`（`easeInOutCubic`）を維持し、既存動画のカメラ挙動を壊さない。
  3. `labeledPlayerIds` 省略時は従来通り `focusPlayerIds` 全員に名前ラベルを描画する（100% 後方互換）。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **hold ビートカメラ補間の既定挙動（承認済み推奨案）**:
     - `beat.mode === 'hold'` かつ先頭ビート以外（`i > 0`）かつ `beat.camera?.introFrom` 未指定かつ `moveEndSec <= startSec + 1e-6` のとき：
       - `beat.cameraTransitionMs !== undefined` ならその値を使用（`0` 指定で補間を抑止）。
       - 未指定時は前ビート終了カメラと現ビートカメラの差が閾値以上（`|Δzoom| >= 0.05` または `|Δtilt| >= 3` または `|Δyaw| >= 3` または `Math.hypot(ΔfocusX, ΔfocusY) >= 2`）なら既定 `400ms`、未満なら `0ms`。
       - 解決した移行時間が `> 0` なら `camTransEndSec = Math.min(endSec, startSec + camTransMs / 1000)` に `easing: 'ease-out'` 付きキーフレームを打ち、残余区間（`camTransEndSec ~ endSec`）で静止（または `drift`）を保持する。
  2. **`labeledPlayerIds` の描画契約**:
     - フォーカス表示（`highlightRing`・非暗転）は従来通り `focusPlayerIds` で決定し、名前ラベル表示のみ `highlightRing && showFocusBadge && (labeledSet === null || labeledSet.has(p.id))` で絞り込む。
     - `timeline-25d.ts` の通常フレーム `players` と代表フレーム `repPlayers`（`preferredBadgeSlots` 算出用）の両方に同一条件を適用する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`

## 2. Implementation Phases

### Phase 1: カメラキーフレーム `ease-out` 補間対応
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/projection.ts` (interpolateKeyframes L226-L259, resolveBeatCameraKeyframe L381-L419)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projection.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  // easeOutCubic(t) = 1 - (1 - clamp01(t)) ** 3
  export function resolveBeatCameraKeyframe(params: {
    readonly timeSec: number;
    readonly camera?: BeatCameraSpec25D;
    readonly layout: PitchLayout25D;
    readonly easing?: 'ease-in-out' | 'ease-out';
  }): Tactical25DCameraKeyframeOverride;
  ```
  - 振る舞い仕様・境界条件:
    1. `interpolateKeyframes` の区間 `[a, b]` で、`b.easing === 'ease-out'` のとき `easeOutCubic(rawT)`、それ以外（`'ease-in-out'` または `undefined`）のとき `easeInOutCubic(rawT)` を使用する。
    2. `resolveBeatCameraKeyframe` は `easing !== undefined` の場合のみ返却オブジェクトに `easing` プロパティを含める（未指定時はキーを追加しない）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projection.test.ts`（純粋関数 I/O テスト・`vi.mock` 禁止）:
    - `case 1 (ease-out midpoint)`: `kf0 (t=0, rotateX=40)` ➔ `kf1 (t=1, rotateX=0, easing='ease-out')` の `t=0.5` で `rotateX` が `40 * (1 - 0.875) = 5` に近いこと（`easeOutCubic(0.5) = 0.875`）。
    - `case 2 (default ease-in-out backwards compat)`: `easing` 省略時の `t=0.5` で `rotateX` が `20`（`easeInOutCubic(0.5) = 0.5`）であること。
    - `case 3 (resolveBeatCameraKeyframe easing passthrough)`: `easing: 'ease-out'` 指定時は返却キーフレームに `easing: 'ease-out'` が含まれ、省略時は `easing` が `undefined` であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/projection.ts video-studio/src/tactical-25d/__tests__/projection.test.ts`

### Phase 2: `timeline-25d` の `labeledPlayerIds` 分離描画
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (evaluate25DFrame L1220-L1235, L1405-L1420, L1550-L1570)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  // slideOverride?.labeledPlayerIds が配列のときのみ Set 化し、省略時は null（全員表示）
  // 通常フレーム players & 代表フレーム repPlayers 共通条件:
  // const shouldShowLabel =
  //   highlightRing &&
  //   showFocusBadge &&
  //   (labeledPlayerIdSet === null || labeledPlayerIdSet.has(p.id));
  ```
  - 振る舞い仕様・境界条件:
    1. `slideOverride?.labeledPlayerIds` が `undefined` の場合、`highlightRing && showFocusBadge` の全選手に `focusBadgeLabel` を付与する（既存動作維持）。
    2. `labeledPlayerIds` が指定された場合、`focusPlayerIds`（`highlightedIds`）に含まれる全選手の `highlightRing: true` および非暗転（`opacity`）は維持しつつ、`labeledPlayerIds` に含まれる選手のみ `focusBadgeLabel` を付与し、それ以外は `undefined` とする。
    3. 代表フレーム `repPlayers`（`preferredBadgeSlots` 算出用）でも同じ条件で `focusLabel` を絞り込み、非表示ラベルが障害物や配置計算へ混入しないようにする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O テスト・`vi.mock` 禁止）:
    - `case 1 (labeledPlayerIds subset)`: 2 選手をハイライトしつつ `slideOverrides[slideId].labeledPlayerIds = [p1]` を指定したとき、両選手とも `highlightRing === true`・`opacity === 1` であり、`p1.focusBadgeLabel` は定義され、`p2.focusBadgeLabel` は `undefined` であること。
    - `case 2 (labeledPlayerIds empty array)`: `labeledPlayerIds = []` 指定時、ハイライト選手は非暗転のまま全員 `focusBadgeLabel === undefined` であること。
    - `case 3 (labeledPlayerIds omitted)`: 省略時は従来通りハイライト選手全員に `focusBadgeLabel` が付与されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 3: `apply-and-validate` の `hold` カメラ補間 & `labeledPlayerIds` 展開・検証
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (buildBeatCameraKeyframes L286-L360, NormalizedEntry L630-L755, collectedSlideOverrides L910-L965)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/projection.ts`
- **Contract**:
  ```ts
  const DEFAULT_HOLD_CAMERA_TRANSITION_MS = 400;

  // 正規化基準: zoom=1.0, tilt=43, yaw=0, focusPitch={x:50, y:50}
  function hasSignificantCameraDelta(
    prev: Ai25DBeatCamera | undefined,
    next: Ai25DBeatCamera | undefined,
  ): boolean;
  // true iff |Δzoom| >= 0.05 || |Δtilt| >= 3 || |Δyaw| >= 3 || Math.hypot(Δfx, Δfy) >= 2
  ```
  - 振る舞い仕様・境界条件:
    1. `buildBeatCameraKeyframes` で前ビート終了時のカメラ（`drift` 反映後の終了ポーズ）を追跡する。
    2. `beat.mode === 'hold'` かつ `i > 0` かつ `!beat.camera?.introFrom` かつ `moveEndSec <= startSec + 1e-6` の場合：
       - `resolvedTransitionMs = beat.cameraTransitionMs ?? (hasSignificantCameraDelta(prevEndCamera, beat.camera) ? DEFAULT_HOLD_CAMERA_TRANSITION_MS : 0)`
       - `resolvedTransitionMs > 0` のとき、`camTransEndSec = Math.min(endSec, startSec + resolvedTransitionMs / 1000)` とし、`camTransEndSec > startSec + 1e-6` なら `pushKf(camTransEndSec, beat.camera, 'ease-out')` を追加して `holdStartSec = camTransEndSec` とする。
       - 以降の `if (endSec > holdStartSec + 1e-6)` でビート終了時刻 `endSec` の静止（または `drift`）キーフレームを追加する。
    3. `NormalizedEntry` に `labeledPlayerIds?: readonly string[]` を追加し、`patch.beats` / `patch.slides` の両方から引き継ぐ。
    4. `labeledPlayerIds` にスライド未存在の選手 ID が含まれる場合は `${entry.key}.labeledPlayerIds: unknown playerId "${playerId}"` をエラーへ追加する。
    5. `collectedSlideOverrides` の生成条件と `mergedEntry` に `labeledPlayerIds` を含め、`overlayOverrides.slideOverrides[sceneId].labeledPlayerIds` へ反映する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O テスト・`vi.mock` 禁止）:
    - `case 1 (auto 400ms ease-out on hold camera jump)`: `2a`（傾斜寄り `zoom: 1.44, tilt: 46, yaw: 12`）➔ `2b`（`mode: 'hold'`, `pauseMs: 1800`, `zoom: 0.98, tilt: 0, yaw: 0`, `cameraTransitionMs` 未指定）で、`startSec + 0.4` に `easing: 'ease-out'` かつ `rotateX: 0` のキーフレームが生成され、`endSec` まで同一カメラで静止保持されること。
    - `case 2 (explicit cameraTransitionMs)`: `cameraTransitionMs: 250` 指定時は `startSec + 0.25` に `easing: 'ease-out'` キーフレームが生成されること。
    - `case 3 (explicit 0 suppresses auto transition)`: `cameraTransitionMs: 0` 指定時は `startSec + 0.4` の補間キーフレームが生成されないこと。
    - `case 4 (no auto transition when delta is tiny)`: 前ビートとカメラ差が閾値未満の `hold` ビートでは自動補間キーフレームが追加されないこと。
    - `case 5 (labeledPlayerIds pass-through and validation)`: `labeledPlayerIds` 指定時に `overlayOverrides.slideOverrides[sceneId].labeledPlayerIds` へ出力され、未知の選手 ID を指定すると `ok: false` かつエラーメッセージに `labeledPlayerIds` が含まれること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
