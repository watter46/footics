# TASK-226b: `video-studio` 2.5D 純粋計算エンジン（パレット・投影・幾何・バリデータ・タイムライン）

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add pure 2.5D projection, geometry, pin validator, and FPS-independent timeline engine`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d): frame\s*\*\s*[0-9.]`
  - `rg(video-studio/src/tactical-25d): konva|react-konva|next/|dexie|@/lib/db`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **FPS 非依存（`timeSec` 単一基準）**: リング回転（`angleDeg = (timeSec * 66) % 360`）・ヒートパルス（`1 + Math.sin(timeSec * 7.5) * 0.08`）・矢印伸長・フェード・カメラ補間はすべて `timeSec = frame / fps` を入力とし、フレーム番号直接乗算を全面禁止する。
  2. **2.5D 投影と CSS 3D 変換の完全一致**: CSS 変換式は `perspective(${perspective}px) translate3d(${tx}px, ${ty}px, 0px) scale(${scale}) rotateX(${rotateX}deg) rotateZ(${rotateZ}deg)` とし、`projectPitchToScreen()` の演算順序（`rotateZ` ➔ `rotateX` ➔ `scale + translate` ➔ `perspective`）と完全一致させること。
  3. **解像度比例スケーリング**: PoC の `720×1280` 固定 px を廃止し、`uiScale`・`pitchW`・`pitchH`・`perspective` を出力キャンバス寸法 `(width, height)` から決定論的に導出すること。
  4. **純粋関数分離（React/DOM 依存ゼロ）**: 本タスクのすべてのモジュールは Remotion/React コンポーネントへ依存しない純粋 TypeScript とし、高速な単体テストを可能にする。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **座標系変換 (`screenNormToPitchLocal`)**: `getScreenPitchBounds(aspectRatio)` を使い、`px = ((sx - bounds.xMin) / bounds.xSpan) * 100`, `py = ((sy - bounds.yMin) / bounds.ySpan) * 100`。ゾーン寸法も `width / bounds.xSpan * 100`, `height / bounds.ySpan * 100` でスケーリングする。
  2. **アスペクト比別ピッチレイアウト (`resolvePitchLayout25D`)**:
     - `uiScale = Math.min(width / 720, height / 1280)`（ただし `16:9` 横長は `Math.min(width / 1280, height / 720)`）。
     - 縦長・スクエア（`4:5`, `9:16`, `1:1`）: 縦向きピッチ（`isHorizontal: false`、`pitchW / pitchH = 2 / 3` 維持）。`9:16` は `pitchW = 520 * uiScale, pitchH = 780 * uiScale`、`4:5` / `1:1` は `pitchH = height * 0.62`, `pitchW = pitchH * (2 / 3)` で画面に余裕を持って収める。
     - 横長（`16:9`）: 横向き 2.5D ピッチ（`isHorizontal: true`、`pitchW / pitchH = 3 / 2`、`pitchH = height * 0.58`, `pitchW = pitchH * 1.5`、攻撃方向 左→右維持）。
     - `perspective = 1100 * uiScale`。`tx / ty` もすべて `uiScale` を乗じる。
  3. **`auto_cinematic` カメラ曲線**: `totalSec` 比率 `[0, 0.1875, 1.0]` で `{ rotateX: 54, rotateZ: -20, scale: 1.08, tx: 0, ty: 24 }` ➔ `{ rotateX: 43, rotateZ: -1, scale: 0.98, tx: 0, ty: 18 }` ➔ `{ rotateX: 39, rotateZ: 9, scale: 0.96, tx: 0, ty: 14 }`（`easeInOutCubic`、`tx/ty` は `uiScale` 乗算、`16:9` 横長時は `rotateZ` を抑制 `[-8, 0, 4]`・`rotateX` `[46, 38, 35]` で見切れを防止）。`static_tilt` は `{ rotateX: 43, rotateZ: 0, scale: 0.98, tx: 0, ty: 16 * uiScale }` 固定。`director_track` は `phase.directorCamera` の補間値（`tilt/yaw/zoom/panX/panY`）を 2.5D カメラへ写像。
  4. **矢印 3 種別・手前止め・マンマーク距離境界**:
     - マンマーク判定: `arrowType === 'defend' || (startMarker === 'dot' && endMarker === 'dot')`。2 選手間距離 `d <= 18`（ピッチローカル単位）は角丸カプセル枠（`kind: 'capsule'`）、`d > 18` は両端〇（半径 `1.1`）連結線（`kind: 'link'`）。
     - 矢印終点オフセット: `targetPlayerId` 指定時または任意ピッチ選手との距離 `<= 5.0` 時に終点を `3.2` 単位手前へ短縮（`shortenEnd`）。
     - 矢印スタイル: `pass`＝実線、`move | run | generic`＝点線（`strokeDasharray: '1.1 1.4'`、`0..progress` サブパス切り出しで点線パターンのまま伸長）、`dribble`＝法線方向へ振幅 `1.1`・波長 `4.0` のサイン波パス、`line | route_line`＝構造補助線（`#CBD5E1`・グロー OFF）。
  5. **ピン間最小距離バリデータ閾値**: 各スライド代表時刻で異なる 2 選手の投影スクリーン座標に対し、`dist < 18 * uiScale || (Math.abs(dx) < 12 * uiScale && Math.abs(dy) < 28 * uiScale)` を警告対象とする。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/geometry.ts`
  - `video-studio/src/tactical-25d/pin-validator.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`

## 2. Implementation Phases

### Phase 1: カラー定数 ＆ 座標逆写像・2.5D 投影エンジン
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/palette.ts` (~95 lines)
  - `[ADD]` `video-studio/src/tactical-25d/projection.ts` (~210 lines)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/projection.test.ts` (~140 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/shared/pitch-geometry.ts`
  - `src/lib/tactical/engine/director-camera.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  // palette.ts
  export interface Tactical25DPalette {
    readonly bg: string; readonly vignette: string;
    readonly pitchBase: string; readonly stripeA: string; readonly stripeB: string; readonly pitchLine: string;
    readonly homePlayer: string; readonly homePlayerStroke: string; readonly homePlayerGlow: string; readonly shadowOpacityHome: number;
    readonly away: string; readonly awayOpacity: number; readonly shadowOpacityAway: number;
    readonly neutralPlayer: string; readonly neutralOpacity: number;
    readonly structurePrimary: string; readonly structureGlow: string; readonly structureFill: string;
    readonly blockBoxStrokeOpacity: number; readonly blockCornerOpacity: number; readonly lineGroupOpacity: number;
    readonly cardBg: string; readonly cardTextStructure: string;
    readonly triggerPrimary: string; readonly triggerGlow: string;
    readonly heatInner: string; readonly heatMid: string; readonly heatOuter: string;
    readonly exploitedInner: string; readonly exploitedMid: string; readonly exploitedOuter: string;
    readonly manMarkStroke: string; readonly manMarkFill: string; readonly manMarkGlow: string;
    readonly brandPrefix: string; readonly brandRest: string; readonly showSilhouette: false;
  }
  export const BLUE_CHARCOAL_V2_PALETTE: Tactical25DPalette;
  export function getTactical25DPalette(theme: 'blue_charcoal_v2'): Tactical25DPalette;
  ```
  ```ts
  // projection.ts
  export interface PitchLocalPoint { readonly x: number; readonly y: number; }
  export interface Camera25DState {
    readonly rotateX: number; readonly rotateZ: number; readonly scale: number;
    readonly tx: number; readonly ty: number;
  }
  export interface PitchLayout25D {
    readonly width: number; readonly height: number;
    readonly pitchW: number; readonly pitchH: number;
    readonly perspective: number; readonly uiScale: number; readonly isHorizontal: boolean;
  }
  export interface ProjectedPoint25D {
    readonly sx: number; readonly sy: number; readonly depthScale: number;
  }
  export function screenNormToPitchLocal(
    point: { readonly x: number; readonly y: number },
    aspectRatio: AspectRatio,
  ): PitchLocalPoint;
  export function scaleZoneDimsToPitchLocal(
    dims: { readonly width: number; readonly height: number },
    aspectRatio: AspectRatio,
  ): { readonly width: number; readonly height: number };
  export function resolvePitchLayout25D(
    width: number, height: number, aspectRatio: AspectRatio,
  ): PitchLayout25D;
  export function buildCssPitchTransform(cam: Camera25DState, layout: PitchLayout25D): string;
  export function projectPitchToScreen(
    p: PitchLocalPoint, cam: Camera25DState, layout: PitchLayout25D,
  ): ProjectedPoint25D;
  export function sampleCamera25D(params: {
    readonly timeSec: number; readonly totalSec: number;
    readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
    readonly layout: PitchLayout25D; readonly phase: DomainTacticalPhase;
    readonly cameraOverrides?: readonly Tactical25DCameraKeyframeOverride[];
  }): Camera25DState;
  ```
  - 振る舞い仕様・境界条件:
    1. `BLUE_CHARCOAL_V2_PALETTE` は仕様書 2.1 節の全カラーコード・透明度値を厳密に保持する（`bg: '#090A0E'`, `vignette: 'rgba(37,99,235,0.10)'`, `pitchBase: '#111318'`, `stripeA: '#171A21'`, `stripeB: '#111318'`, `pitchLine: 'rgba(226,232,240,0.24)'`, `homePlayer: '#1D4ED8'`, `homePlayerStroke: '#60A5FA'`, `homePlayerGlow: 'rgba(96,165,250,0.65)'`, `shadowOpacityHome: 0.32`, `away: '#94A3B8'`, `awayOpacity: 0.45`, `shadowOpacityAway: 0.12`, `neutralPlayer: '#CBD5E1'`, `neutralOpacity: 0.55`, `structurePrimary: '#CBD5E1'`, `structureGlow: 'rgba(226,232,240,0.18)'`, `structureFill: 'rgba(226,232,240,0.05)'`, `blockBoxStrokeOpacity: 0.42`, `blockCornerOpacity: 0.72`, `lineGroupOpacity: 0.58`, `cardBg: 'rgba(9,10,14,0.94)'`, `cardTextStructure: '#F8FAFC'`, `triggerPrimary: '#FBFF00'`, `triggerGlow: 'rgba(251,255,0,0.50)'`, `heatInner: '#EF4444'`, `heatMid: '#F97316'`, `heatOuter: '#FDBA74'`, `exploitedInner: '#22C55E'`, `exploitedMid: '#4ADE80'`, `exploitedOuter: '#86EFAC'`, `manMarkStroke: '#38BDF8'`, `manMarkFill: 'rgba(56,189,248,0.10)'`, `manMarkGlow: 'rgba(56,189,248,0.32)'`, `brandPrefix: '#60A5FA'`, `brandRest: '#F8FAFC'`, `showSilhouette: false`）。
    2. `projectPitchToScreen`: `lx = (p.x / 100 - 0.5) * layout.pitchW`, `ly = (p.y / 100 - 0.5) * layout.pitchH`、1) `rotateZ`、2) `rotateX`、3) `scale + tx/ty`、4) `factor = perspective / Math.max(100 * uiScale, perspective - z3)` で `(cx + x3 * factor, cy + y3 * factor, factor * cam.scale)` を返す。
    3. `cameraOverrides` が指定されている場合は `cameraPreset` より優先し、時刻昇順キーフレーム間を `easeInOutCubic` 補間する（`tx`/`ty` に `layout.uiScale` 乗算）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projection.test.ts`（純粋関数 I/O・内部 `vi.mock` 禁止）:
    - `case 1`: `4:5`, `9:16`, `1:1`, `16:9` の各 `aspectRatio` で、`getScreenPitchBounds(ar)` の `(xMin, yMin)` ➔ `(0, 0)`、`(xMid, yMid)` ➔ `(50, 50)`、`(xMax, yMax)` ➔ `(100, 100)` へ誤差 `< 1e-6` で逆写像される。
    - `case 2`: `scaleZoneDimsToPitchLocal` が `xSpan`/`ySpan` 相当の幅・高さを `(100, 100)` へ変換する。
    - `case 3`: `resolvePitchLayout25D` で `9:16` `1080×1920` と `720×1280` の正規化投影点 `(sx / width, sy / height)` が同一ピッチ座標・同一カメラで完全一致（誤差 `< 1e-4`）する（解像度比例スケーリング保証）。
    - `case 4`: `buildCssPitchTransform` が `perspective(...) translate3d(...) scale(...) rotateX(...) rotateZ(...)` の順序で生成され、ピッチ中央 `(50, 50)` が `(width/2 + tx, height/2 + ty)` へ投影される。
    - `case 5`: `sampleCamera25D` が `auto_cinematic` の `t = 0`, `t = 0.1875 * totalSec`, `t = totalSec` で仕様値に一致し、`static_tilt` では時刻変化で不変であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/palette.ts video-studio/src/tactical-25d/projection.ts video-studio/src/tactical-25d/__tests__/projection.test.ts`

