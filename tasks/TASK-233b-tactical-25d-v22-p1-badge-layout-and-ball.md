# TASK-233b: 2.5D戦術動画 v2.2 P1（8方向障害物回避ラベル配置・ジッター防止・五角形スピンボール刷新）

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): add 8-direction obstacle-avoiding focus badges and pentagon spinning ball`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential new pure layout module)
  - Wave 2: Phase 2 (sequential timeline ball spin / landing / preferred badge slots)
  - Wave 3: Phase 3 (sequential ProjectedOverlay25D integration & ball SVG refresh)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/ProjectedOverlay25D.tsx): const r = 6\.2 \* ball\.depthScale`
  - `rg(video-studio/src/tactical-25d/ProjectedOverlay25D.tsx): FOCUS_BADGE_MAX_UP_STEPS`

## 1. Architectural Invariants & Design Decisions
- **Dependencies**: `TASK-233a` 完了後に実行。
- **Invariants (壊してはいけない前提条件)**:
  1. **循環依存ゼロ**: `focus-badge-layout.ts` は `callout-metrics.ts` のみを import し、`timeline-25d.ts` および `ProjectedOverlay25D.tsx` への逆参照を持たない（最小構造型インターフェースで受ける）。
  2. **Remotion 並列レンダリング完全決定論**: フレーム間ジッター防止に React `useRef` やミュータブルキャッシュを使わない。各ビートの停止代表時点（`pauseMs` 中盤）で純粋に計算した `preferredBadgeSlots` を `Evaluated25DFrame` に載せ、ヒステリシス割引（`-80`）で安定化する。
  3. **コールアウト引き出し線の整合**: `ProjectedOverlay25D.tsx` は `resolveFocusBadgeLayouts` と `FocusBadgeBox25D` を `focus-badge-layout.ts` から re-export し、`resolveCalloutLeaderEndpoint` が 8 方向のどのスロットに配置されたバッジとも干渉せず外側で止まること。
  4. **旧配置・旧ボール描画の完全撤去**: 真上固定の上積みロジック（`FOCUS_BADGE_MAX_UP_STEPS`）および白丸＋中央1黒点の旧ボール描画（`r = 6.2`）は完全削除し、フォールバック分岐を残さない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **8 方向候補スロットとバイアス・ペナルティ重み**:
     - スロット順と位置バイアス: `'top' (0)` → `'top_left' (10)` → `'top_right' (10)` → `'left' (20)` → `'right' (20)` → `'bottom' (30)` → `'bottom_left' (30)` → `'bottom_right' (30)`。
     - 障害物ペナルティ重み:
       - 最優先 `1000`: 全フォーカス選手のピン本体矩形（自他すべて）、ボール現在位置＋着弾点（半径 `22 * uiScale`）、浮き球矢印先端 `(headX, headY)`（半径 `20 * uiScale`）。
       - 高優先 `500`: 配置済み他フォーカスバッジ（余白 `padX = 6 * uiScale`, `padY = 4 * uiScale` 込み）、画面端はみ出し（`500 + overflowPx * 20`）、上部コールアウト矩形、アクティブな `danger` / `exploited` ゾーンの中心 50% 領域。
       - 中優先 `120`: 非フォーカス選手のピン本体矩形。
     - 各交差障害物につき `weight * (1 + 0.5 * overlapAreaRatio)` を加算し、全候補が障害物に触れる超密集局面でも最小重なり位置を安定選択する。
     - ヒステリシス: `options.preferredSlots?.get(player.id) === slot` のとき総コストから `80` を減算する（ピン本体 `1000` やバッジ `500` を上回らず、微小ドリフトによる `10〜30` のバイアス差での揺れのみ抑止する）。
  2. **退避時の極短コネクタ線**:
     - `slot === 'top'` のときは `connector: undefined`（線なし）。
     - `slot !== 'top'` のときは、バッジ外周のピン中心 `(player.screenX, player.screenY - h * 0.5)` に最も近い点 `(x1, y1)` からピン中心方向へ長さ `clamp(dist - pinClearance, 8 * uiScale, 14 * uiScale)` の `(x2, y2)` を算出し、`strokeWidth = 1.2 * uiScale`・`strokeOpacity = 0.65` で描画する。
  3. **ボール描画仕様（P1-2）**:
     - 基準半径: `r = 8.0 * ball.depthScale * ball.sizeScale * uiScale`。
     - 回転角 `spinAngleDeg`: 移動中は `(distPitch * timelineFrame.easedProgress * 12) % 360`（ピッチ距離 10 あたり 120°）、移動完了後の停止中は着弾最終角 `(prevDistPitch * 12) % 360` を維持して巻き戻りを防ぐ（前スライドなし時は `0`）。
     - 地面影: `shadowScale = 1 - 0.35 * ball.loftNormalized`、`fillOpacity = 0.62 - 0.30 * ball.loftNormalized`（接地 `0.62` → 浮き球頂点 `0.32`）。
     - SVG デザイン: 球体中心 `(0, ballCy)` に `<g transform="translate(0 ballCy)">` を配置し、`<radialGradient id="ball-sphere-25d">`（白ベース `#FFFFFF → #F1F5F9 → #CBD5E1`）、`<filter id="ball-rim-glow-25d">`（白系微グロー）、`<clipPath>` 内に `<g transform="rotate(spinAngleDeg)">` で中央五角形＋外周 5 方向五角形（`#0F172A`）＋ 5 本シーム線（`#64748B`）を描画する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/focus-badge-layout.ts` [ADD]
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`

