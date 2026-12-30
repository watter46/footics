# TASK-231a: 2.5D 動画 v2.1 P0 — フォーカスバッジ刷新・`showFocusBadge` 実結線・リーダー線貫通防止・矢印始点マージン

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): wire focus badge modes, collision avoidance, leader clearance, and arrow start margin`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3, Phase 4 (parallel after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/ProjectedOverlay25D.tsx): fontSize=\{13 \* uiScale\}`

## 1. Architectural Invariants & Design Decisions
- **Dependencies**: なし（v2.1 連番タスク `TASK-231a` → `TASK-231b` → `TASK-231c` → `TASK-231d` の先頭）。
- **Invariants (壊してはいけない前提条件)**:
  1. 既存の `beats-patch.json` / `slides` / `overlayOverrides` 契約との完全後方互換を維持し、`.strict()` スキーマへ追加する全フィールドは `.optional()` とする（既定値は消費側で解決し既存 `toEqual` テストを壊さない）。
  2. `showFocusBadge === false` のビートでは対象ビートの全フォーカス選手バッジを非描画にする（デッドフィールド解消）。
  3. フォーカスバッジの矩形計算とリーダー線外周停止計算は、同一の純粋レイアウト関数（SSOT）を参照し、どのアプローチ角からでもリーダー線がバッジ・選手ピンを貫通しないこと。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ビート表示設定の運搬先**: `Tactical25DOverlayOverridesSchema` に `focusBadgeMode?: FocusBadgeMode` および `slideOverrides?: Record<string, Tactical25DBeatDisplayOverride>`（キーは `slide.id`）を追加し、`DomainSlide`（Web ボード永続化層）を変更せずに 2.5D 描画へ伝搬する。
  2. **アクティブスライド特定**: `timeline-25d.ts` は `spans.find((s) => timeSec >= s.startSec && timeSec <= s.endSec)?.slide.id ?? timelineFrame.slide.id` で現在ビートの `slideOverrides` を引く（補間中フレームでも確実に現ビート設定を適用）。
  3. **バッジ文字サイズと衝突回避**: `fontSize = 19 * uiScale`（4:5 で ~20.0px）、`badgeH = 26 * uiScale`、`badgeW = Math.max(30 * uiScale, measureLineEmWidth(label) * fontSize + 18 * uiScale)`。近接衝突時は決定論的ソート順で上段ずらし（最大 3 段）→ 上端 `24 * uiScale` を割る場合は足元下段へ退避。
  4. **矢印始点マージン**: `ARROW_START_MARGIN = 2.8`（ピッチローカル単位）。`sourcePlayerId` 指定時に適用し、極短矢印で `shortenStart + shortenEnd > totalLen * 0.7` となる場合は比例クランプで消失を防止する。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/callout-metrics.ts`
  - `video-studio/src/tactical-25d/geometry.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`

## 2. Implementation Phases

### Phase 1: P0 スキーマ契約 ＆ テキスト幅計測ユーティリティ公開
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (Tactical25DOverlayOverridesSchema, L88-L118)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DSlidePatchSchema / Ai25DBeatPatchSchema / Ai25DPatchSchema, L99-L145)
  - `[MODIFY]` `video-studio/src/tactical-25d/callout-metrics.ts` (measureLineEmWidth, L18-L26)
  - `[MODIFY]` `src/lib/tactical/__tests__/video-preset-acl.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
