# TASK-226c: `video-studio` 2.5D Remotion コンポジション・フォント決定論ロード・`Root.tsx` 分岐・サンプル検証

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add TacticalBoard25DComposition, font loader, Root renderMode router, and 2.5D sample`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d): frame\s*\*\s*[0-9.]`
  - `rg(video-studio/src/tactical-25d): minWidth:\s*430`
  - `rg(video-studio/src): konva|react-konva|next/|dexie|@/lib/db`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **Colab 無改修互換**: `video-studio/src/Root.tsx` の既存 Composition ID は **`TacticalBoard`** のまま維持し、`meta.renderMode` により `TacticalBoardComposition`（`classic_2d`）と `TacticalBoard25DComposition`（`tactical_25d`）を内部ルーターで切り替えること。
  2. **描画レイヤー Z-Order 厳守**:
     - Layer 0: 背景 `#090A0E` ➔ 上部中央 `50% 22%` ラジアルビネット ➔ 右上ブランドロゴ（`wata`、`showSilhouette` は固定 OFF）
     - Layer 1 (2.5D 面): 12 分割芝ストライプ ➔ ピッチ内透かしロゴ ➔ 白線 ➔ L 字ブロック枠（グロー OFF）➔ Catmull-Rom 連結曲線（グロー OFF）➔ 危険エリア（赤）/ 利用エリア（明緑）➔ マンマーク（スカイブルー枠 / 両端〇線）➔ 矢印（パス実線 / 移動点線 / ドリブル波線）
     - Layer 2 (2D 投影): 直立選手ピン（`sy` 昇順：足元影 ➔ 二重破線フォーカスリング ➔ 人型本体）➔ ボール ➔ 点線リーダー線 ＆ 二重円アンカー
     - Layer 3 (最前面): HTML/CSS ネオンコールアウトカード（`fit-content`, `maxWidth: 78%`, 行数ベース下辺一致）
  3. **フォント決定論ロード**: `@remotion/google-fonts/NotoSansJP` と `@remotion/google-fonts/Inter` を `delayRender()` / `continueRender()` でロード完了待機してから描画すること（ネットワーク不可環境では安全フォールバックしつつ `continueRender` を必ず呼びタイムアウトさせない）。
  4. **Dumb View 原則**: コンポーネント内で幾何計算・FPS 計算を行わず、`evaluate25DFrame()`（`TASK-226b`）の算出結果をそのまま描画すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ピッチ白線レイアウト**: `layout.isHorizontal === false`（`4:5`, `9:16`, `1:1`）は縦ピッチ（横 12 分割芝、上下ペナルティエリア）、`layout.isHorizontal === true`（`16:9`）は横ピッチ（縦 12 分割芝、左右ペナルティエリア）を描画する。
  2. **選手ピンデザイン**: `home` は `#1D4ED8` 本体＋`#60A5FA` 極細フチ（`paintOrder: 'stroke fill'`）＋`feDropShadow(stdDeviation=2.6)`＋足元影 `0.32`、`away` は `#94A3B8`（`opacity: 0.45`、フチなし・グローなし・足元影 `0.12`）、`neutral` は `#CBD5E1`（`opacity: 0.55`、グローなし・足元影 `0.12`）。
  3. **ピン最小距離警告**: `TacticalBoard25DComposition` の初回マウント時（`useMemo` / 1 回限りの `useEffect`）に `validatePhasePinDistances()` を実行し、検出ペアがあれば `console.warn` でスライド番号・選手 ID を出力する（描画自体は止めない）。
  4. **プレビュー用 Composition 併設**: `Root.tsx` の主 Composition `TacticalBoard` に加え、ローカル確認用 `TacticalBoard25DPreview`（`defaultProps: sampleProject25d`）を併設する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/PitchSurface25D.tsx`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
  - `video-studio/src/tactical-25d/CalloutCards25D.tsx`
  - `video-studio/src/tactical-25d/fonts.ts`
  - `video-studio/src/TacticalBoard25DComposition.tsx`
  - `video-studio/src/Root.tsx`
  - `video-studio/src/sample-project-25d.json`

## 2. Implementation Phases

### Phase 1: Layer 1 ピッチ面 ＆ Layer 2 投影オーバーレイコンポーネント
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/PitchSurface25D.tsx` (~250 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (~210 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/geometry.ts`
- **Contract**:
  ```tsx
  export interface PitchSurface25DProps {
    readonly frameData: Evaluated25DFrame;
    readonly palette: Tactical25DPalette;
    readonly brand: ResolvedVideoBrandMark;
    readonly fontFamily: string;
  }
  export function PitchSurface25D(props: PitchSurface25DProps): React.JSX.Element;

  export interface ProjectedOverlay25DProps {
    readonly frameData: Evaluated25DFrame;
    readonly palette: Tactical25DPalette;
  }
  export function ProjectedOverlay25D(
    props: ProjectedOverlay25DProps,
  ): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `PitchSurface25D`: `div`（`left: (width - pitchW) / 2`, `top: (height - pitchH) / 2`, `width: pitchW`, `height: pitchH`, `transformOrigin: '50% 50%'`, `transform: frameData.cssPitchTransform`）内に `viewBox="0 0 100 100"` の SVG を配置し、Z-Order どおり「芝 12 分割 ➔ 透かしロゴ（`brand.visible` 時）➔ 白線 ➔ L 字ブロック枠（グロー OFF）➔ 連結曲線（グロー OFF）➔ 危険/利用エリア（楕円は赤/明緑ラジアルグラデーション＋`heatPulseScale`、矩形・多角形は半透明塗り＋破線枠角丸 `1.5`）➔ マンマーク（近接カプセル枠または遠距離両端〇線）➔ 矢印（`pass` 実線 / `move` 点線 / `dribble` 波線＋矢頭）」を描画する。
    2. `ProjectedOverlay25D`: フルキャンバス SVG（`width`, `height`）で、① `frameData.players`（Z ソート済）を足元 `(sx, sy)` アンカーの直立人型ピン（幅 `18 * pinScale`, 高さ `42 * pinScale`, `pinScale = depthScale * 0.95 * uiScale`）＋足元影＋二重破線フォーカスリング（`scale(1, 0.55) rotate(ringRotationDeg)`）で描画、② `frameData.ball` をピッチ投影点へ白黒アクセント付きで描画、③ `frameData.callouts` の点線リーダー（`strokeDasharray="4 6"`, カード下辺中央 `cardY + computeCalloutCardHalfHeight(lines.length, uiScale)` ➔ ターゲット投影点）＋二重円アンカーを描画する。
- **Concrete Test Cases**:
  - Phase 3 統合後の `npm --prefix video-studio run typecheck` および `npx remotion still` レンダリングで検証。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/PitchSurface25D.tsx video-studio/src/tactical-25d/ProjectedOverlay25D.tsx && npm --prefix video-studio run typecheck`

### Phase 2: Layer 3 ネオンコールアウトカード ＆ 決定論フォントローダ
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/CalloutCards25D.tsx` (~110 lines)
  - `[ADD]` `video-studio/src/tactical-25d/fonts.ts` (~75 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/geometry.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/package.json`
- **Contract**:
  ```tsx
  export interface CalloutCards25DProps {
    readonly callouts: readonly ResolvedCallout25D[];
    readonly palette: Tactical25DPalette;
    readonly uiScale: number;
    readonly fontFamily: string;
  }
  export function CalloutCards25D(props: CalloutCards25DProps): React.JSX.Element;

  export interface Loaded25DFonts {
    readonly displayFontFamily: string;
    readonly bodyFontFamily: string;
  }
  export function useTactical25DFonts(): Loaded25DFonts;
  ```
  - 振る舞い仕様・境界条件:
    1. `CalloutCards25D`: 固定 `minWidth: 430` を廃止し、`width: 'fit-content'`, `maxWidth: '78%'`, `boxSizing: 'border-box'` とする。`paddingY`・`lineHeight`・`fontSize`・`borderRadius` はすべて `uiScale` 比例かつ `computeCalloutCardHalfHeight()` と完全一致する定数を使用し、リーダー線始点とカード下辺の隙間をゼロにする。
    2. `phase === 'structure'` は枠 `#CBD5E1` / 文字 `#F8FAFC` / 影 `rgba(226,232,240,0.18)`、`phase === 'trigger'` は枠 `#FBFF00` / 文字 `#FBFF00` / 影 `rgba(251,255,0,0.50)`、背景共通 `rgba(9,10,14,0.94)`。
    3. `fonts.ts`: `@remotion/google-fonts/NotoSansJP`（weights `['400', '700', '900']`）と `@remotion/google-fonts/Inter`（weights `['700', '800']`）をロードし、`delayRender('Loading 2.5D fonts')` ➔ `waitUntilDone()`（失敗時・タイムアウト時も `catch` して安全に `continueRender(handle)`）で決定論的に待機する。
- **Concrete Test Cases**:
  - `npm --prefix video-studio run typecheck` がエラー 0 で通ること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/CalloutCards25D.tsx video-studio/src/tactical-25d/fonts.ts && npm --prefix video-studio run typecheck`

### Phase 3: `TacticalBoard25DComposition.tsx`, `Root.tsx` ルーター分岐 ＆ 2.5D サンプル JSON
- **Target Files**:
  - `[ADD]` `video-studio/src/TacticalBoard25DComposition.tsx` (~135 lines)
  - `[MODIFY]` `video-studio/src/Root.tsx` (`RemotionRoot`, L1-L32)
  - `[ADD]` `video-studio/src/sample-project-25d.json` (~240 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-video-adapter.ts`
  - `video-studio/src/TacticalBoardComposition.tsx`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/pin-validator.ts`
  - `video-studio/src/sample-project.json`
- **Contract**:
  ```tsx
  // TacticalBoard25DComposition.tsx
  export function TacticalBoard25DComposition(
    props: TacticalVideoProps,
  ): React.JSX.Element;

  // Root.tsx 内部ルーター
  function TacticalBoardRouter(props: TacticalVideoProps): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `TacticalBoard25DComposition`: `useCurrentFrame()` と `useVideoConfig()` から `timeSec = frame / fps`、`totalSec = durationInFrames / fps` を算出し、`evaluate25DFrame()` を呼んで Layer 0（背景・上部中央ビネット・右上ロゴ `wata`）➔ Layer 1（`PitchSurface25D`）➔ Layer 2（`ProjectedOverlay25D`）➔ Layer 3（`CalloutCards25D`）の順で描画する。
    2. `validatePhasePinDistances()` を 1 回だけ実行し、警告があれば `console.warn` へスライド番号・選手 ID を出力する。
    3. `Root.tsx`: 既存 Composition ID `TacticalBoard` の `component` を `TacticalBoardRouter` に差し替える。`TacticalBoardRouter` は `resolveTacticalVideoMetadata(props).renderMode === 'tactical_25d'` なら `TacticalBoard25DComposition`、それ以外は既存 `TacticalBoardComposition` を描画する。併せて検証用 Composition `TacticalBoard25DPreview`（`defaultProps: sampleProject25d`）を配置する。
    4. `sample-project-25d.json`: `DomainTacticalProject` 形式で `videoPreset: { renderMode: 'tactical_25d', theme: 'blue_charcoal_v2', cameraPreset: 'auto_cinematic', brand: { prefix: 'wa', rest: 'ta', visible: true }, autoSlideLabelCard: false }`、`aspectRatio: '4:5'`、3 スライド構成。自チーム 5 人・相手 5 人・フォーメーション連結線（4 選手）・L 字ブロック枠（`buildup`）・選手追従危険エリア（`danger`, `targetPlayerId`）・利用エリア（`space`）・マンマーク近接（`d <= 18`）＆遠距離（`d > 18`）・矢印 3 種（`pass`, `move`, `dribble`）・フォーカスリング・`structure` / `trigger` コールアウトをすべて網羅し、ピン重なり警告が出ない配置にする。
- **Concrete Test Cases**:
  - `cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project.json` が `TacticalBoard` を `1920x1080`, `60fps`（既存 2D 互換）で解決すること。
  - `cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project-25d.json` が `TacticalBoard` を `1080x1350`, `60fps` で解決すること。
  - `cd video-studio && npx remotion still src/index.ts TacticalBoard out/preview-25d-4x5.png --props=src/sample-project-25d.json --frame=120` が exit code 0 で代表フレーム PNG を出力すること。
- **Verification**:
  - `bun run ai:check video-studio/src/TacticalBoard25DComposition.tsx video-studio/src/Root.tsx && npm --prefix video-studio run typecheck`
