# TASK-234a: 2.5D 戦術動画 v2.3 P0（リード線ガクガク根治・バッジ完全固定・副次バグ修正・ボール影改善）

- **Status**: `DONE`
- **Commit**: `fix(video-studio): stabilize 2.5D callout leaders, lock focus badge slots, and boost ball shadow contrast`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential — `focus-badge-layout.ts` の公開型・`resolveCalloutLeaderEndpoint` 契約を確定)
  - Wave 2: Phase 2, Phase 3 (parallel — `ProjectedOverlay25D.tsx` と `timeline-25d.ts` が Phase 1 成果物を参照)
- **Negative Contracts**:
  - `rg(video-studio/src): badgeBox`
  - `rg(video-studio/src): HYSTERESIS_DISCOUNT`
  - `rg(video-studio/src): z\.zoneType === 'exploited'`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **循環依存ゼロ（`depcruise` 厳守）**: `timeline-25d.ts` と `ProjectedOverlay25D.tsx` の両方からコールアウトリード線終点計算を利用するため、`resolveCalloutLeaderEndpoint` の実装正本は `focus-badge-layout.ts` に配置し、`ProjectedOverlay25D.tsx` から re-export する（`timeline-25d.ts` から `ProjectedOverlay25D.tsx` を import しない）。
  2. **完全後方互換**: 既存の v2.2 `beats-patch.json` および `overlayOverrides` 契約を変更しない。
  3. **Zero Fallback Rule**: `resolveCalloutLeaderEndpoint` から `badgeBox` 引数・AABB 合成経路、`focus-badge-layout.ts` から旧 `HYSTERESIS_DISCOUNT` 競合方式を完全削除し、新旧切替オプションを残さない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. リード線終点は対象選手ピン中心 `(cx, cy) = (screenX, screenY - h * 0.52)` の連続楕円 `(rx = (w * 0.5) * 1.35, ry = h * 0.62)` との解析交点のみで決定し、`focusBadgeOpacity` や 8 方向スロット切替に一切依存させない。
  2. 同一ビート内で `preferredSlots` が与えられた選手は、画面セーフエリア内（`overflowPx === 0`）である限り障害物コスト比較をスキップして `preferredSlot` を完全固定採用する。
  3. 浮き球ボール地面影の `fillOpacity` 下限を `0.32` ➔ `0.50` へ引き上げ、浮き上がり時に淡い外周コントラスト輪郭を追加する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/focus-badge-layout.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
  - `video-studio/src/tactical-25d/timeline-25d.ts`

## 2. Implementation Phases

### Phase 1: バッジスロット完全固定・障害物座標修正・リード線楕円交点の正本化
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/focus-badge-layout.ts` (L1-L30, L78-L99, L355-L522, +resolveCalloutLeaderEndpoint)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/CalloutCards25D.tsx`
  - `video-studio/src/tactical-25d/callout-metrics.ts`