- **Contract**:
  ```ts
  // src/lib/types/tactical/domain-hierarchy.ts
  export const FocusBadgeModeSchema = z.enum(['name', 'shirtNo', 'number_and_name']);
  export type FocusBadgeMode = z.infer<typeof FocusBadgeModeSchema>;

  export const Tactical25DBeatDisplayOverrideSchema = z
    .object({
      showFocusBadge: z.boolean().optional(),
      focusBadgeMode: FocusBadgeModeSchema.optional(),
    })
    .strict();
  export type Tactical25DBeatDisplayOverride = Readonly<
    z.infer<typeof Tactical25DBeatDisplayOverrideSchema>
  >;
  // Tactical25DOverlayOverridesSchema へ追加 (いずれも .optional()):
  //   focusBadgeMode: FocusBadgeModeSchema.optional(),
  //   slideOverrides: z.record(z.string(), Tactical25DBeatDisplayOverrideSchema).optional(),

  // video-studio/src/tactical-25d/callout-metrics.ts
  export function measureLineEmWidth(line: string): number;
  ```
  - 振る舞い仕様・境界条件:
    1. `Ai25DPatchSchema` に `focusBadgeMode: FocusBadgeModeSchema.optional()` を追加。
    2. `Ai25DBeatPatchSchema` に `focusBadgeMode: FocusBadgeModeSchema.optional()` を追加（既存 `showFocusBadge: z.boolean().optional()` は維持）。
    3. `Ai25DSlidePatchSchema` に `showFocusBadge: z.boolean().optional()` と `focusBadgeMode: FocusBadgeModeSchema.optional()` を追加。
    4. 新規フィールド未指定の既存 `Tactical25DOverlayOverrides` / `Ai25DPatch` が従来通りパース成功すること。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/video-preset-acl.test.ts`（純粋関数 I/O）:
    - `Tactical25DOverlayOverridesSchema` が `focusBadgeMode: 'number_and_name'` と `slideOverrides: { 's1__beat_0a': { showFocusBadge: false, focusBadgeMode: 'shirtNo' } }` を受理すること。
    - 未知キーを含む `slideOverrides` エントリが `.strict()` により拒否されること。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/callout-metrics.ts src/lib/tactical/__tests__/video-preset-acl.test.ts`

### Phase 2: 矢印始点短縮ジオメトリ (`shortenPolylineStart`)
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/geometry.ts` (shortenPolylineEnd / buildArrowPath25D, L232-L271, L353-L409)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/projection.ts`
- **Contract**:
  ```ts
  export function shortenPolylineStart(
    points: readonly PitchLocalPoint[],
    shortenDist: number,
  ): PitchLocalPoint[];

  export function buildArrowPath25D(params: {
    readonly points: readonly PitchLocalPoint[];
    readonly controlPoint?: PitchLocalPoint;
    readonly curveType: 'straight' | 'curved' | 'arc';
    readonly arrowType: DomainArrowAnnotation['arrowType'];
    readonly progress: number;
    readonly shortenEndDist: number;
    readonly shortenStartDist?: number;
  }): BuiltArrowPath25D;
  ```
  - 振る舞い仕様・境界条件:
    1. `shortenPolylineStart(points, shortenDist)` はポリラインの先頭から弧長 `shortenDist` 分を切り落とした新しい点列を返す。`shortenDist <= 0` または `points.length < 2` は複製を返す。`shortenDist >= totalLen` の場合は `[last, last]` を返す。
    2. `buildArrowPath25D` は `basePoly` の全長 `rawLen` に対し、`startDist = Math.max(0, params.shortenStartDist ?? 0)` と `endDist = Math.max(0, params.shortenEndDist)` の和が `rawLen * 0.7` を超える場合、比率 `(rawLen * 0.7) / (startDist + endDist)` で両方を比例縮小する（極短矢印の消失防止）。
    3. 適用順序は `shortenPolylineStart(basePoly, safeStart)` → `shortenPolylineEnd(..., safeEnd)` → `trimPolylineFromStart(..., totalLen * clampedProgress)` とする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`（純粋関数 I/O）:
    - `(10, 50) -> (50, 50)` で `shortenStartDist = 2.8, shortenEndDist = 3.2, progress = 1` ➔ 始点 X が約 `12.8`、終点 `headX` が約 `46.8`。
    - `(50, 50) -> (53, 50)`（全長 3.0）で `shortenStartDist = 2.8, shortenEndDist = 3.2` ➔ 比例クランプされ有効な長さ（`>= 0.8`）を保つこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/geometry.ts video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`