## 2. Implementation Phases

### Phase 1: 8 方向障害物回避・コネクタ線・ヒステリシス配置モジュールの新設
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/focus-badge-layout.ts` (~240 lines)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts` (~180 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/callout-metrics.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (L15-L95, pin & badge constants)
- **Contract**:
  ```ts
  export type FocusBadgeSlot25D =
    | 'top' | 'top_left' | 'top_right' | 'left' | 'right'
    | 'bottom' | 'bottom_left' | 'bottom_right';

  export interface FocusBadgeConnector25D {
    readonly x1: number; readonly y1: number;
    readonly x2: number; readonly y2: number;
  }

  export interface FocusBadgeBox25D {
    readonly playerId: string; readonly label: string;
    readonly slot: FocusBadgeSlot25D;
    readonly cx: number; readonly cy: number;
    readonly width: number; readonly height: number;
    readonly top: number; readonly bottom: number;
    readonly left: number; readonly right: number;
    readonly connector?: FocusBadgeConnector25D;
  }

  export interface FocusBadgeLayoutOptions25D {
    readonly canvasWidth: number; readonly canvasHeight: number;
    readonly ball?: BadgeLayoutBallInput | null;
    readonly loftedArrows?: readonly { readonly headX: number; readonly headY: number }[];
    readonly areaZoneCenters?: readonly { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number }[];
    readonly callouts?: readonly { readonly lines: readonly string[]; readonly screenX: number; readonly screenY: number; readonly slideUpOffsetPx: number }[];
    readonly preferredSlots?: ReadonlyMap<string, FocusBadgeSlot25D>;
  }

  export function getPinMetrics(player: Pick<BadgeLayoutPlayerInput, 'depthScale'>, uiScale: number): PinMetrics;
  export function resolveFocusBadgeLayouts(
    players: readonly BadgeLayoutPlayerInput[],
    uiScale: number,
    options: FocusBadgeLayoutOptions25D,
  ): ReadonlyMap<string, FocusBadgeBox25D>;
  ```
  - 振る舞い仕様・境界条件:
    1. `PIN_BASE_WIDTH = 18`, `PIN_BASE_HEIGHT = 42`, `FOCUS_BADGE_FONT_BASE = 19`, `FOCUS_BADGE_HEIGHT_BASE = 26`, `FOCUS_BADGE_MIN_WIDTH_BASE = 30`, `FOCUS_BADGE_PAD_X_BASE = 18` を同モジュールで定義・export する（`ProjectedOverlay25D.tsx` と単一ソース共有）。
    2. 障害物がない単独選手はバイアス `0` の `'top'` に配置され、`connector` は `undefined`。
    3. 全フォーカス選手のピン本体矩形（`left = screenX - w * 0.65`, `right = screenX + w * 0.65`, `top = screenY - h - 2 * uiScale`, `bottom = screenY + 4 * uiScale`）を重み `1000` で登録し、2 選手が縦に並んだ場合に手前選手のラベルが背後選手のピン本体を避けて左右または下側スロットへ退避する。
    4. ボール現在地 `(ball.screenX, ball.screenY - 8.0 * ball.depthScale * ball.sizeScale * uiScale * 0.6 - ball.loftHeightPx)`、地面影/着弾点（`ball.landingScreenX/Y` があればそちらも）を半径 `22 * uiScale`・重み `1000` で回避する。浮き球矢印先端 `(headX, headY)` を半径 `20 * uiScale`・重み `1000` で回避する。
    5. 配置済み他フォーカスバッジ（`padX = 6 * uiScale`, `padY = 4 * uiScale`）・画面端（左右 `12 * uiScale`、上 `24 * uiScale`、下 `12 * uiScale`）・コールアウトカード矩形・ゾーン中心 50% 矩形を重み `500` で回避し、非フォーカス選手ピン本体を重み `120` で回避する。
    6. `slot !== 'top'` のとき、`connector` 長さが `8 * uiScale` 〜 `14 * uiScale` の範囲に収まること。
    7. `preferredSlots` 指定スロットには `-80` のヒステリシス割引を与え、障害物が小さい局面でのスロット反転を防ぐ。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`（純粋関数 I/O テスト・内部 `vi.mock` 禁止）:
    - `places single unobstructed player badge directly above pin without connector`: 障害物ゼロ ➔ `slot === 'top'`, `connector === undefined`。
    - `avoids back player pin body when two focus players are vertically aligned`: 奥選手 `(500, 540)` と手前選手 `(500, 600)` の縦並び 2 選手で、手前選手のバッジ矩形が奥選手のピン本体矩形と重ならない（`slot !== 'top'` かつ `connector` が長さ `8..14` で生成される）こと。
    - `avoids ball, landing point, lofted arrow head, callout, and area zone center`: 真上にボールまたは浮き球矢印先端またはゾーン中心があるとき `'top'` を避けて低コスト方向へ退避すること。
    - `keeps badge inside canvas bounds near top/left/right screen edges`: 画面上端付近（`screenY = 40`）や左端付近（`screenX = 20`）で画面外へはみ出さないこと。
    - `prevents slot jitter via preferredSlots hysteresis`: `preferredSlots` に `'left'` を指定時、`'top'` に微小障害物がない場合でもコスト差（`20 - 80 < 0`）で `'left'` を維持し、`'left'` に重み `1000` のピン本体が重なった場合のみ別スロットへ切替わること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/focus-badge-layout.ts video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`

### Phase 2: タイムラインへのボールスピン角・着弾点・ビート代表ラベルスロット算出追加
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (ResolvedBall25D, Evaluated25DFrame, evaluate25DFrame, L133-L143, L191-L208, L975-L1119)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/focus-badge-layout.ts`
- **Contract**:
  ```ts
  // ResolvedBall25D へ追加:
  //   readonly spinAngleDeg: number;
  //   readonly landingScreenX?: number;
  //   readonly landingScreenY?: number;

  // Evaluated25DFrame へ追加:
  //   readonly preferredBadgeSlots: ReadonlyMap<string, FocusBadgeSlot25D>;
  ```
  - 振る舞い仕様・境界条件:
    1. **ボール `spinAngleDeg` と着弾点**:
       - 移動トランジション中（`!timelineFrame.isPaused && transitionSourceSlide && transitionTargetSlide`）: `distPitch = Math.hypot(dstBallPitch.x - srcBallPitch.x, dstBallPitch.y - srcBallPitch.y)`、`spinAngleDeg = (distPitch * timelineFrame.easedProgress * 12) % 360`。着弾点 `landingProj = projectPitchToScreen(dstBallPitch, camera, layout)` を `landingScreenX: landingProj.sx, landingScreenY: landingProj.sy` に格納する。
       - 停止中（`timelineFrame.isPaused`）: `activeSpan` の直前スライド `phase.slides[activeSpan.slideIndex - 1]` が存在すればそのボール移動距離 `prevDistPitch` から `spinAngleDeg = (prevDistPitch * 12) % 360`（着弾時の最終回転角を維持）、なければ `0`。`landingScreenX / landingScreenY` は `undefined`。
    2. **ビート代表フレーム基準の `preferredBadgeSlots` 算出**:
       - `activeSpan` の代表時点 `repTimeSec`: `pauseSec = Math.max(0, activeSpan.endSec - activeSpan.startSec - activeSpan.transitionSec)` とし、`pauseSec > 0 ? activeSpan.startSec + activeSpan.transitionSec + pauseSec * 0.5 : activeSpan.startSec + (activeSpan.endSec - activeSpan.startSec) * 0.5`（静止画プレビュー基準時点と一致）。
       - `repCamera = sampleCamera25D({ timeSec: repTimeSec, totalSec, cameraPreset, layout, phase, cameraOverrides: overlayOverrides?.camera })` で `activeSpan.slide` のピッチ上選手・ボール・ゾーン中心を投影し、`resolveFocusBadgeLayouts` を呼んで `playerId -> box.slot` の `Map<string, FocusBadgeSlot25D>` を `preferredBadgeSlots` として返す（フォーカスバッジ対象が 0 人のときは空 Map）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 `evaluate25DFrame` I/O テスト・内部 `vi.mock` 禁止）:
    - `advances ball spinAngleDeg proportionally to travel distance and preserves final angle on pause`: ピッチ距離 `d` のボール移動において、`easedProgress = 0.5` で `spinAngleDeg` が `(d * 0.5 * 12) % 360`、`pause` 突入後に `(d * 12) % 360` となり巻き戻らないこと。移動中に `landingScreenX / landingScreenY` が着弾点投影座標と一致すること。
    - `produces deterministic preferredBadgeSlots from the beat pause midpoint`: 同一ビートの複数時刻（微小カメラドリフトあり）で同一の `preferredBadgeSlots` Map が返ること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 3: `ProjectedOverlay25D.tsx` への 8 方向ラベル・コネクタ線・`focusBadgeOpacity`・五角形スピンボール統合
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (imports, re-exports, SVG defs, ball rendering, focus badges and connectors, L1-L185, L385-L565)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/focus-badge-layout.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  ```ts
  // ProjectedOverlay25D.tsx から re-export 維持:
  export {
    resolveFocusBadgeLayouts,
    type FocusBadgeBox25D,
    type FocusBadgeConnector25D,
    type FocusBadgeLayoutOptions25D,
    type FocusBadgeSlot25D,
  } from './focus-badge-layout';
  ```
  - 振る舞い仕様・境界条件:
    1. **8 方向ラベル配置・コネクタ線・`focusBadgeOpacity` 適用**:
       - `ProjectedOverlay25D` 内の旧 `resolveFocusBadgeLayouts` / `makeBadgeBox` / `badgesOverlap` / `getPinMetrics` / 旧定数を削除し、`focus-badge-layout.ts` から import する。
       - `frameData.areaZones` を `projectPitchToScreen` で画面投影して `areaZoneCenters`（中心と投影半径）を構築し、`resolveFocusBadgeLayouts(players, uiScale, { canvasWidth: width, canvasHeight: height, ball, loftedArrows, areaZoneCenters, callouts, preferredSlots: frameData.preferredBadgeSlots })` を呼び出す。
       - `focusBadgeOpacity = frameData.focusBadgeOpacity` が `<= 0.001` のときはフォーカスバッジ層（コネクタ線含む）を描画しない。それ以外は各バッジ `<g>` の `opacity={(player?.opacity ?? 1) * focusBadgeOpacity}` を適用する。
       - `box.connector` が存在するとき（`slot !== 'top'`）のみ `<line data-focus-badge-connector={box.playerId} x1={...} y1={...} x2={...} y2={...} stroke={palette.triggerPrimary} strokeWidth={1.2 * uiScale} strokeOpacity={0.65} strokeLinecap="round" />` をバッジの背後に描画する。
    2. **五角形サッカーボール SVG・サイズ拡大・スピン回転・地面影改善（P1-2）**:
       - 基準半径: `r = 8.0 * ball.depthScale * ball.sizeScale * uiScale`。
       - 地面影: `shadowScale = 1 - 0.35 * ball.loftNormalized`、`shadowOpacity = 0.62 - 0.30 * ball.loftNormalized`、`<ellipse data-ball-shadow="true" cx={0} cy={r * 0.35} rx={r * 1.15 * shadowScale} ry={r * 0.44 * shadowScale} fill="#000000" fillOpacity={shadowOpacity} />`。
       - `<defs>` に `<radialGradient id="ball-sphere-25d">`（`#FFFFFF → #F1F5F9 → #CBD5E1`）と `<filter id="ball-rim-glow-25d">`（白系 `feDropShadow`）を追加。
       - 球体グループ `<g data-ball-25d="true" transform={`translate(0 ${ballCy})`} filter="url(#ball-rim-glow-25d)">`:
         - `<clipPath id="ball-clip-25d"><circle cx={0} cy={0} r={r} /></clipPath>`
         - ベース球体 `<circle cx={0} cy={0} r={r} fill="url(#ball-sphere-25d)" />`
         - クリップ＋回転グループ `<g clipPath="url(#ball-clip-25d)"><g data-ball-spin={ball.spinAngleDeg.toFixed(1)} transform={`rotate(${ball.spinAngleDeg})`}>` 内に、中央正五角形 `<polygon>`（半径 `r * 0.38`, `fill="#0F172A"`）、外周 5 方向五角形 `<polygon>`（距離 `r * 0.96`, 半径 `r * 0.36`, `fill="#0F172A"`）、5 本のシーム線 `<line>`（`stroke="#64748B"`, `strokeWidth={Math.max(0.6, r * 0.08)}`）を描画。
         - 外枠輪郭 `<circle cx={0} cy={0} r={r} fill="none" stroke="#0F172A" strokeWidth={Math.max(0.9, r * 0.14)} />`。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`（`renderToStaticMarkup` 直接検証・内部 `vi.mock` 禁止）:
    - 既存 `createBaseFrame` へ `focusBadgeOpacity: 1`, `preferredBadgeSlots: new Map()` を同期追加し、`resolveFocusBadgeLayouts` 呼び出し箇所を新シグネチャ `{ canvasWidth, canvasHeight }` へ更新する。
    - 既存ボールテストを更新・拡張: `r = 8.0 * depthScale * sizeScale * uiScale` であること、`<polygon` 五角形パネルが 6 枚（中央1＋外周5）描画されること、`rotate(${spinAngleDeg})` が含まれること、接地時影 `fill-opacity="0.62"`・浮き球頂点（`loftNormalized: 1`）影 `fill-opacity="0.32"` かつ `rx` が縮小すること、球体グループが `translate(0 ...)` で `-loftHeightPx` 以上上方へ離隔すること。
    - `renders short connector line only when focus badge relocates away from top slot`: 縦並び 2 選手をレンダリングし、退避側選手に `data-focus-badge-connector` が出力され、真上配置選手には出力されないこと。
    - `applies focusBadgeOpacity dimming and hides badge layer when opacity is 0`: `focusBadgeOpacity: 0.3` でバッジ `<g>` の `opacity` が `0.3`、`focusBadgeOpacity: 0` で `data-focus-badges-layer` が HTML に含まれないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
