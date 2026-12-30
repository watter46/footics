# TASK-243: `ai-director/` の 300 行超過 3 ファイル分割と `video-studio` サイズベースライン完全ゼロ化

- **Status**: `DONE`
- **Commit**: `refactor(video-studio): split ai-director modules under 300 lines and clear video-studio size baseline`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3, Phase 4 (parallel after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/ai-director): ^export \*`
  - `rg(.agents/guardrails-baseline.json): video-studio/src/tactical-25d/ai-director/apply-and-validate\.ts`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **`syntax` 外部契約 CLI 4 本の完全維持**: `extract-motion-cli.ts`, `apply-patch-cli.ts`, `render-stills-cli.ts`, `push-share-cli.ts` のパス・CLI 引数・標準出力 JSON スキーマ・終了コードを一切変更しない。
  2. **純粋ロジック層の I/O 分離**: `extract-motion.ts`, `deterministic-layout.ts`, `apply-and-validate.ts` および新設サブモジュールへ `node:fs` / `fetch` / `process.argv` を持ち込まない。
  3. **公開 API 互換**: `extractMotionSummary`, `extractSlidePlayerPitchPositions`, `resolveArrowPitchPoints`, `resolveCalloutScreenPosition`, `expandBeatsToScenes`, `computeBeatPreviewFrames`, `applyAndValidateAi25DPatch` のシグネチャと戻り値構造を維持する。
  4. **300 行ハード上限達成**: 本タスク完了時点で `video-studio/src/**` の `maxLinesOver300` ベースライン登録数を **0 件** にする。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **内部相対パス安全策（`deterministic-layout.ts`）**: `computeBeatPreviewFrames`（`../../tactical-video-adapter` 参照あり）は `deterministic-layout.ts` に残し、座標解決群（`extractSlidePlayerPitchPositions`, `resolveArrowPitchPoints`, `resolveCalloutScreenPosition`）を `patch-position-resolver.ts` へ切り出すことで、新規ファイルに `../../` 深い相対パスを一切発生させない。
  2. **`apply-and-validate.ts`（1,345 行）の 3 責務分割**:
     - `patch-entity-converters.ts`: 矢印・ゾーン・コールアウト・選手コネクトライン・選手パッチ適用変換
     - `patch-camera-and-validation.ts`: 境界検証・カメラキーフレーム構築・オーバーライド構築・正規化エラー整形
     - `apply-and-validate.ts`: スキーマ検証→ビート展開→変換適用→ピン距離検証を束ねるオーケストレータ（<=280 行）

- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/ai-director/extract-motion.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `.agents/guardrails-baseline.json`

## 2. Implementation Phases

### Phase 1: `extract-motion.ts`（380 行）の型・軌道抽出ヘルパー分離
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/motion-types-and-helpers.ts` (~210 lines)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/extract-motion.ts` (<=200 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`
- **Contract**:
  ```ts
  // ai-director/motion-types-and-helpers.ts
  export function round1(value: number): number;
  export function toFiniteNumber(value: unknown, fallback: number): number;
  export function normalizeTeam(raw: unknown): 'home' | 'away' | 'neutral';
  export function extractTrajectory(raw: unknown, aspectRatio: AspectRatio): MotionTrajectorySummary | undefined;
  export function extractPlayers(rawPlayers: TacticalExportSharePayload['scenes'][number]['players'], aspectRatio: AspectRatio): readonly MotionPlayerPoint[];
  export function findNearestPlayerId(ball: { readonly x: number; readonly y: number }, players: readonly MotionPlayerPoint[], maxDistance: number): string | undefined;
  ```
  - 振る舞い仕様・境界条件:
    1. 型定義 6 種（`MotionTrajectorySummary`, `MotionPlayerPoint`, `MotionSlideSummary`, `PlayerMovementDelta`, `SlideTransitionMotion`, `MotionSummary`）と抽出ヘルパーを `motion-types-and-helpers.ts` へ移設する。
    2. `extract-motion.ts` は `computeSlideTransition` と `extractMotionSummary` に専念し、上記 6 型を名前付き re-export する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`: 既存テスト全ケースが PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/motion-types-and-helpers.ts video-studio/src/tactical-25d/ai-director/extract-motion.ts video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`

### Phase 2: `deterministic-layout.ts`（360 行）の座標解決モジュール分離
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/patch-position-resolver.ts` (~220 lines)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` (<=180 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`
- **Contract**:
  ```ts
  // ai-director/patch-position-resolver.ts
  export interface ResolveCalloutPositionParams {
    readonly callout: Ai25DCalloutPatch;
    readonly playerPositions: ReadonlyMap<string, PitchLocalPoint>;
    readonly aspectRatio: AspectRatio;
    readonly phase: DomainTacticalPhase;
    readonly timeSec: number;
    readonly totalSec: number;
    readonly width: number;
    readonly height: number;
    readonly cameraPreset: VideoCameraPreset;
    readonly cameraOverrides?: readonly Tactical25DCameraKeyframeOverride[];
  }
  export function extractSlidePlayerPitchPositions(scene: TacticalSceneLike, aspectRatio: AspectRatio): ReadonlyMap<string, PitchLocalPoint>;
  export function resolveArrowPitchPoints(arrow: Ai25DArrowPatch, playerPositions: ReadonlyMap<string, PitchLocalPoint>): { readonly ok: true; readonly points: readonly PitchLocalPoint[] } | { readonly ok: false; readonly error: string };
  export function resolveCalloutScreenPosition(params: ResolveCalloutPositionParams): { readonly screenX: number; readonly screenY: number };
  ```
  - 振る舞い仕様・境界条件:
    1. `patch-position-resolver.ts` に上記 3 関数と内部ヘルパー（`clamp`, `readFiniteNumber`, `extractPlayerPoint`）を移設する（`../../` 深い相対パスは一切使わない）。
    2. `deterministic-layout.ts` に `ExpandedBeatMeta`, `BeatPreviewFrameEntry`, `BeatPreviewFramesManifest`, `expandBeatsToScenes`, `computeBeatPreviewFrames` を残し、`patch-position-resolver.ts` の公開シンボルを名前付き re-export する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`: 既存テスト全ケースが PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/patch-position-resolver.ts video-studio/src/tactical-25d/ai-director/deterministic-layout.ts video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`

### Phase 3: `apply-and-validate.ts` のパッチエンティティ変換器抽出
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/patch-entity-converters.ts` (~270 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/patch-entity-converters.test.ts` (~90 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
- **Contract**:
  ```ts
  export function convertArrowPatch(arrow: Ai25DArrowPatch, resolvedPoints: readonly PitchLocalPoint[], aspectRatio: AspectRatio, sourceScene?: TacticalSceneLike): DomainArrowAnnotation;
  export function convertZonePatch(zone: Ai25DZonePatch, aspectRatio: AspectRatio): DomainZoneAnnotation;
  export function convertCalloutPatch(callout: Ai25DCalloutPatch, aspectRatio: AspectRatio, resolvedPos: { readonly screenX: number; readonly screenY: number }): DomainCallout;
  export function mergeConnectLines(fromPlayerId: string, existing: unknown, additions: readonly string[]): ConnectLine[];
  export function applyPlayerPatches(players: TacticalSceneLike['players'], focusSet: ReadonlySet<string>, connectMap: ReadonlyMap<string, readonly string[]>): TacticalSceneLike['players'];
  ```
  - 振る舞い仕様・境界条件:
    1. `getTrajectoryFromScene`, `resolveInheritedControlPoint` と上記 5 変換関数を無改変で抽出し、300 行以内に収める。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/patch-entity-converters.test.ts`（純粋関数 I/O、モック禁止）:
    - `convertArrowPatch` が `inheritTrajectory !== false` かつ `sourceScene.ball.trajectory.lofted === true` の pass 矢印へ `lofted: true` を継承すること。
    - `mergeConnectLines` が重複 `toPlayerId` を追加せず既存ラインを保持すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/patch-entity-converters.ts video-studio/src/tactical-25d/ai-director/__tests__/patch-entity-converters.test.ts`

### Phase 4: `apply-and-validate.ts` のカメラ・検証・オーバーライド構築抽出
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/patch-camera-and-validation.ts` (~270 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/patch-camera-and-validation.test.ts` (~90 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
- **Contract**:
  ```ts
  export function isInsidePitchBounds(value: number): boolean;
  export function getSlidePlayerIds(scene: TacticalSceneLike): Set<string>;
  export function hasSignificantCameraDelta(prev: BeatCamera | undefined, next: BeatCamera | undefined): boolean;
  export function buildBeatCameraKeyframes(params: BuildBeatCameraKeyframesParams): Tactical25DCameraKeyframeOverride[];
  export function formatNormalizeError(err: unknown): string[];
  export function resolveCanvasDims(aspectRatio: AspectRatio): { width: number; height: number };
  export function buildOverlayOverridesFromPatch(params: BuildOverlayOverridesParams): Tactical25DOverlayOverrides | undefined;
  ```
  - 振る舞い仕様・境界条件:
    1. カメラデルタ判定・ビートカメラキーフレーム生成・境界検証・エラー整形・`overlayOverrides`（`slideOverrides` / `arrowTimings` / `cameraKeyframes` / `brand` / `labeledPlayerIds`）マージロジックを抽出し、300 行以内に収める。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/patch-camera-and-validation.test.ts`（純粋関数 I/O、モック禁止）:
    - `buildBeatCameraKeyframes` が hold ビート間のカメラ変化に `ease-out` キーフレームを生成すること。
    - `isInsidePitchBounds` が `0..100` を `true`、範囲外および `NaN` を `false` と判定すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/patch-camera-and-validation.ts video-studio/src/tactical-25d/ai-director/__tests__/patch-camera-and-validation.test.ts`

### Phase 5: `apply-and-validate.ts` オーケストレータ縮約とベースライン完全削除
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (<=280 lines)
  - `[MODIFY]` `.agents/guardrails-baseline.json` (maxLinesOver300)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Contract**:
  - `apply-and-validate.ts`: Phase 3・4 のモジュールを合成し、`applyAndValidateAi25DPatch` オーケストレータのみを保持する（<=280 行）。
  - `.agents/guardrails-baseline.json`: `maxLinesOver300` から `apply-and-validate.ts`, `extract-motion.ts`, `deterministic-layout.ts` の 3 エントリを削除し、`video-studio/src/` のサイズ超過登録を 0 件にする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts` および `cli-helpers.test.ts` が全件 PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts .agents/guardrails-baseline.json`