### Phase 3: パッチ適用の `showFocusBadge` / `focusBadgeMode` 結線
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (applyAndValidateAi25DPatch, L570-L645, L780-L860)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `NormalizedEntry` に `showFocusBadge?: boolean` および `focusBadgeMode?: FocusBadgeMode` を追加し、`beats` / `slides` 双方から収集する。
    2. 対象 `nextScenes[targetIdx]` に `id` が空または非文字列の場合は `slide-${targetIdx}` を割り当て、`slideOverrides` のキー `sceneId` を確定させる。
    3. `entry.showFocusBadge !== undefined || entry.focusBadgeMode !== undefined` のエントリについて `slideOverrides[sceneId]` へマージする（既存の `nextOverlayOverrides?.slideOverrides?.[sceneId]` を壊さずパッチ値で上書き）。
    4. `patch.focusBadgeMode !== undefined` の場合、`nextOverlayOverrides.focusBadgeMode` に設定する。
    5. いずれの指定も無い既存パッチでは `nextOverlayOverrides` へ不要な空オブジェクト `slideOverrides: {}` を生やさない。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O）:
    - トップレベル `focusBadgeMode: 'number_and_name'` と `beats[0].showFocusBadge: false`、`beats[1].focusBadgeMode: 'shirtNo'` を適用 ➔ `payload.overlayOverrides.focusBadgeMode === 'number_and_name'`、`slideOverrides[beat0SceneId].showFocusBadge === false`、`slideOverrides[beat1SceneId].focusBadgeMode === 'shirtNo'`。
    - `showFocusBadge` / `focusBadgeMode` を一切含まない既存パッチ ➔ `slideOverrides` は `undefined` のまま。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`

### Phase 4: タイムラインのバッジモード解決・`showFocusBadge` 実結線・矢印始点マージン適用
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (constants / arrow loop / players loop, L175-L185, L303-L341, L630-L728)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/geometry.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  const ARROW_START_MARGIN = 2.8;
  // resolveFocusBadgeLabel(player: PitchPlayer, mode: FocusBadgeMode): string | undefined
  //   'name': shortLastName(p.name) ?? p.shirtNo
  //   'shirtNo': p.shirtNo ?? shortLastName(p.name)
  //   'number_and_name': shirtNo && lastName ? `#${shirtNo} ${lastName}` : (lastName ?? shirtNo)
  ```
  - 振る舞い仕様・境界条件:
    1. 現在アクティブなスパン `activeSpan = spans.find((s) => timeSec >= s.startSec && timeSec <= s.endSec) ?? spans[spans.length - 1]` から `activeSlideId = activeSpan?.slide.id ?? timelineFrame.slide.id` を決定する。
    2. `slideOverride = activeSlideId ? overlayOverrides?.slideOverrides?.[activeSlideId] : undefined` を参照し、`showFocusBadge = slideOverride?.showFocusBadge ?? true`、`focusBadgeMode = slideOverride?.focusBadgeMode ?? overlayOverrides?.focusBadgeMode ?? 'name'` を解決する。
    3. `highlightRing && showFocusBadge` の場合のみ `resolveFocusBadgeLabel(p, focusBadgeMode)` を `focusBadgeLabel` に設定する。`showFocusBadge === false` または名前・背番号両方欠損時は `undefined`。
    4. `shouldShortenArrowStart(arrow, pitchPlayersById)`: `arrow.sourcePlayerId !== undefined && pitchPlayersById.has(arrow.sourcePlayerId)` が `true` のとき `shortenStartDist = ARROW_START_MARGIN`（`2.8`）を `buildArrowPath25D` へ渡す。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O）:
    - `name: 'Romeo Lavia', shirtNo: '45'` のフォーカス選手: 既定 (`'name'`) ➔ `'Lavia'`、`'shirtNo'` ➔ `'45'`、`'number_and_name'` ➔ `'#45 Lavia'`、`name` 欠損時 (`'name'`) ➔ `'45'`、両方欠損 ➔ `undefined`。
    - `slideOverrides[slide0.id].showFocusBadge === false` ➔ `highlightRing === true` でも `focusBadgeLabel === undefined`。
    - `sourcePlayerId` 指定矢印の SVG パス `d` の始点が選手中心から約 `2.8` 以上離れていること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 5: フォーカスバッジ拡大・Y 軸衝突回避 ＆ コールアウトリーダー線外周停止
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (L1-L304)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/callout-metrics.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  ```ts
  export interface FocusBadgeBox25D {
    readonly playerId: string;
    readonly label: string;
    readonly cx: number;
    readonly cy: number;
    readonly width: number;
    readonly height: number;
    readonly top: number;
    readonly bottom: number;
    readonly left: number;
    readonly right: number;
  }

  export function resolveFocusBadgeLayouts(
    players: readonly ResolvedPlayerPin25D[],
    uiScale: number,
    canvasHeight: number,
  ): ReadonlyMap<string, FocusBadgeBox25D>;

  export function resolveCalloutLeaderEndpoint(params: {
    readonly startX: number;
    readonly startY: number;
    readonly targetScreenX: number;
    readonly targetScreenY: number;
    readonly targetPlayer?: ResolvedPlayerPin25D;
    readonly badgeBox?: FocusBadgeBox25D;
    readonly uiScale: number;
  }): { readonly x: number; readonly y: number };
  ```
  - 振る舞い仕様・境界条件:
    1. **バッジ拡大**: `fontSize = 19 * uiScale`、`badgeH = 26 * uiScale`、`badgeW = Math.max(30 * uiScale, measureLineEmWidth(label) * fontSize + 18 * uiScale)`、`rx = badgeH / 2`。
    2. **Y 軸衝突回避**: `highlightRing && focusBadgeLabel` の選手を `screenX` 昇順 → `screenY` 昇順 → `id` 昇順で配置。基本位置は `baseCy = player.screenY + headCy - headR - 14 * uiScale`。配置済み矩形とパディング（X `6 * uiScale`、Y `4 * uiScale`）込みで重なる場合、`stepY = badgeH + 6 * uiScale` ずつ上段へずらし（最大 3 段）、`top < 24 * uiScale` を割る場合は足元下（`player.screenY + 20 * uiScale` から下段方向へ `stepY` ずつ）へ配置する。
    3. **描画レイヤー順**: 全選手ピン描画の後に、解決済み `badgeLayouts` を専用 `<g>` として一括描画する（手前選手による奥バッジ遮蔽を防止）。
    4. **リーダー線外周停止**: `c.targetPlayerId` に対応する選手が存在する場合、保護矩形（`badgeBox` がある場合はバッジ＋選手頭部を包む矩形、無い場合は選手ピン外形矩形）を外側 `8 * uiScale` 膨張させた AABB に対し、`(startX, startY)` から矩形中心へ向かう線分と AABB 外周の交点へ終点および二重丸アンカーを配置する。上から降りるリーダー線は必ず `badgeBox.top - 8 * uiScale` で止まりバッジを貫通しない。起点が既に膨張矩形内にある場合は `targetPlayer` の上端手前へ安全クランプする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`（純粋関数 I/O ＋ `renderToStaticMarkup`）:
    - 単一フォーカス選手（`uiScale = 1.0547`, `focusBadgeLabel = 'ラヴィア'`）➔ `font-size` が `19 * uiScale`（~20px）、高さが `26 * uiScale`（~27.4px）。
    - 近接する 2 フォーカス選手（同一 Y、X 差 25px）➔ `resolveFocusBadgeLayouts` が返す 2 矩形が Y 軸方向で非重複であること。
    - 上部コールアウト（`screenY = 200`）から `targetPlayerId` へのリーダー線 ➔ `y2 <= badgeBox.top - 8 * uiScale + 0.1`（バッジ上端から `8 * uiScale` 手前で停止し貫通しない）。
    - バッジ非表示（`focusBadgeLabel: undefined`）の `targetPlayerId` ➔ 選手ピン頭上外周手前で停止。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`

## 3. End-to-End Verification (P0 Acceptance: P0-1, P0-2)
- 全 Phase 完了後、Planner が以下を実行確認する：
  1. `cd video-studio && npm run typecheck`
  2. `bun run ai:preflight`
  3. 実パッチ（`focusBadgeMode: 'name'`, 近接 2 選手フォーカス, `showFocusBadge: false` ビート, `targetPlayerId` コールアウト, `sourcePlayerId` 矢印）を適用して `npm --prefix video-studio run apply-patch` → `npm --prefix video-studio run render:stills` を実行し、出力 PNG で **P0-1 / P0-2** を目視確認する。
