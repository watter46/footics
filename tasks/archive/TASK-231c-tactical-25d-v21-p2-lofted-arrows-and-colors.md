# TASK-231c: 2.5D 動画 v2.1 P2-A — 浮き球 3D アーチ矢印（Layer 2 同期）・`drawWithMotion` / `hideAfterMove`・矢印セマンティック色分離

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): render lofted 3D arc arrows on layer 2 with motion timing flags and semantic colors`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential schema/ACL/palette foundation)
  - Wave 2: Phase 2, Phase 3 (parallel after Wave 1)
  - Wave 3: Phase 4, Phase 5 (parallel after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/PitchSurface25D.tsx): const stroke = isTrigger \? palette\.triggerPrimary : palette\.structurePrimary;`

## 1. Architectural Invariants & Design Decisions
- **Dependencies**: `TASK-231b` 完了後に実行。
- **Invariants (壊してはいけない前提条件)**:
  1. **浮き球矢印とボール高度の完全一致**: Layer 2 の浮き球 3D アーチ矢印は、ボールと同じ `maxLoftPx = Math.min(88, Math.max(36, distPitch * 1.15)) * proj.depthScale * layout.uiScale` と `sin(π * u)`（`u` はトリム後ではなく**全体曲線に対する進行比 `0..1`**）で投影し、`progress = 0.5` の矢印先端がボール頂点と一致すること。
  2. **Layer 1 地面影との分離**: `isLofted === true` の矢印は Layer 1（ピッチ面）には薄い地面影カーブのみを描画し、矢印本体・先端ヘッド・微グローは Layer 2（`ProjectedOverlay25D`）で描画する（二重矢印にしない）。
  3. **明示 `arrowTimings` 優先**: `patch.overlayOverrides?.arrowTimings?.[arrow.id]` が明示指定されている場合、`drawWithMotion` / `hideAfterMove` による自動展開で上書きしない。
  4. **セマンティック色分離**: `pass`（高輝度白 `#F8FAFC`＋微グロー）、`move`（黄 `#FDE047` 破線）、`dribble`（水色 `#38BDF8` 波線）、`man_mark`（橙 `#F59E0B`）を 2.5D 描画で明確に区別する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`DomainArrowAnnotation.lofted` の導入**: `src/lib/types/tactical/domain-entities.ts` の `DomainArrowAnnotationSchema` へ `lofted: z.boolean().optional()` を追加し、`arrow-normalizer.ts` で透過保持する（既存 Web ボードデータに影響ゼロ）。
  2. **浮き球判定ルール**: `convertArrowPatch` で `arrow.lofted !== undefined ? arrow.lofted : (arrow.kind === 'pass' && arrow.inheritTrajectory !== false && sourceScene?.ball?.trajectory?.lofted === true ? true : undefined)` を設定。さらに `timeline-25d.ts` でも `a.lofted === true || (a.arrowType === 'pass' && a.lofted !== false && entry.slide.ball.trajectory?.lofted === true)` で判定し、直接プロジェクト読み込みでも機能させる。
  3. **`drawWithMotion` / `hideAfterMove` 展開式**: 対象ビートの `seg`（`segStartSec = seg.startTimeMs / 1000`, `moveSec = seg.playerMoveMs / 1000`, `segEndSec = (seg.startTimeMs + seg.effectiveDurationMs) / 1000`）に対して：
     - `startSec = segStartSec`
     - `endSec = arrow.hideAfterMove ? Math.min(segEndSec, segStartSec + moveSec + 0.3) : segEndSec`
     - `drawDurationSec = arrow.drawWithMotion ? (moveSec > 0 ? moveSec : 0.4) : undefined`
  4. **テストのモック陳腐化防止**: 新規テスト `pitch-surface-25d.test.tsx` は実 `evaluate25DFrame(...)` 出力を使って描画検証する。既存の `projected-overlay-25d.test.tsx` の `createBaseFrame` には `loftedArrows: []` を同期追加する。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/tactical/acl/arrow-normalizer.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/PitchSurface25D.tsx`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`

## 2. Implementation Phases

### Phase 1: 浮き球矢印スキーマ・ACL・セマンティックカラーパレット
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-entities.ts` (DomainArrowAnnotationSchema, L145-L181)
  - `[MODIFY]` `src/lib/tactical/acl/arrow-normalizer.ts` (normalizeArrows, L115-L143)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DArrowPatchSchema, L60-L74)
  - `[MODIFY]` `video-studio/src/tactical-25d/palette.ts` (Tactical25DPalette / BLUE_CHARCOAL_V2_PALETTE, L6-L91)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/__tests__/domain-schemas.test.ts`