- **Contract**:
  ```ts
  export interface FocusBadgeLayoutOptions25D {
    readonly canvasWidth: number;
    readonly canvasHeight: number;
    readonly ball?: BadgeLayoutBallInput | null;
    readonly loftedArrows?: readonly {
      readonly startX?: number;
      readonly startY?: number;
      readonly headX: number;
      readonly headY: number;
    }[];
    readonly areaZoneCenters?: readonly {
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
    }[];
    readonly callouts?: readonly {
      readonly lines: readonly string[];
      readonly screenX: number;
      readonly screenY: number;
      readonly slideUpOffsetPx: number;
    }[];
    readonly calloutLeaders?: readonly {
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }[];
    readonly preferredSlots?: ReadonlyMap<string, FocusBadgeSlot25D>;
  }

  export function resolveCalloutLeaderEndpoint(params: {
    readonly startX: number;
    readonly startY: number;
    readonly targetScreenX: number;
    readonly targetScreenY: number;
    readonly targetPlayer?: Pick<BadgeLayoutPlayerInput, 'screenX' | 'screenY' | 'depthScale'>;
    readonly uiScale: number;
  }): { readonly x: number; readonly y: number };
  ```
  - 振る舞い仕様・境界条件:
    1. **`resolveCalloutLeaderEndpoint` の解析楕円交点**: `targetPlayer` 未指定なら `{ x: targetScreenX, y: targetScreenY }`。指定時は `const { w, h } = getPinMetrics(targetPlayer, uiScale)`、`cx = targetPlayer.screenX`、`cy = targetPlayer.screenY - h * 0.52`、`rx = (w * 0.5) * 1.35`、`ry = h * 0.62`、`vx = startX - cx`、`vy = startY - cy`、`norm = Math.hypot(vx / rx, vy / ry)`。`norm <= 1` なら `{ x: cx, y: cy - ry }`、そうでなければ `{ x: cx + vx / norm, y: cy + vy / norm }`。
    2. **`preferredSlot` 完全ロック**: `HYSTERESIS_DISCOUNT` を削除。`preferredSlot = options.preferredSlots?.get(player.id)` が存在するとき、`computeCandidateCenter(preferredSlot, ...)` で候補矩形を求め、`computeScreenOverflow(left, right, top, bottom, options, uiScale) === 0` なら障害物比較を行わず即座に `preferredSlot` を採用する。`overflowPx > 0`（画面セーフエリア外はみ出し）のフレームのみ、全 8 スロットから最小コストスロットへフォールバックする。
    3. **コールアウト障害物 Y 座標修正**: `buildStaticObstacles` 内のコールアウト中心 Y 座標（旧 `callout.screenY - callout.slideUpOffsetPx - card.halfHeightPx`）を実描画 `CalloutCards25D.tsx:72-73` と一致する `const cy = callout.screenY + callout.slideUpOffsetPx;` に修正する。
    4. **浮き球始点・リード線セグメント回避**: `options.loftedArrows` の要素に `startX !== undefined && startY !== undefined` があれば `makeCircleObstacle(arrow.startX, arrow.startY, arrowR, WEIGHT_HIGH)` を追加。`options.calloutLeaders` の各線分と候補バッジ矩形の交差（Liang-Barsky 等の厳密線分-AABB 交差判定）が真なら `WEIGHT_LEADER_CROSS = 240` をコスト加算する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `preferredSlot 完全ロック`: `preferredSlots: Map([['p1', 'left']])` のとき、`'left'` 位置に他選手・ボール・ゾーン障害物を重ねても `'left'` が維持されること。
    - `セーフエリア外フォールバック`: `preferredSlots: Map([['p1', 'left']])` でも `screenX = 12` で左端からはみ出す場合は画面内へ収まる別スロットへ切替わること。
    - `コールアウト障害物 Y 座標`: `screenY = 200, slideUpOffsetPx = 12` のカード中心 `212` を回避し、上方に配置された別位置の誤回避をしないこと。
    - `リード線・浮き球始点回避`: `preferredSlots` 未指定時に `'top'` スロットを横断する `calloutLeaders` または `'top'` に重なる `loftedArrows[0].startX/startY` があると `'top'` 以外が選ばれること。
    - `resolveCalloutLeaderEndpoint`: 任意角度の始点に対して `(x-cx)^2/rx^2 + (y-cy)^2/ry^2` が `1 ± 1e-6` を満たし、`norm <= 1` で `{ x: cx, y: cy - ry }` を返すこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/focus-badge-layout.ts video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`

### Phase 2: `ProjectedOverlay25D.tsx` のリード線分離・事前連携・ダーク芝ボール影改善
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (L1-L30, L52-L141 削除＆re-export, L270-L315, L420-L450, L550-L610)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/focus-badge-layout.ts`
  - `video-studio/src/tactical-25d/callout-metrics.ts`
