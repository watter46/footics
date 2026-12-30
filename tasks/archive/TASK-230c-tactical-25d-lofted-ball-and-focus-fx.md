# TASK-230c: 2.5D 浮き球放物線（影分離）＆ フォーカス強調刷新 (P1-後半)

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): render lofted ball parabolic arc and upgraded focus spotlight badges`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential)
  - Wave 2: Phase 2 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/ProjectedOverlay25D.tsx): strokeWidth=\{1\.6 \* uiScale\}`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. 浮き球（`lofted === true`、または長距離 `>= 28` pitch units の `arc` 移動）の移動中、ボール本体が `sin(π * t)` に応じて画面上方向へ浮く一方、地面の影は常にピッチ面座標 `(ball.screenX, ball.screenY)` に留まること。
  2. フォーカス強調選手（`focusPlayerIds` / `highlightRing === true`）は、引き画角でも一目で判別できる「足元ラジアルグロー＋太めパルスリング＋識別バッジ（背番号または短名）」を備えること。
  3. フォーカス選手が 1〜3 名のビートでは非フォーカス選手を軽度ディミング（`0.8`）し、フォーカス指定なし（0 名）または 4 名以上のときは通常不透明度（`1.0`）を維持すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **浮き球放物線計算 (`timeline-25d.ts`)**:
     - `timelineFrame.isPaused === false` かつ `transitionSourceSlide` / `transitionTargetSlide` が存在するとき、移動距離 `distPitch`（`pitch-local 0..100` 空間）を算出。
     - `const isLofted = targetBall.trajectory?.lofted === true || (distPitch >= 28 && targetBall.trajectory?.type !== undefined && targetBall.trajectory.type !== 'straight');`
     - `loftNormalized = isLofted ? Math.sin(Math.PI * timelineFrame.easedProgress) : 0`
     - `maxLoftPx = Math.min(88, Math.max(36, distPitch * 1.15)) * proj.depthScale * layout.uiScale`
     - `loftHeightPx = loftNormalized * maxLoftPx`
  2. **識別バッジラベル解決 (`timeline-25d.ts`)**:
     - フォーカス対象選手（`highlightRing === true`）に対して `focusBadgeLabel` を生成する（`shirtNo !== undefined ? String(shirtNo) : shortLastName(name)`、`shortLastName` はスペース区切り末尾語を最大 10 文字へ整形）。非フォーカス選手は `undefined`。
  3. **非フォーカス選手のディミング (`timeline-25d.ts`)**:
     - ピッチ上のフォーカス選手数 `focusCount` が `1 <= focusCount && focusCount <= 3` のとき、非フォーカス選手の `opacity` へ `0.8` を乗算する。
  4. **パルスリング＆スポットライト (`ProjectedOverlay25D.tsx`)**:
     - 足元にラジアルグラデーション（`palette.triggerPrimary` 中心不透明度 `0.42` ➔ 外縁 `0`）の楕円スポットライトを追加。
     - パルスリング線幅を `2.8 * uiScale`（内側）および `1.8 * uiScale`（外側）へ引き上げ、`frameData.heatPulseScale` で脈動させる。
     - 識別バッジは頭上（`y = headCy - headR - 10 * uiScale`）にダーク背景ピル（`palette.cardBg` + `palette.triggerPrimary` 枠線）＋白太字（`13 * uiScale` 相当）で描画する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`

## 2. Implementation Phases

### Phase 1: 浮き球高さ・フォーカスバッジ・非フォーカスディミング解決（`timeline-25d.ts`）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (ResolvedPlayerPin25D / ResolvedBall25D / evaluate25DFrame, L65-L125, L680-L757)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-entities.ts`
- **Contract**:
  ```ts
  // ResolvedPlayerPin25D に追加:
  //   readonly focusBadgeLabel?: string;
  // ResolvedBall25D に追加:
  //   readonly loftHeightPx: number;
  //   readonly loftNormalized: number; // 0..1 (影の縮小・薄化用)
  ```
  - 振る舞い仕様・境界条件:
    1. `loftHeightPx`: 静止中（`isPaused === true`）またはグラウンダー（`lofted !== true` かつ短距離/直線）のときは `0`。浮き球移動中の中間（`easedProgress === 0.5`）で最大値（`> 30px`）を取り、始点（`0`）と終点（`1`）で `0` に戻ること。
    2. `focusBadgeLabel`: `highlightRing === true` かつ `shirtNo !== undefined` なら `String(shirtNo)`、`shirtNo` なしなら `name` の末尾語を最大 10 文字に短縮した文字列、両方なければ `undefined`。
    3. 非フォーカス選手ディミング: `focusCount` が `1..3` のとき非フォーカス選手 `opacity = baseOpacity * 0.8`、フォーカス選手 `opacity = baseOpacity`。`focusCount === 0` または `>= 4` は全員 `baseOpacity`。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O）:
    - `ball.trajectory = { type: 'custom', lofted: true }` の移動スライドで `easedProgress = 0.5` 地点 ➔ `frame.ball.loftHeightPx > 30`、`loftNormalized` が `1.0` 近傍；静止区間では `loftHeightPx === 0`。
    - フォーカス選手 2 名（`p1: shirtNo=20`, `p2: name="Cole Palmer"`（`shirtNo` なし））と非フォーカス選手 1 名（`p3`）のフレーム ➔ `p1.focusBadgeLabel === '20'`, `p2.focusBadgeLabel === 'Palmer'`, `p3.focusBadgeLabel === undefined`, `p3.opacity` が `0.8` 近傍、`p1.opacity === 1`。
    - フォーカス選手 0 名のフレーム ➔ 全員 `opacity === 1`。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 2: 浮き球＆影分離・スポットライト＆パルスリング＆識別バッジ描画（`ProjectedOverlay25D.tsx`）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (renderPlayerPin / ProjectedOverlay25D, L1-L236)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx` (~90 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. **ボールの影分離**: 地面影 `<ellipse>` は `cy = r * 0.35` に固定し、高さ `loftNormalized` に応じて `rx = r * 1.1 * (1 - 0.32 * loftNormalized)`, `fillOpacity = 0.38 * (1 - 0.45 * loftNormalized)` へ変化させる。ボール本体 `<circle>` 2 枚は `cy = -r * 0.6 - ball.loftHeightPx` へ持ち上げて描画する。
    2. **足元スポットライト＆パルスリング**: `<defs>` に `focus-spotlight-25d` ラジアルグラデーションを追加し、`player.highlightRing === true` の選手足元へグロー楕円＋太さ `2.8 * uiScale` のパルスリング（`heatPulseScale` 連動）を描画する。
    3. **識別バッジ**: `player.highlightRing && player.focusBadgeLabel` のときのみ頭上にピル型 `<rect>` + `<text>` バッジを描画する（非フォーカス選手には描画しない）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`（内部 `vi.mock` 禁止・React レンダー結果の SVG 属性検証）:
    - `ball.loftHeightPx = 45, loftNormalized = 1` を渡して描画 ➔ 影 `<ellipse>` の `cy` は地上付近（`> 0`）のまま、ボール `<circle>` の `cy` が `-45` より上（`< -45`）に分離していること。
    - `highlightRing = true, focusBadgeLabel = '20'` の選手を描画 ➔ 識別バッジテキスト `20` とラジアルグロー参照（`url(#focus-spotlight-25d)`）と太めパルスリング（`strokeWidth >= 2.5`）が存在すること。
    - `highlightRing = false` の選手には識別バッジが出力されないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
