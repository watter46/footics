# TASK-242: 2.5D 描画コンポーネントの `components/` 分割と `kebab-case` 統一

- **Status**: `DONE`
- **Commit**: `refactor(video-studio): split 2.5d rendering components into kebab-case modules under components/`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4 (sequential after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `absent: video-studio/src/tactical-25d/PitchSurface25D.tsx`
  - `absent: video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
  - `absent: video-studio/src/tactical-25d/CalloutCards25D.tsx`
  - `rg(video-studio/src): from ['"][^'"]*/(?:PitchSurface25D|ProjectedOverlay25D|CalloutCards25D)['"]`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **外部契約エントリの維持**: `video-studio/src/Root.tsx` および `video-studio/src/TacticalBoard25DComposition.tsx` のパスと公開シンボル名は維持する（`footics-pruning-handoff.md` 維持対象）。
  2. **SVG / DOM 出力の完全一致**: `data-pitch-watermark="true"`、`data-ball-shadow="true"`、線色・影・リーダー端点・ブランド透かし・コールアウトカード描画を分割前後で 100% 一致させる。
  3. **決定論的描画**: 新設する全コンポーネントから `Math.random()`, `Date.now()`, 非決定的 `useEffect`, CSS アニメーションを排除し、`frameData` props から純粋に JSX を返す。
  4. **新旧二重持ちの禁止**: 旧 PascalCase 3 ファイル（`PitchSurface25D.tsx`, `ProjectedOverlay25D.tsx`, `CalloutCards25D.tsx`）は完全 `[DELETE]` し、全 Consumer・テストを新 `components/*.tsx` へ一括切替する。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ファイル名は `kebab-case.tsx`、コンポーネント関数名は PascalCase**:
     - `components/pitch-markings-25d.tsx`, `components/pitch-tactical-layers-25d.tsx`, `components/pitch-surface-25d.tsx`
     - `components/player-pin-25d.tsx`, `components/ball-and-badges-25d.tsx`, `components/projected-overlay-25d.tsx`
     - `components/callout-cards-25d.tsx`
  2. **300 行上限の遵守**: すべての新 `.tsx` ファイルを 260 行以下に抑える。
  3. **Negative Contract 補足**: `rg` チェック対象は旧ファイルパス参照（import パス）ではなくシンボル残存にならないよう、コンポーネント関数名自体は `PitchSurface25D` / `ProjectedOverlay25D` / `CalloutCards25D` を維持するため、Negative Contract はファイルパス（`absent:`）と旧相対パス import のみで機械検証する。

- **Consumers (同期更新対象)**:
  - `video-studio/src/TacticalBoard25DComposition.tsx`
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
  - `video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx`
  - `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx`
  - `.agents/guardrails-baseline.json`

## 2. Implementation Phases

### Phase 1: `PitchSurface25D` の `components/` 3 分割
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/components/pitch-markings-25d.tsx` (~160 lines)
  - `[ADD]` `video-studio/src/tactical-25d/components/pitch-tactical-layers-25d.tsx` (~220 lines)
  - `[ADD]` `video-studio/src/tactical-25d/components/pitch-surface-25d.tsx` (~150 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/PitchSurface25D.tsx`
- **Contract**:
  ```ts
  // components/pitch-surface-25d.tsx
  export interface PitchSurface25DProps {
    readonly frameData: Evaluated25DFrame;
    readonly palette: Tactical25DPalette;
    readonly brand: ResolvedVideoBrandMark;
    readonly fontFamily: string;
  }
  export function PitchSurface25D(props: PitchSurface25DProps): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `pitch-markings-25d.tsx`: 芝ストライプ・白線（`PitchMarkings`）・ピッチ透かしブランド（`data-pitch-watermark="true"`）を担当する。
    2. `pitch-tactical-layers-25d.tsx`: `renderBlockCorners`, `renderManMark`, `resolveArrowStroke`, `renderArrow`、エリアゾーン・ライングループ・モーショントレイル描画を担当する。
    3. `pitch-surface-25d.tsx`: `PitchSurface25D` 合成シェルとして 3D CSS 変換コンテナと上記 2 層を組み立てる（<=180 行）。
- **Concrete Test Cases**:
  - Phase 4 で既存 `pitch-surface-25d.test.tsx` および `brand-watermark-25d.test.tsx` を新パスへ接続して全ケース PASS を検証する。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/components/pitch-markings-25d.tsx video-studio/src/tactical-25d/components/pitch-tactical-layers-25d.tsx video-studio/src/tactical-25d/components/pitch-surface-25d.tsx`

### Phase 2: `ProjectedOverlay25D` の `components/` 3 分割
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/components/player-pin-25d.tsx` (~160 lines)
  - `[ADD]` `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx` (~240 lines)
  - `[ADD]` `video-studio/src/tactical-25d/components/projected-overlay-25d.tsx` (~180 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
- **Contract**:
  ```ts
  // components/projected-overlay-25d.tsx
  export interface ProjectedOverlay25DProps {
    readonly frameData: Evaluated25DFrame;
    readonly palette: Tactical25DPalette;
  }
  export function ProjectedOverlay25D(props: ProjectedOverlay25DProps): React.JSX.Element;
  export {
    type FocusBadgeBox25D,
    type FocusBadgeConnector25D,
    type FocusBadgeLayoutOptions25D,
    type FocusBadgeSlot25D,
    resolveCalloutLeaderEndpoint,
    resolveFocusBadgeLayouts,
  };
  ```
  - 振る舞い仕様・境界条件:
    1. `player-pin-25d.tsx`: `renderPlayerPin`（選手ピン・ハイライトリング・パルス・スポットライト描画）を担当する。
    2. `ball-and-badges-25d.tsx`: `makePentagonPoints`・ボール本体と接地影（`data-ball-shadow="true"`）・ロフト 3D 矢印・コールアウトリーダー線・フォーカスバッジ層（コネクタ＋チーム別配色バッジ）描画を担当する。
    3. `projected-overlay-25d.tsx`: `areaZoneCenters`・`resolvedLeaders`・`badgeLayouts` を組み立てて SVG 層を合成する（<=200 行）。
- **Concrete Test Cases**:
  - Phase 4 で既存 `projected-overlay-25d.test.tsx` を新パスへ接続して全ケース PASS を検証する。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/components/player-pin-25d.tsx video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx video-studio/src/tactical-25d/components/projected-overlay-25d.tsx`

### Phase 3: `CalloutCards25D` の `components/callout-cards-25d.tsx` 移設
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/components/callout-cards-25d.tsx` (~145 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/CalloutCards25D.tsx`
- **Contract**:
  ```ts
  export interface CalloutCards25DProps {
    readonly callouts: readonly ResolvedCallout25D[];
    readonly palette: Tactical25DPalette;
    readonly fontFamily: string;
    readonly uiScale: number;
    readonly canvasWidth: number;
  }
  export function CalloutCards25D(props: CalloutCards25DProps): React.JSX.Element | null;
  ```
  - 振る舞い仕様・境界条件:
    1. `CalloutCards25D.tsx` の描画仕様を無改変で `components/callout-cards-25d.tsx` へ移設し、相対 import を `../callout-metrics` / `../palette` / `../timeline-25d` へ更新する。
- **Concrete Test Cases**:
  - Phase 5 で `callout-and-progress-25d.test.tsx` を新パスへ接続して全ケース PASS を検証する。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/components/callout-cards-25d.tsx`

### Phase 4: Composition および主要 3 テストの import 切替
- **Target Files**:
  - `[MODIFY]` `video-studio/src/TacticalBoard25DComposition.tsx` (imports L4-L10)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx` (imports L1-L10)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx` (imports L1-L10)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx` (imports L1-L10)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/components/pitch-surface-25d.tsx`
- **Contract**:
  - 4 ファイルの import パスを `./tactical-25d/components/{pitch-surface-25d,projected-overlay-25d,callout-cards-25d}`（テストからは `../components/...`）へ切り替える。ロジック・アサーションは一切変更しない。
- **Concrete Test Cases**:
  - 3 つのテストファイルすべてが Vitest で全件 PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/TacticalBoard25DComposition.tsx video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx`

### Phase 5: 残りテスト切替・旧 PascalCase 3 ファイル削除・ベースライン掃除
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx` (imports L1-L8)
  - `[MODIFY]` `.agents/guardrails-baseline.json` (maxLinesOver300, pascalCaseComponents)
  - `[DELETE]` `video-studio/src/tactical-25d/PitchSurface25D.tsx`
  - `[DELETE]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
  - `[DELETE]` `video-studio/src/tactical-25d/CalloutCards25D.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/components/callout-cards-25d.tsx`
- **Contract**:
  - `callout-and-progress-25d.test.tsx` の `CalloutCards25D` import を `../components/callout-cards-25d` へ切り替える。
  - 旧 PascalCase 3 ファイルを削除する。
  - `.agents/guardrails-baseline.json` から `PitchSurface25D.tsx` と `ProjectedOverlay25D.tsx` を `maxLinesOver300` から削除し、3 ファイルを `pascalCaseComponents` から削除する（残る `video-studio` 側 PascalCase は契約エントリ `Root.tsx` / `TacticalBoard25DComposition.tsx` のみ）。
- **Concrete Test Cases**:
  - `callout-and-progress-25d.test.tsx` および `video-studio/` 全テストが Vitest で全件 PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx .agents/guardrails-baseline.json`