### Phase 2: 幾何パス生成 ＆ ピン間最小距離バリデータ
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/geometry.ts` (~230 lines)
  - `[ADD]` `video-studio/src/tactical-25d/pin-validator.ts` (~95 lines)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts` (~150 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/projection.ts`
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  // geometry.ts
  export type ArrowStyleKind25D = 'pass' | 'move' | 'dribble' | 'structure_line';
  export interface BuiltArrowPath25D {
    readonly d: string;
    readonly headX: number; readonly headY: number; readonly headAngleDeg: number;
    readonly styleKind: ArrowStyleKind25D;
    readonly dashArray: string | undefined; readonly useGlow: boolean;
  }
  export type ManMarkGeometry25D =
    | { readonly kind: 'capsule'; readonly cx: number; readonly cy: number; readonly length: number; readonly thickness: number; readonly angleDeg: number }
    | { readonly kind: 'link'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly dotRadius: number };
  export function extractConnectedPlayerGroups(players: readonly PitchPlayer[]): readonly (readonly string[])[];
  export function buildCatmullRomPath(points: readonly PitchLocalPoint[], tension?: number): string;
  export function shortenPolylineEnd(points: readonly PitchLocalPoint[], shortenDist: number): PitchLocalPoint[];
  export function buildArrowPath25D(params: {
    readonly points: readonly PitchLocalPoint[];
    readonly controlPoint?: PitchLocalPoint;
    readonly curveType: 'straight' | 'curved' | 'arc';
    readonly arrowType: DomainArrowAnnotation['arrowType'];
    readonly progress: number;
    readonly shortenEndDist: number;
  }): BuiltArrowPath25D;
  export function resolveManMarkGeometry(from: PitchLocalPoint, to: PitchLocalPoint, capsuleThreshold?: number): ManMarkGeometry25D;
  export function computeCalloutCardHalfHeight(lineCount: number, uiScale: number): number;
  ```
  ```ts
  // pin-validator.ts
  export interface PinOverlapWarning {
    readonly slideIndex: number; readonly slideId: string;
    readonly playerAId: string; readonly playerBId: string;
    readonly screenDistance: number; readonly dx: number; readonly dy: number;
  }
  export function detectPinOverlaps(
    projectedPins: ReadonlyArray<{ readonly id: string; readonly sx: number; readonly sy: number }>,
    uiScale: number, slideIndex: number, slideId: string,
  ): PinOverlapWarning[];
  export function validatePhasePinDistances(params: {
    readonly phase: DomainTacticalPhase; readonly width: number; readonly height: number;
    readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
    readonly cameraOverrides?: readonly Tactical25DCameraKeyframeOverride[];
  }): PinOverlapWarning[];
  ```
  - 振る舞い仕様・境界条件:
    1. `extractConnectedPlayerGroups`: `connectLines`（`visible !== false`）を無向グラフとして連結成分（2 選手以上）に分解し、各成分内の選手 ID をピッチ座標 X 昇順（同値時は ID 昇順）で返す。
    2. `buildCatmullRomPath`: 2 点時は `M x0 y0 L x1 y1`、3 点以上時は張力 `tension = 0.5` の 3 次ベジェ変換（各セグメント終点が必ず `points[i + 1]` に一致し全選手足元を通過）。
    3. `buildArrowPath25D`:
       - 曲線を等間隔ポリライン（`~48` 分割）へサンプリングし、`shortenEndDist`（選手接続/近傍時は `3.2`）で終点を短縮後、`progress ∈ [0, 1]` に応じて先頭から距離比率でトリミングする。
       - `dribble` のときはサンプリング済みベースポリラインの法線方向へ `Math.sin((dist / 4.0) * Math.PI * 2) * 1.1` のサイン波オフセット（始終端フェード `taper` 付き）を乗せたパスを生成する。
       - `headAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90`（`M -2 2.4 L 0 0 L 2 2.4` 矢頭と一致）。
    4. `resolveManMarkGeometry`: 2 点間距離 `d <= 18`（既定 `capsuleThreshold = 18`）なら 2 人を包む角丸カプセル（`length = d + 11`, `thickness = 9.5`, `angleDeg = atan2(dy, dx) * 180 / PI`）、`d > 18` なら `kind: 'link'`（`dotRadius: 1.1`）。
    5. `computeCalloutCardHalfHeight`: HTML カードの `paddingY`・`lineHeight`・`borderWidth` から下辺オフセットを厳密算出し、リーダー線始点との隙間をゼロにする（`CalloutCards25D.tsx` と同一数式定数を共有）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`（純粋関数 I/O・内部 `vi.mock` 禁止）:
    - `case 1`: 4 選手の Catmull-Rom パスが全 4 座標（中間 2 選手含む）をベジェ端点として正確に通過すること。
    - `case 2`: `shortenPolylineEnd` で終点が `3.2` 単位手前で止まり、`dribble` で法線方向オフセットが発生、`move` で `dashArray` が設定され `progress = 0.5` 時にパスの長さが約半分になること。
    - `case 3`: `resolveManMarkGeometry` が `d = 12` で `kind: 'capsule'`、`d = 18` で `kind: 'capsule'`、`d = 18.1` で `kind: 'link'` を返すこと。
    - `case 4`: `detectPinOverlaps` が `dist < 18 * uiScale` のペアおよび `dx < 12 * uiScale && dy < 28 * uiScale` の縦並びペアを検出し、十分離れたペアは警告 0 件であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/geometry.ts video-studio/src/tactical-25d/pin-validator.ts video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`

### Phase 3: スライド時間軸 ➔ 2.5D フレーム状態コンパイラ（FPS 非依存）
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/timeline-25d.ts` (~260 lines)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts` (~160 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-timing.ts`
  - `src/lib/tactical/engine/timeline-evaluator.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/geometry.ts`
- **Contract**:
  ```ts
  // timeline-25d.ts
  export interface Evaluate25DFrameParams {
    readonly phase: DomainTacticalPhase;
    readonly timeSec: number; readonly totalSec: number;
    readonly width: number; readonly height: number;
    readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
    readonly autoSlideLabelCard: boolean;
    readonly teamVisibility: 'both' | 'home' | 'away';
    readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  }
  export interface Evaluated25DFrame {
    readonly timeSec: number;
    readonly layout: PitchLayout25D; readonly camera: Camera25DState;
    readonly cssPitchTransform: string;
    readonly ringRotationDeg: number; readonly heatPulseScale: number;
    readonly blockBoxes: readonly ResolvedBlockBox25D[];
    readonly lineGroups: readonly ResolvedLineGroup25D[];
    readonly areaZones: readonly ResolvedAreaZone25D[];
    readonly manMarks: readonly ResolvedManMark25D[];
    readonly arrows: readonly ResolvedArrow25D[];
    readonly players: readonly ResolvedPlayerPin25D[]; // screenY 昇順 Z ソート済
    readonly ball: ResolvedBall25D | null;
    readonly callouts: readonly ResolvedCallout25D[];
  }
  export function evaluate25DFrame(params: Evaluate25DFrameParams): Evaluated25DFrame;
  ```
  - 振る舞い仕様・境界条件:
    1. 選手・ボール補間は既存の `evaluateTimelineFrame(phase, toMilliseconds(timeSec * 1000))` を利用して全スライド横断の連続位置（軌道 `straight / arc_left / arc_right / custom` 込み）を取得し、`screenNormToPitchLocal` でピッチローカル `(0..100)` へ変換する。`teamVisibility` に応じて表示チームをフィルタする。
    2. 各スライド区間 `[segStartSec_i, segEndSec_i]` は `resolveEffectiveSlideSegments(phase.slides)` から算出し、最終スライドは `[lastStartSec, totalSec]` とする。
    3. 連続スライドに同一 ID で存在する要素（`RectZone` の `buildup | generic`、`danger | pressing` / `space | highlight` エリア、マンマーク、連結曲線、コールアウト）は `[firstStartSec, lastEndSec]` へ自動結合し、仕様書 5.4 節の `fade`（ブロック `0.45s`、連結曲線 `0.20s`、エリア `0.35s`、マンマーク `0.25s`、矢印 `0.25s`、コールアウト `0.25s`）でアルファを計算する。
    4. 楕円ゾーンに `targetPlayerId` がある場合は当該フレームの補間選手座標をヒートマップ中心にする。
    5. 矢印は `start = segStart + (arrow.effect?.delay ?? 0.15)`、`drawDuration = Math.min(0.65, transitionSec * 0.65)`（`overlayOverrides.arrowTimings[id]` があれば優先）で `easeOutCubic` 伸長し、`targetPlayerId` 接続時または選手近傍（距離 `<= 5.0`）は `shortenEndDist = 3.2` を適用する。
    6. `ringRotationDeg = (timeSec * 66) % 360`、`heatPulseScale = 1 + Math.sin(timeSec * 7.5) * 0.08` を純粋算出する。`focus.enabled === true` の選手および表示中コールアウトの `targetRing === true` 接続先選手へ `highlightRing: true` を付与する。
    7. `slide.callouts` 未指定かつ `autoSlideLabelCard === true` かつ `slide.label` 非空時は、`phase: 'structure'`, `lines: [slide.label]`, `screenX: 0.5`, `screenY: 0.22` のカードを自動生成する。スライドアップ量は `[startSec, startSec + 0.30]` で `12 * uiScale -> 0`（`easeOutCubic`）。
    8. `players` は `projectPitchToScreen` 後の `sy` 昇順で Z ソート済みで返す。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O・内部 `vi.mock` 禁止）:
    - `case 1` (**FPS 独立性検証**): `fps = 30` の `frame = 45`（`timeSec = 1.5`）と `fps = 60` の `frame = 90`（`timeSec = 1.5`）で `evaluate25DFrame` を呼び出したとき、`ringRotationDeg`・`heatPulseScale`・`camera`・`arrows[0].progress`・全選手投影座標が **完全一致**（誤差 `0`）すること。
    - `case 2`: `EllipseZone.targetPlayerId` 指定時、スライド間で移動する選手の補間座標へエリア中心 `(cx, cy)` が追従すること。
    - `case 3`: 連続スライドの `RectZone(buildup)`・`connectLines`・`callout` が区間結合され、`autoSlideLabelCard: true` で `slide.label` から構造カードが自動生成されること。
    - `case 4`: 選手ピンが `sy` 昇順に Z ソートされ、`callout.targetRing: true` で対象選手に `highlightRing: true` が立つこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts && npm --prefix video-studio run typecheck`
