# TASK-241: `timeline-25d.ts`（1,731 行）の `timeline/` 責務別分割

- **Status**: `DONE`
- **Commit**: `refactor(video-studio): split timeline-25d into focused timeline evaluators under 300 lines`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential)
  - Wave 2: Phase 2, Phase 3, Phase 4 (parallel after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/timeline-25d.ts): ^export \*`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **完全決定論・出力同一性**: `evaluate25DFrame(params)` の出力（選手並び順・減光率・フォーカスバッジ表示/不透明度・地上/ロフト矢印・ボール高さ/スピン・ブロック/ゾーン/マンマーク・モーショントレイル・コールアウト・ビート進行度）を分割前後で 100% 一致させる。
  2. **純粋 TypeScript 層の維持**: `video-studio/src/tactical-25d/timeline/**` から `remotion`・React・DOM を import しない。
  3. **公開 API 互換**: `video-studio/src/tactical-25d/timeline-25d.ts` が公開する全型・定数・関数（`evaluate25DFrame`, `computeFlowDashOffset`, `computeFocusBadgeOpacity`, `FLOW_DASH_*`, `DEFAULT_FLOW_DASH_SPEED_PX` 等）を維持する。
  4. **300 行ハード上限**: 分割後の全ファイル（`timeline-25d.ts` および `timeline/*.ts` 全本）を 300 行以下とする。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **5 モジュール分割方針**:
     - `timeline/timeline-types.ts`: 全公開型・内部 `SlideSpan` / `MergedItem` 型
     - `timeline/timeline-spans.ts`: スライドスパン構築・連続スライドマージ・フェード/フローダッシュ/バッジ不透明度/ポリライン再サンプリング
     - `timeline/resolve-zones-and-marks.ts`: ブロックボックス・エリアゾーン・ライングループ・マンマーク解決
     - `timeline/resolve-arrows.ts`: 地上矢印・ロフト 3D 矢印・ボール軌道同期ロフト計算
     - `timeline/resolve-players-and-callouts.ts`: 選手ピン・ボール・モーショントレイル・コールアウト・優先バッジスロット解決
  2. **合成オーケストレータ**: `timeline-25d.ts` は各解決器へ型付き入力を渡して `Evaluated25DFrame` を組み立てるオーケストレータ（<=220 行）に純化する。

- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `.agents/guardrails-baseline.json`

## 2. Implementation Phases

### Phase 1: タイムライン型定義とスパン・補間ユーティリティ抽出
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/timeline/timeline-types.ts` (~220 lines)
  - `[ADD]` `video-studio/src/tactical-25d/timeline/timeline-spans.ts` (~240 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  ```ts
  // timeline/timeline-spans.ts
  export const FLOW_DASH_LEN_PITCH: number;
  export const FLOW_DASH_GAP_PITCH: number;
  export const DEFAULT_FLOW_DASH_SPEED_PX: number;
  export function computeFlowDashOffset(elapsedSec: number, speedPxPerSec: number, pitchW: number, uiScale: number): number;
  export function computeFocusBadgeOpacity(params: FocusBadgeOpacityParams): number;
  export function resolveBeatProgress25D(spans: readonly SlideSpan[], timeSec: number): ResolvedBeatProgress25D;
  export function buildSlideSpans(slides: readonly DomainSlide[], totalSec: number): SlideSpan[];
  export function mergeAcrossConsecutiveSlides<T extends { readonly id: string }>(
    spans: readonly SlideSpan[],
    extract: (slide: DomainSlide) => readonly T[],
  ): MergedItem<T>[];
  export function computeFadeAlpha(timeSec: number, startSec: number, endSec: number, fadeInSec: number, fadeOutSec?: number): number;
  ```
  - 振る舞い仕様・境界条件:
    1. `timeline/timeline-types.ts` へ `Evaluate25DFrameParams`, `Resolved*25D`, `Evaluated25DFrame`, `SlideSpan`, `MergedItem` の全型を集約する。
    2. `timeline/timeline-spans.ts` へ時間軸・スパン結合・フェード・フローダッシュ・バッジ不透明度・ポリライン再サンプリング（`parseSvgPolyline`, `computeCumulativeU`, `resamplePolyline24`, `easeOutCubic`）を移設する。
- **Concrete Test Cases**:
  - Phase 5 で `timeline-25d.test.ts` 全件および Phase 2〜4 の各単体テストから呼び出して検証する。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline/timeline-types.ts video-studio/src/tactical-25d/timeline/timeline-spans.ts`

### Phase 2: ブロック・エリアゾーン・ライングループ・マンマーク解決器抽出
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/timeline/resolve-zones-and-marks.ts` (~250 lines)
  - `[ADD]` `video-studio/src/tactical-25d/timeline/__tests__/resolve-zones-and-marks.test.ts` (~90 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/timeline/timeline-types.ts`
- **Contract**:
  ```ts
  export interface ResolvedZonesAndMarksResult {
    readonly blockBoxes: readonly ResolvedBlockBox25D[];
    readonly areaZones: readonly ResolvedAreaZone25D[];
    readonly lineGroups: readonly ResolvedLineGroup25D[];
    readonly manMarks: readonly ResolvedManMark25D[];
    readonly manMarkPlayerIds: ReadonlySet<string>;
  }
  export function isManMarkArrow(arrow: DomainArrowAnnotation): boolean;
  export function resolveZonesAndMarks(params: ResolveZonesAndMarksParams): ResolvedZonesAndMarksResult;
  ```
  - 振る舞い仕様・境界条件:
    1. `timeline-25d.ts` のブロック・エリアゾーン・ライングループ・マンマーク解決ロジックを無改変で抽出し、`manMarkPlayerIds`（非フォーカス減光免除対象）を併せて返す。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/timeline/__tests__/resolve-zones-and-marks.test.ts`（純粋関数 I/O、モック禁止）:
    - アクティブな `man_mark` 矢印の `sourcePlayerId` / `targetPlayerId` が `manMarkPlayerIds` に含まれ、時間範囲外では除外されること。
    - 矩形ブロック・楕円エリアゾーンがフェード区間内で `0 < opacity <= 1` となること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline/resolve-zones-and-marks.ts video-studio/src/tactical-25d/timeline/__tests__/resolve-zones-and-marks.test.ts`

### Phase 3: 地上矢印・ロフト 3D 矢印解決器抽出
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/timeline/resolve-arrows.ts` (~280 lines)
  - `[ADD]` `video-studio/src/tactical-25d/timeline/__tests__/resolve-arrows.test.ts` (~90 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/timeline/timeline-types.ts`
- **Contract**:
  ```ts
  export interface ResolvedArrowsResult {
    readonly arrows: readonly ResolvedArrow25D[];
    readonly loftedArrows: readonly ResolvedLoftedArrow25D[];
  }
  export function computeLoftHeightPx(progress: number, distPitch: number, depthScale: number, uiScale: number): { readonly loftHeightPx: number; readonly maxLoftPx: number };
  export function evaluateBallPitchPointAt(srcBall: DomainBallState, dstBall: DomainBallState, t: number, aspectRatio: AspectRatio): PitchLocalPoint;
  export function resolveArrows25D(params: ResolveArrows25DParams): ResolvedArrowsResult;
  ```
  - 振る舞い仕様・境界条件:
    1. `shouldShortenArrowStart`, `shouldShortenArrowEnd`, `resolveArrowPoints`、地上パス/移動矢印、ロフト 3D アーク矢印、ボール軌道同期、フローダッシュオフセット計算をすべて移設する。
    2. 300 行を超過しそうな場合は、ボール軌道ロフト計算と地上矢印構築を明確な小関数に整理し 280 行以内に収める。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/timeline/__tests__/resolve-arrows.test.ts`（純粋関数 I/O、モック禁止）:
    - `computeLoftHeightPx` が `progress=0` / `progress=1` で `loftHeightPx=0`、`progress=0.5` で `maxLoftPx` を返すこと。
    - 地上パス矢印は `arrows` のみに入り `loftedArrows` へ混入しないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline/resolve-arrows.ts video-studio/src/tactical-25d/timeline/__tests__/resolve-arrows.test.ts`

### Phase 4: 選手ピン・ボール・モーショントレイル・コールアウト解決器抽出
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/timeline/resolve-players-and-callouts.ts` (~280 lines)
  - `[ADD]` `video-studio/src/tactical-25d/timeline/__tests__/resolve-players-and-callouts.test.ts` (~90 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/timeline/timeline-types.ts`
- **Contract**:
  ```ts
  export function resolveFocusBadgeLabel(player: PitchPlayer, mode: FocusBadgeMode): string | undefined;
  export function resolvePlayersAndBall25D(params: ResolvePlayersAndBallParams): {
    readonly players: readonly ResolvedPlayerPin25D[];
    readonly ball: ResolvedBall25D | null;
    readonly motionTrails: readonly ResolvedMotionTrail25D[];
  };
  export function resolveCalloutsAndBadgeSlots25D(params: ResolveCalloutsParams): {
    readonly callouts: readonly ResolvedCallout25D[];
    readonly preferredBadgeSlots: Readonly<Record<string, FocusBadgeSlot25D>>;
  };
  ```
  - 振る舞い仕様・境界条件:
    1. 選手ピン投影・`screenY` 昇順ソート・非フォーカス減光（`awayMinPinOpacity`・`manMarkPlayerIds` 免除）・`labeledPlayerIds` フィルタ・ボール投影/スピン/ロフト・モーショントレイル（`none`/`focus`/`moving` + `preMoveMs`/`fadeAfterMove`）・コールアウト＆優先バッジスロット算出を移設する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/timeline/__tests__/resolve-players-and-callouts.test.ts`（純粋関数 I/O、モック禁止）:
    - `resolveFocusBadgeLabel` が `'shirtNo'` / `'name'` / `'number_and_name'` で期待ラベルを返すこと。
    - `labeledPlayerIds` フィルタが `focusBadgeLabel` のみを絞り込み `highlightRing` / `opacity` を変えないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline/resolve-players-and-callouts.ts video-studio/src/tactical-25d/timeline/__tests__/resolve-players-and-callouts.test.ts`

### Phase 5: `timeline-25d.ts` オーケストレータ統合とベースライン削除
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (<=220 lines)
  - `[MODIFY]` `.agents/guardrails-baseline.json` (maxLinesOver300)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Contract**:
  - `timeline-25d.ts`: Phase 1〜4 のモジュールを合成して `evaluate25DFrame` を実装し、既存公開型・定数・関数を名前付き re-export する（`export *` 禁止、300 行以下）。
  - `.agents/guardrails-baseline.json`: `maxLinesOver300` から `video-studio/src/tactical-25d/timeline-25d.ts` を削除する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts` の全テストケースが 100% PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts .agents/guardrails-baseline.json`