- **Contract**:
  ```ts
  // src/lib/types/tactical/domain-entities.ts (DomainArrowAnnotationSchema へ追加)
  //   lofted: z.boolean().optional(),

  // video-studio/src/tactical-25d/ai-director/patch-schema.ts (Ai25DArrowPatchSchema へ追加)
  //   lofted: z.boolean().optional(),
  //   drawWithMotion: z.boolean().optional(),
  //   hideAfterMove: z.boolean().optional(),

  // video-studio/src/tactical-25d/palette.ts (Tactical25DPalette 追加・更新)
  //   readonly arrowPass: string;    // '#F8FAFC'
  //   readonly arrowMove: string;    // '#FDE047'
  //   readonly arrowDribble: string; // '#38BDF8'
  //   manMarkStroke: '#F59E0B',
  //   manMarkFill: 'rgba(245,158,11,0.12)',
  //   manMarkGlow: 'rgba(245,158,11,0.36)',
  ```
  - 振る舞い仕様・境界条件:
    1. `normalizeArrows` は `typeof a.lofted === 'boolean' ? a.lofted : undefined` を保持する。
    2. `DomainArrowAnnotationSchema` / `Ai25DArrowPatchSchema` は `.strict()` を維持し、新規 3 フィールド未指定の既存データと完全互換。
- **Concrete Test Cases**:
  - 本 Phase は型・ACL・定数定義のみ（既存 `domain-schemas.test.ts` / `projection.test.ts` で回帰確認し、新規振る舞いテストは Phase 2〜5 で網羅）。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-entities.ts src/lib/tactical/acl/arrow-normalizer.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/palette.ts`

### Phase 2: パッチ適用の浮き球継承 ＆ `drawWithMotion` / `hideAfterMove` 自動展開
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (convertArrowPatch / applyAndValidateAi25DPatch, L188-L265, L825-L960)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `convertArrowPatch`: `pass` の色定数を `'#F8FAFC'` へ統一。`lofted` を `arrow.lofted !== undefined ? arrow.lofted : (arrow.kind === 'pass' && arrow.inheritTrajectory !== false && sourceScene?.ball?.trajectory?.lofted === true ? true : undefined)` で解決し、`lofted !== undefined` のとき出力オブジェクトへ含める。
    2. `hasAnyArrowTimingFlags = entries.some((e) => e.arrows.some((a) => a.drawWithMotion === true || a.hideAfterMove === true))` の場合も `provisionalPhase` と `segs` を構築する。
    3. 各エントリの対象矢印について、`patch.overlayOverrides?.arrowTimings?.[a.id]` が未指定の場合のみ `nextArrowTimings[a.id]` を自動展開し、`nextOverlayOverrides.arrowTimings` へ格納する：
       - `startSec = segStartSec`
       - `endSec = a.hideAfterMove ? Math.min(segEndSec, segStartSec + moveSec + 0.3) : segEndSec`
       - `...(a.drawWithMotion ? { drawDurationSec: moveSec > 0 ? moveSec : 0.4 } : {})`
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O）:
    - `sourceScene.ball.trajectory.lofted === true` かつ `kind: 'pass'` ➔ 変換後矢印に `lofted: true` が自動継承されること。`arrow.lofted: false` 指定時は `false` を維持すること。
    - `beat` (`transitionDurationMs: 1200, pauseMs: 1400`, `startTimeMs: 1800`) の矢印に `drawWithMotion: true, hideAfterMove: true` ➔ `arrowTimings[id]` が `{ startSec: 1.8, endSec: 3.3, drawDurationSec: 1.2 }`。
    - `overlayOverrides.arrowTimings[id]` が明示指定済み ➔ 自動展開で上書きされないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`

