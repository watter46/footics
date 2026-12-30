# TASK-240: `tactical-25d/` 構造再編および基礎計算 4 ファイル（adapter / projection / geometry / focus-badge-layout）の 300 行以下分割

- **Status**: `DONE`
- **Commit**: `refactor(video-studio): split tactical-video-adapter, projection, geometry, and focus-badge-layout under 300 lines`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3, Phase 4 (parallel)
  - Wave 2: Phase 5 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/projection.ts): ^export \*`
  - `rg(video-studio/src/tactical-25d/geometry.ts): ^export \*`
  - `rg(video-studio/src/tactical-25d/focus-badge-layout.ts): ^export \*`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **`syntax` 外部契約パスの厳守**: `video-studio/src/tactical-25d/projection.ts` のパスおよび `pitchLocalToScreenNorm` の名前付き export を破壊しない。
  2. **純粋計算層の独立性**: `tactical-video-dimensions.ts`、`geometry/**`、`layout/**` へ `remotion`・DOM・Node I/O を一切持ち込まない。
  3. **決定論・数値完全一致**: 分割前後で投影座標・カメラ補間・矢印 SVG パス・フォーカスバッジ配置・解像度解決の結果を 1px / 1e-6 単位まで完全一致させる。
  4. **Biome `noReExportAll` 遵守**: ファサードファイルで `export * from ...` を使用せず、必ず明示的な名前付き re-export を使用する。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **薄い公開ファサードによる段階分離**: `projection.ts`（`syntax` 外部契約のため恒久ファサード）・`geometry.ts`・`focus-badge-layout.ts` は各 30〜50 行の名前付き re-export ファサードとし、実体ロジックを `geometry/` および `layout/` 配下の 300 行以下の単一責務モジュールへ完全に移す（実装の二重持ちは厳禁）。
  2. **新規ファイル命名**: すべての新規モジュールは `kebab-case.ts` とする。
  3. **既存 300 行未満ファイルの無用な移動禁止**: `palette.ts`, `fonts.ts`, `callout-metrics.ts`, `pin-validator.ts` は既に 300 行未満のため、不要な Consumer 書き換えを避けて現行位置を維持する。

- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-video-adapter.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/geometry.ts`
  - `video-studio/src/tactical-25d/focus-badge-layout.ts`
  - `.agents/guardrails-baseline.json`

## 2. Implementation Phases

### Phase 1: `tactical-video-adapter.ts` の寸法計算モジュール分離
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-video-dimensions.ts` (~150 lines)
  - `[MODIFY]` `video-studio/src/tactical-video-adapter.ts` (<=240 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`
- **Contract**:
  ```ts
  export const CANONICAL_BASE_DIMENSIONS: Record<
    VideoExportResolution,
    { readonly width: number; readonly height: number }
  >;
  export const MAX_RENDER_BASE_EDGE: number;
  export const TACTICAL_25D_NATIVE_DIMENSIONS: Record<
    AspectRatio,
    Record<VideoExportResolution, { readonly width: number; readonly height: number }>
  >;
  export function resolveDimensionsForMode(
    renderMode: VideoRenderMode,
    aspectRatio: AspectRatio,
    resolution: VideoExportResolution,
    boundaryBox: BoundaryBox | null,
  ): { width: number; height: number; renderBaseWidth: number; renderBaseHeight: number };
  ```
  - 振る舞い仕様・境界条件:
    1. `tactical-video-dimensions.ts` へ寸法定数群・`snapTo8Px`・`resolveDimensions`・`resolveDimensionsForMode` を移設する。
    2. `tactical-video-adapter.ts` は `tactical-video-dimensions.ts` を import して既存公開シンボルを名前付き re-export し、300 行以下に収める。
- **Concrete Test Cases**:
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`: 既存テスト全ケースがそのまま PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-video-dimensions.ts video-studio/src/tactical-video-adapter.ts video-studio/src/__tests__/tactical-video-adapter.test.ts`

### Phase 2: `projection.ts` の `geometry/` 分割（公開ファサード維持）
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/geometry/pitch-projection.ts` (~200 lines)
  - `[ADD]` `video-studio/src/tactical-25d/geometry/camera-25d.ts` (~220 lines)
  - `[MODIFY]` `video-studio/src/tactical-25d/projection.ts` (~40 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/__tests__/projection.test.ts`
- **Contract**:
  ```ts
  // geometry/pitch-projection.ts
  export interface PitchLocalPoint { readonly x: number; readonly y: number; }
  export interface Camera25DState { readonly rotateX: number; readonly rotateZ: number; readonly scale: number; readonly tx: number; readonly ty: number; }
  export interface PitchLayout25D { readonly width: number; readonly height: number; readonly pitchW: number; readonly pitchH: number; readonly perspective: number; readonly uiScale: number; readonly isHorizontal: boolean; readonly defaultTyOffset: number; }
  export interface ProjectedPoint25D { readonly sx: number; readonly sy: number; readonly depthScale: number; }
  export function screenNormToPitchLocal(point: { readonly x: number; readonly y: number }, aspectRatio: AspectRatio): PitchLocalPoint;
  export function pitchLocalToScreenNorm(point: PitchLocalPoint, aspectRatio: AspectRatio): { readonly x: number; readonly y: number };
  export function resolvePitchLayout25D(width: number, height: number, aspectRatio: AspectRatio): PitchLayout25D;
  export function buildCssPitchTransform(cam: Camera25DState, layout: PitchLayout25D): string;
  export function projectPitchToScreen(p: PitchLocalPoint, cam: Camera25DState, layout: PitchLayout25D): ProjectedPoint25D;
  ```
  - 振る舞い仕様・境界条件:
    1. `geometry/pitch-projection.ts` に座標変換（`screenNormToPitchLocal`, `scaleZoneDimsToPitchLocal`, `pitchLocalToScreenNorm`, `scaleZoneDimsFromPitchLocal`）・レイアウト（`resolvePitchLayout25D`）・CSS/透視投影（`buildCssPitchTransform`, `projectPitchToScreen`）を移設する。
    2. `geometry/camera-25d.ts` にイージング・キーフレーム補間・`sampleCamera25D`・`BeatCameraSpec25D`・`resolveBeatCameraKeyframe` を移設する。
    3. `projection.ts` は全公開型・関数を名前付き re-export するファサードのみとする（`export *` 禁止）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projection.test.ts`: 既存全 12 ケースがそのまま PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/geometry/pitch-projection.ts video-studio/src/tactical-25d/geometry/camera-25d.ts video-studio/src/tactical-25d/projection.ts video-studio/src/tactical-25d/__tests__/projection.test.ts`

### Phase 3: `geometry.ts` のポリライン・矢印/マンマーク幾何分割
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/geometry/polyline-utils.ts` (~230 lines)
  - `[ADD]` `video-studio/src/tactical-25d/geometry/arrow-and-mark-geometry.ts` (~220 lines)
  - `[MODIFY]` `video-studio/src/tactical-25d/geometry.ts` (~30 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`
- **Contract**:
  ```ts
  // geometry/polyline-utils.ts
  export function buildCatmullRomPath(points: readonly PitchLocalPoint[], tension?: number): string;
  export function shortenPolylineStart(points: readonly PitchLocalPoint[], shortenDist: number): PitchLocalPoint[];
  export function shortenPolylineEnd(points: readonly PitchLocalPoint[], shortenDist: number): PitchLocalPoint[];
  export function samplePolylinePath(points: readonly PitchLocalPoint[], controlPoint?: PitchLocalPoint, curveType?: 'straight' | 'curved' | 'arc'): PitchLocalPoint[];
  ```
  - 振る舞い仕様・境界条件:
    1. `geometry/polyline-utils.ts` にスプライン/ベジェ/ドリブル波形/ポリライン伸縮/SVG パス文字列変換ヘルパーを移設する。
    2. `geometry/arrow-and-mark-geometry.ts` に `ArrowStyleKind25D`, `BuiltArrowPath25D`, `ManMarkGeometry25D`, `extractConnectedPlayerGroups`, `buildArrowPath25D`, `resolveManMarkGeometry` を移設する。
    3. `geometry.ts` は全公開シンボルを名前付き re-export するファサードのみとする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`: 既存テスト全ケースがそのまま PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/geometry/polyline-utils.ts video-studio/src/tactical-25d/geometry/arrow-and-mark-geometry.ts video-studio/src/tactical-25d/geometry.ts video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`

### Phase 4: `focus-badge-layout.ts` の `layout/` 3 分割
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/layout/badge-layout-types.ts` (~170 lines)
  - `[ADD]` `video-studio/src/tactical-25d/layout/badge-obstacles.ts` (~250 lines)
  - `[ADD]` `video-studio/src/tactical-25d/layout/focus-badge-solver.ts` (~240 lines)
  - `[MODIFY]` `video-studio/src/tactical-25d/focus-badge-layout.ts` (~35 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `layout/badge-layout-types.ts`: 定数（`PIN_BASE_*`, `FOCUS_BADGE_*`, スロット候補定義）、全公開型、`getPinMetrics`, `estimateBadgeWidth` を移設する。
    2. `layout/badge-obstacles.ts`: `ObstacleRect` 生成（`makePinObstacle`, `makeCircleObstacle`, `buildStaticObstacles`）、重なり・画面外判定（`computeOverlapArea`, `computeScreenOverflow`, `segmentIntersectsRect`）、コネクタ・コールアウトリーダー端点計算（`buildConnector`, `resolveCalloutLeaderEndpoint`）を移設する。
    3. `layout/focus-badge-solver.ts`: 候補座標算出（`computeCandidateCenter`）と 8 方向衝突回避ソルバ（`resolveFocusBadgeLayouts`）を移設する。
    4. `focus-badge-layout.ts`: 全公開定数・型・関数を名前付き re-export するファサードのみとする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`: 既存テスト全ケースがそのまま PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/layout/badge-layout-types.ts video-studio/src/tactical-25d/layout/badge-obstacles.ts video-studio/src/tactical-25d/layout/focus-badge-solver.ts video-studio/src/tactical-25d/focus-badge-layout.ts video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`

### Phase 5: `guardrails-baseline.json` から 4 ファイルの超過登録を削除
- **Target Files**:
  - `[MODIFY]` `.agents/guardrails-baseline.json` (maxLinesOver300)
- **Reference Files (Read-Only)**:
  - `.agents/scripts/lib/code-guardrails.ts`
- **Contract**:
  - `.agents/guardrails-baseline.json` の `maxLinesOver300` から以下 4 エントリを削除する:
    1. `video-studio/src/tactical-video-adapter.ts`
    2. `video-studio/src/tactical-25d/projection.ts`
    3. `video-studio/src/tactical-25d/geometry.ts`
    4. `video-studio/src/tactical-25d/focus-badge-layout.ts`
- **Concrete Test Cases**:
  - 4 ファイルおよび新規追加 7 ファイルすべてが `bun scripts/lint/check-file-size.ts` を 300 行以下で通過すること。
- **Verification**:
  - `bun run ai:check .agents/guardrails-baseline.json video-studio/src/tactical-video-adapter.ts video-studio/src/tactical-25d/projection.ts video-studio/src/tactical-25d/geometry.ts video-studio/src/tactical-25d/focus-badge-layout.ts`
