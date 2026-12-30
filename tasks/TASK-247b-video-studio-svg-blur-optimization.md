# TASK-247b: Video Studio 2.5D SVG ぼかしフィルター軽量化（Track B）

- **Status**: `DONE`
- **Commit**: `perf(video-studio): replace heavy SVG blur filters with lightweight halos`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/components): feGaussianBlur`
  - `rg(video-studio/src/tactical-25d/components): feDropShadow`
  - `rg(video-studio/src/tactical-25d/components): arrow-glow-25d|manmark-glow-25d|lofted-arrow-glow-25d|home-pin-shadow-25d|ball-rim-glow-25d`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **視覚品質の最優先（`blue_charcoal_v2` トーン維持）**: 視認性低下・不自然な輪郭・色調崩壊を起こさないこと。Phase 3 の実フレーム静止画確認で著しい劣化が判明した要素がある場合は無理に外さず、`TASK_BLOCKED` または完了報告で判断理由を明記する。
  2. **既存描画構造の維持**: `data-arrow-kind`, `data-flow-dash`, `data-lofted-arrow`, `data-ball-shadow`, `data-ball-25d`, `data-ball-spin`, `paintOrder: 'stroke fill'` などの既存属性・レイアウト座標・Z 順を一切壊さない。
  3. **型・テスト完全通過**: `npm --prefix video-studio run typecheck` およびルート Vitest（`video-studio/src/tactical-25d/__tests__/**`）がすべてパスすること。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ピッチ表面フィルター 2 種の廃止（背面ソフトハロー層へ置換）**:
     - `arrow-glow-25d`: `arrow.useGlow` 時に本体 `<path>` 直前へ 2 層の背面ハロー `<path data-arrow-halo="true">`（外層 `strokeWidth * 3.4` / `strokeOpacity={0.14}`、内層 `strokeWidth * 2.0` / `strokeOpacity={0.28}`、本体と同一の `strokeDasharray` / `strokeDashoffset`）を重ね描画する。
     - `manmark-glow-25d`: `capsule` は本体 `<rect>` 直前に背面 `<rect data-manmark-halo="true">`（`fill="none"`, `stroke={palette.manMarkStroke}`, `strokeWidth={1.65}`, `strokeOpacity={0.24}`）、`line+circle` は本体 `<line>` 直前に背面 `<line data-manmark-halo="true">`（`stroke={palette.manMarkStroke}`, `strokeWidth={1.5}`, `strokeOpacity={0.24}`, `strokeDasharray="1.4 1.2"`）を重ね描画する。
  2. **投影オーバーレイフィルター 3 種の廃止**:
     - `lofted-arrow-glow-25d`: 本体 `<path>` 直前へ 2 層の背面ハロー `<path data-lofted-arrow-halo="true">`（外層 `strokeWidth={8.4 * uiScale}` / `strokeOpacity={0.14}`、内層 `strokeWidth={5.4 * uiScale}` / `strokeOpacity={0.28}`）を重ね描画する。
     - `ball-rim-glow-25d`: `<defs>` に `<radialGradient id="ball-rim-halo-25d" cx="50%" cy="50%" r="50%">`（`0%` `#FFFFFF` `0.55` ➔ `68%` `#FFFFFF` `0.32` ➔ `100%` `#FFFFFF` `0`）を追加し、ボール球体 `<circle>` 直前に `<circle data-ball-rim-halo="true" cx={0} cy={0} r={r + 3.2 * uiScale} fill="url(#ball-rim-halo-25d)" />` を描画する。
     - `home-pin-shadow-25d`: `isHome` 時のみ本体シルエット直前に `<g data-home-pin-halo="true" transform={\`translate(0 ${1.5 * uiScale})\`}>` で人型シルエット（胴体 `<path>` + 頭部 `<circle>`）に沿った背面ソフトハロー 2 層（外層: `fill="none"`, `stroke={palette.homePlayerGlow}`, `strokeWidth={strokeWidth + 5.2 * uiScale}`, `strokeOpacity={0.22}` / 内層: `fill={palette.homePlayerGlow}`, `fillOpacity={0.22}`, `stroke={palette.homePlayerGlow}`, `strokeWidth={strokeWidth + 2.4 * uiScale}`, `strokeOpacity={0.42}`）を描画する。
  3. **テスト更新**: 既存テスト `projected-overlay-25d.test.tsx` L410 の `url(#lofted-arrow-glow-25d)` アサーションを `data-lofted-arrow-halo="true"` 検証へ完全置換する（旧フィルター ID の温存禁止）。

- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/components/pitch-surface-25d.tsx`
  - `video-studio/src/tactical-25d/components/pitch-tactical-layers-25d.tsx`
  - `video-studio/src/tactical-25d/components/projected-overlay-25d.tsx`
  - `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx`
  - `video-studio/src/tactical-25d/components/player-pin-25d.tsx`
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`

## 2. Implementation Phases

### Phase 1: ピッチ表面レイヤーの SVG ぼかしフィルター廃止
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/components/pitch-surface-25d.tsx` (PitchSurface25D, L70-L105)
  - `[MODIFY]` `video-studio/src/tactical-25d/components/pitch-tactical-layers-25d.tsx` (renderManMark / renderArrow, L42-L157)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx` (末尾ケース追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  ```tsx
  // pitch-surface-25d.tsx:
  //   <filter id="arrow-glow-25d"> および <filter id="manmark-glow-25d"> を <defs> から削除
  // pitch-tactical-layers-25d.tsx:
  //   renderManMark(mark, palette): filter属性を削除し data-manmark-halo="true" 背面ハローを追加
  //   renderArrow(arrow, palette): filter属性を削除し arrow.useGlow 時に data-arrow-halo="true" 背面ハロー2層を追加
  ```
  - 振る舞い仕様・境界条件:
    1. `pitch-surface-25d.tsx` から `arrow-glow-25d` / `manmark-glow-25d` の `<filter>` 定義を削除し、既存の `<radialGradient>` / `<linearGradient>` は維持する。
    2. `renderManMark` の `capsule` 時は本体 `<rect>` 直前に同一 `x`/`y`/`width`/`height`/`rx`/`ry` のハロー `<rect data-manmark-halo="true">`（`fill="none"`, `stroke={palette.manMarkStroke}`, `strokeWidth={1.65}`, `strokeOpacity={0.24}`）を描画する。`line+circle` 時は本体 `<line>` 直前にハロー `<line data-manmark-halo="true">`（`stroke={palette.manMarkStroke}`, `strokeWidth={1.5}`, `strokeOpacity={0.24}`, `strokeDasharray="1.4 1.2"`）を描画する。
    3. `renderArrow` の `arrow.useGlow` が `true` のときのみ、本体 `<path>` 直前に 2 層の `<path data-arrow-halo="true">`（外層 `strokeWidth * 3.4` / `strokeOpacity={0.14}`、内層 `strokeWidth * 2.0` / `strokeOpacity={0.28}`）を描画する。`arrow.useGlow` が `false` のときはハロー層を描画しない。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`（内部 `vi.mock` 禁止・`renderToStaticMarkup` 直接検証）:
    - `renders lightweight halo layers instead of SVG blur filters for glowing arrows and man-marks`:
      - 出力 HTML に `feGaussianBlur`・`arrow-glow-25d`・`manmark-glow-25d` が含まれないこと
      - `useGlow=true` の矢印描画時に `data-arrow-halo="true"` が 2 層描画されること
      - man-mark 描画時に `data-manmark-halo="true"` が描画されること
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/components/pitch-surface-25d.tsx video-studio/src/tactical-25d/components/pitch-tactical-layers-25d.tsx video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`

### Phase 2: 投影オーバーレイの SVG フィルター廃止（ロフト矢印・ボール・ホームピン）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/components/projected-overlay-25d.tsx` (ProjectedOverlay25D, L138-L205)
  - `[MODIFY]` `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx` (renderLoftedArrows / renderBall25D, L38-L115)
  - `[MODIFY]` `video-studio/src/tactical-25d/components/player-pin-25d.tsx` (renderPlayerPin, L85-L114)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  ```tsx
  // projected-overlay-25d.tsx:
  //   <filter id="home-pin-shadow-25d">, <filter id="lofted-arrow-glow-25d">, <filter id="ball-rim-glow-25d"> を削除
  //   <radialGradient id="ball-rim-halo-25d"> を <defs> に追加
  // ball-and-badges-25d.tsx:
  //   renderLoftedArrows: filter削除 + data-lofted-arrow-halo="true" 背面ハロー2層
  //   renderBall25D: filter削除 + data-ball-rim-halo="true" radialGradient背面円
  // player-pin-25d.tsx:
  //   renderPlayerPin: filter削除 + isHome時 data-home-pin-halo="true" 人型シルエット背面ハロー2層
  ```
  - 振る舞い仕様・境界条件:
    1. `projected-overlay-25d.tsx` `<defs>` から 3 種の `<filter>` を削除し、`<radialGradient id="ball-rim-halo-25d" cx="50%" cy="50%" r="50%">`（`0%` `#FFFFFF` `0.55`、`68%` `#FFFFFF` `0.32`、`100%` `#FFFFFF` `0`）を追加する。
    2. `renderLoftedArrows`: `filter="url(#lofted-arrow-glow-25d)"` を削除し、本体 `<path>` 直前に 2 層の `<path data-lofted-arrow-halo="true">`（外層 `strokeWidth={8.4 * uiScale}` / `strokeOpacity={0.14}`、内層 `strokeWidth={5.4 * uiScale}` / `strokeOpacity={0.28}`）を描画する。
    3. `renderBall25D`: `filter="url(#ball-rim-glow-25d)"` を削除し、球体 `<circle>` 直前に `<circle data-ball-rim-halo="true" cx={0} cy={0} r={r + 3.2 * uiScale} fill="url(#ball-rim-halo-25d)" />` を描画する。
    4. `renderPlayerPin`: 胴体パス文字列を `torsoPath` 定数へ抽出し、`filter={isHome ? 'url(#home-pin-shadow-25d)' : undefined}` を削除。`isHome` が `true` のときのみ本体シルエット直前へ `<g data-home-pin-halo="true" transform={\`translate(0 ${1.5 * uiScale})\`}>` を配置し、胴体 `<path d={torsoPath}>` + 頭部 `<circle cx={0} cy={headCy} r={headR}>` の外層（`fill="none"`, `stroke={palette.homePlayerGlow}`, `strokeWidth={strokeWidth + 5.2 * uiScale}`, `strokeOpacity={0.22}`, `strokeLinejoin="round"`）と内層（`fill={palette.homePlayerGlow}`, `fillOpacity={0.22}`, `stroke={palette.homePlayerGlow}`, `strokeWidth={strokeWidth + 2.4 * uiScale}`, `strokeOpacity={0.42}`, `strokeLinejoin="round"`）を描画する。アウェイ・中立選手には描画しない。
- **Concrete Test Cases**:
  - Phase 3 の `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx` にて全要素の描画構造とフィルター不在を検証する。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/components/projected-overlay-25d.tsx video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx video-studio/src/tactical-25d/components/player-pin-25d.tsx`
  - `npm --prefix video-studio run typecheck`

### Phase 3: 投影オーバーレイテスト更新と静止画品質確認
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx` (L385-L415 + 末尾ケース追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/components/projected-overlay-25d.tsx`
  - `video-studio/src/tactical-25d/components/ball-and-badges-25d.tsx`
  - `video-studio/src/tactical-25d/components/player-pin-25d.tsx`
- **Contract**:
  ```tsx
  // projected-overlay-25d.test.tsx:
  //   L410 の url(#lofted-arrow-glow-25d) アサーションを data-lofted-arrow-halo="true" へ更新
  //   新規テストで feGaussianBlur / feDropShadow 不在・ball-rim-halo-25d・home-pin-halo (homeのみ) を検証
  ```
  - 振る舞い仕様・境界条件:
    1. 既存テスト L410 の `expect(html).toContain('url(#lofted-arrow-glow-25d)')` を `expect(html).toContain('data-lofted-arrow-halo="true"')` に更新する。
    2. 新規テストケースで `feGaussianBlur`・`feDropShadow`・旧 3 フィルター ID が一切含まれないこと、`data-ball-rim-halo="true"` が `url(#ball-rim-halo-25d)` で描画されること、`data-home-pin-halo="true"` がホーム選手のみに描画されアウェイ選手には描画されないことを検証する。
    3. サンプルフレームで `npx --prefix video-studio remotion still src/index.ts TacticalBoard /tmp/footics-svg-opt-check.png --frame=30`（または `render:stills`）を実行し、レンダリング成功と画像出力を確認する（視覚的劣化が認められた場合は `TASK_BLOCKED` で理由を報告する）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`（内部 `vi.mock` 禁止・`renderToStaticMarkup` 直接検証）:
    - `renders lofted 3D arc arrow with stroke and arrowhead polygon when progress > 0.04`: `data-lofted-arrow-halo="true"` を含むこと
    - `replaces SVG blur/drop-shadow filters with lightweight halos for home pin, lofted arrow, and ball`:
      - `feGaussianBlur`, `feDropShadow`, `home-pin-shadow-25d`, `lofted-arrow-glow-25d`, `ball-rim-glow-25d` を含まないこと
      - `url(#ball-rim-halo-25d)` と `data-ball-rim-halo="true"` を含むこと
      - ホーム選手 1 名＋アウェイ選手 1 名のフレームで `data-home-pin-halo="true"` がちょうど 1 回だけ描画されること
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
  - `npm --prefix video-studio run typecheck`