### Phase 3: タイムラインの浮き球 3D アーチ矢印生成 ＆ 矢印メタ拡張
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (ResolvedArrow25D / ResolvedLoftedArrow25D / Evaluated25DFrame / arrows loop, L80-L165, L240-L301, L630-L700, L785-L805)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/geometry.ts`
  - `video-studio/src/tactical-25d/projection.ts`
- **Contract**:
  ```ts
  export interface ResolvedArrow25D {
    // 既存フィールドに加えて:
    readonly color?: string;
    readonly isLofted: boolean;
  }

  export interface ResolvedLoftedArrow25D {
    readonly id: string;
    readonly d: string;
    readonly headX: number;
    readonly headY: number;
    readonly headAngleDeg: number;
    readonly color?: string;
    readonly progress: number;
    readonly opacity: number;
  }

  // Evaluated25DFrame に追加:
  //   readonly loftedArrows: readonly ResolvedLoftedArrow25D[];
  ```
  - 振る舞い仕様・境界条件:
    1. `MergedItem` に `readonly ballLofted?: boolean`（または抽出元 `slide.ball.trajectory?.lofted`）を保持し、`isLofted = a.lofted === true || (a.arrowType === 'pass' && a.lofted !== false && entry.ballLofted === true)` を判定する。
    2. `arrows` 配列には従来通り全矢印を追加し、`color: a.color` と `isLofted` を設定する（`isLofted: true` のものは Layer 1 で地面影として使われる）。
    3. `isLofted === true` の場合、Layer 2 用 `loftedArrows` エントリを生成する：
       - 始点/終点短縮済みピッチ曲線 `fullPoly`（24 分割サンプリング）の累積弧長から各点の全体比 `u ∈ [0, 1]` を算出。
       - `distPitch = Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y)`。
       - 各点 `pt` について `proj = projectPitchToScreen(pt, camera, layout)`、`maxLoftPx = Math.min(88, Math.max(36, distPitch * 1.15)) * proj.depthScale * layout.uiScale`、`syLofted = proj.sy - Math.sin(Math.PI * u) * maxLoftPx`。
       - `u <= progress` の点列（`progress` 位置の先端点は隣接サンプル間を線形補間して `sin(π * progress)` を厳密評価）からスクリーン座標 SVG パス `d`、`headX`、`headY`、`headAngleDeg` を構築。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O）:
    - `lofted: true` のパス矢印（`progress ≈ 0.5` 時刻）➔ `frame.arrows[0].isLofted === true` かつ `frame.loftedArrows.length === 1`、`loftedArrows[0].headY` が対応する地面投影点 `sy` より `maxLoftPx` 分上方に浮いていること。
    - `progress === 1` 到達時 ➔ 終点 `headY` が地面投影点 `sy` に着地（誤差 `< 1px`）すること。
    - グラウンダー矢印（`lofted` 未指定・ボール非浮き球）➔ `isLofted === false`、`loftedArrows` は空。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 4: Layer 1 矢印セマンティック色分離 ＆ 浮き球地面影カーブ描画
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/PitchSurface25D.tsx` (renderArrow / renderManMark, L46-L140)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx` (~100 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `renderArrow(arrow, palette)`:
       - `arrow.isLofted === true` の場合：地面影カーブのみ描画（`stroke="#000000"`, `strokeOpacity={0.32}`, `strokeWidth={0.62}`, `filter={undefined}`, 矢印ヘッド `<polygon>` 非描画, `data-lofted-arrow-shadow={arrow.id}`）。
       - 通常矢印の色解決（パレット固定 `#FBFF00` の上書きを廃止）：
         - `styleKind === 'pass'` ➔ `palette.arrowPass`（`#F8FAFC`）＋ `useGlow` による微グロー
         - `styleKind === 'move'` ➔ `palette.arrowMove`（`#FDE047`）＋破線
         - `styleKind === 'dribble'` ➔ `palette.arrowDribble`（`#38BDF8`）＋波線
         - `styleKind === 'structure_line'` ➔ `palette.structurePrimary`（`#CBD5E1`）
       - `data-arrow-kind={arrow.styleKind}` を `<g>` に付与して検証可能にする。
    2. `renderManMark` は更新済み `palette.manMarkStroke`（`#F59E0B`）・`manMarkFill` を使用する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`（内部 `vi.mock` 禁止・実 `evaluate25DFrame` 接続）:
    - `pass` / `move` / `dribble` / `man_mark` を含むフェーズを描画 ➔ `#F8FAFC`、`#FDE047`（`stroke-dasharray` あり）、`#38BDF8`、`#F59E0B` がそれぞれ対応要素に出力されること。
    - `lofted: true` パス矢印 ➔ `data-lofted-arrow-shadow` が出力され、Layer 1 側に `<polygon>` 矢印ヘッドが出ないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/PitchSurface25D.tsx video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`

### Phase 5: Layer 2 浮き球 3D アーチ矢印の同期描画
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (defs / loftedArrows render, L168-L270)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `<defs>` に浮き球パス用微グローフィルタ `id="lofted-arrow-glow-25d"`（`feGaussianBlur stdDeviation="2.2"`）を追加。
    2. プレイヤーピン＆フォーカスバッジの描画後・ボール描画の直前に `frameData.loftedArrows` を描画する。
    3. 各浮き球矢印は `<g key={arrow.id} data-lofted-arrow={arrow.id} opacity={arrow.opacity} filter="url(#lofted-arrow-glow-25d)">` で、`<path d={arrow.d} fill="none" stroke={palette.arrowPass} strokeWidth={3.2 * uiScale} strokeLinecap="round" strokeLinejoin="round" />` および `arrow.progress > 0.04` 時に先端 `<polygon>`（`uiScale` スケール済み三角形、`(headX, headY)`・`headAngleDeg` 配置）を描画する。
    4. `projected-overlay-25d.test.tsx` の `createBaseFrame` に `loftedArrows: []` を追加し型整合を保つ。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`（`renderToStaticMarkup`）:
    - `loftedArrows` に 1 件渡したとき `data-lofted-arrow="a-loft"`, `stroke="#F8FAFC"`, 先端 `<polygon>` が出力されること。
    - `progress = 0.02` のとき先端 `<polygon>` が非表示であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`

## 3. End-to-End Verification (P2-A Acceptance: P2-1, P2-3)
- 全 Phase 完了後、Planner が以下を実行確認する：
  1. `cd video-studio && npm run typecheck`
  2. `bun run ai:preflight`
  3. 浮き球パス（`ball.trajectory.lofted: true`, `drawWithMotion: true`, `hideAfterMove: true`）と 4 種矢印（`pass` / `move` / `dribble` / `man_mark`）を含む実パッチで `apply-patch` → `render:stills`（および遷移中フレームの静止画/動画）を出力し、**P2-1（浮き球アーチとボール軌道一致＆移動後フェードアウト）** と **P2-3（4 種矢印のセマンティック色分離）** を目視確認する。