- **Contract**:
  ```ts
  // focus-badge-layout.ts から re-export（旧ローカル定義と badgeBox 依存を削除）
  export {
    type FocusBadgeBox25D,
    type FocusBadgeConnector25D,
    type FocusBadgeLayoutOptions25D,
    type FocusBadgeSlot25D,
    resolveCalloutLeaderEndpoint,
    resolveFocusBadgeLayouts,
  } from './focus-badge-layout';
  ```
  - 振る舞い仕様・境界条件:
    1. `ProjectedOverlay25D` 内の旧 `resolveCalloutLeaderEndpoint` 実装および `badgeBox` 取得・受け渡しを完全削除する。
    2. コールアウトごとのリード線 `{ callout, startX, startY, endpoint }` を `resolveFocusBadgeLayouts` 呼び出し前に計算し、`calloutLeaders: resolvedLeaders.map(...)` として `resolveFocusBadgeLayouts` へ渡す（SVG 描画時も同じ `resolvedLeaders` を再利用して二重計算を排除）。
    3. ダーク芝ボール地面影（L425-L445）: `shadowOpacity = 0.78 - 0.28 * ball.loftNormalized`（地上 `0.78` ➔ 頂点 `0.50`）へ引き上げる。さらに `ball.loftNormalized > 0.05` のとき、`<ellipse data-ball-shadow="true">` に淡い外周輪郭 `stroke="rgba(226,232,240,0.28)"`、`strokeWidth={1.1 * uiScale}`、`strokeOpacity={0.55 * ball.loftNormalized}` を付与する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`（内部 `vi.mock` 禁止・純粋描画検証）:
    - 既存 `badgeBox` 参照テストを更新し、`resolveCalloutLeaderEndpoint` が `targetPlayer` の連続楕円境界交点を返すことを検証。
    - `focusBadgeOpacity = 0` vs `focusBadgeOpacity = 1`、および `preferredBadgeSlots` を 8 方向すべて切替えた描画で、コールアウトリード線 `<line x2, y2>` 座標が完全不変であること。
    - 浮き球頂点（`loftNormalized = 1`）描画で `data-ball-shadow="true"` の `fill-opacity` が `0.5` 以上かつ `stroke` 属性を持つこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`

### Phase 3: `timeline-25d.ts` の代表フレーム計算バグ 3 点修正と浮き球始点付与
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (ResolvedLoftedArrow25D L116-L125, loftedArrows.push L1125-L1145, 代表フレーム計算 L1320-L1415)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/focus-badge-layout.ts`
  - `video-studio/src/tactical-25d/callout-metrics.ts`
  - `video-studio/src/tactical-25d/projection.ts`
- **Contract**:
  ```ts
  export interface ResolvedLoftedArrow25D {
    readonly id: string;
    readonly d: string;
    readonly startX: number;
    readonly startY: number;
    readonly headX: number;
    readonly headY: number;
    readonly headAngleDeg: number;
    readonly color?: string;
    readonly progress: number;
    readonly opacity: number;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `loftedArrows.push(...)` に `startX: screenPts[0].x, startY: screenPts[0].y` を追加する。
    2. 代表フレーム計算の `repZoneCenters`（L1372-L1399）:
       - `zoneType` 条件を本描画（L767）と一致する `z.zoneType === 'danger' || z.zoneType === 'pressing' || z.zoneType === 'space' || z.zoneType === 'highlight'` に修正。
       - 誤った 4 引数呼び出しを削除し、`scaleZoneDimsToPitchLocal({ width: z.width, height: z.height }, aspectRatio)` に修正。`z.targetPlayerId` があれば代表フレームの対象選手位置を `zPitch` とし、`edgeX = projectPitchToScreen({ x: zPitch.x + dims.width * 0.5, y: zPitch.y }, repCamera, layout)`、`edgeY = projectPitchToScreen({ x: zPitch.x, y: zPitch.y + dims.height * 0.5 }, repCamera, layout)` から有限値 `rx = Math.abs(edgeX.sx - zProj.sx)`, `ry = Math.abs(edgeY.sy - zProj.sy)` を算出する。
    3. 代表フレームの `resolveFocusBadgeLayouts` 呼び出し（L1401-L1406）へ、代表時刻で評価した `callouts`（`slideUpOffsetPx: 0`）・`calloutLeaders`（`computeCalloutCardHalfHeight` と `resolveCalloutLeaderEndpoint` で算出）・`loftedArrows`（当該 `activeSpan` の浮き球矢印の始点/終点スクリーン座標）を渡す。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O）:
    - `space` / `highlight` / `pressing` / `danger` の `EllipseZone` を持つスライドで `evaluate25DFrame` を実行し、`preferredBadgeSlots` が例外や `NaN` なしで解決され、ゾーンと重なる `'top'` を避けたスロットが選ばれること。
    - 代表フレームにコールアウト・浮き球矢印が存在するとき、`preferredBadgeSlots` がコールアウトおよび浮き球始点/終点を回避したスロットを決定すること。
    - 浮き球矢印の `loftedArrows[0].startX` / `startY` が有限数値として出力されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
