# TASK-237a: 2.5D 戦術動画レンダラー v2.4 — スキーマ基盤・相手ラベル灰色分離・バッジ同士 AABB 衝突回避

- **Status**: `DONE`
- **Commit**: `feat(video-studio): separate away badge palette and enforce badge-to-badge AABB avoidance (v2.4 part 1)`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. 既存の `beats-patch.json` / `enhanced.json` とのスキーマ後方互換を 100% 維持する（新規フィールドはすべて `.optional()`）。
  2. `home` チームの名前ラベルは従来の黄色枠（`palette.triggerPrimary`）・白文字（`palette.cardTextStructure`）を維持する。
  3. 静的障害物（選手ピン・ボール・ゾーン）に対する `preferredSlots` ロック（ビート中のフリッカー防止）は維持し、**確定済み他バッジとの衝突時のみ**ロックを解除する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. 相手チーム（`team === 'away'`）の名前ラベル配色は `Tactical25DPalette` に `focusBadgeAwayStroke: '#CBD5E1'`・`focusBadgeAwayText: '#E2E8F0'` として定義し、バッジ枠線およびコネクタ線に `focusBadgeAwayStroke`、文字色に `focusBadgeAwayText` を適用する。
  2. 名前バッジ同士の衝突回避は、8方向候補の選定を「① 確定済み他バッジ（マージン込み AABB）との重なり面積 0 を最優先 ➔ ② 全 8 方向で衝突不可避な場合は他バッジとの合計重なり面積最小を最優先 ➔ ③ 同点時は従来の静的コスト最小」の辞書式順序で決定する。
  3. `Tactical25DCameraKeyframeOverrideSchema` に `easing?: 'ease-in-out' | 'ease-out'`、`Tactical25DBeatDisplayOverrideSchema` に `labeledPlayerIds?: string[]`、`Ai25DBeatPatchSchema` に `cameraTransitionMs?: number` / `labeledPlayerIds?: string[]`、`Ai25DSlidePatchSchema` に `labeledPlayerIds?: string[]` を追加し、後続タスク（`TASK-237b`）の型契約を確定する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
  - `video-studio/src/tactical-25d/focus-badge-layout.ts`

## 2. Implementation Phases

### Phase 1: スキーマ拡張（v2.4）と相手チームバッジ配色トークン追加
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (Tactical25DCameraKeyframeOverrideSchema L65-L76, Tactical25DBeatDisplayOverrideSchema L135-L147)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DSlidePatchSchema L130-L145, Ai25DBeatPatchSchema L148-L170)
  - `[MODIFY]` `video-studio/src/tactical-25d/palette.ts` (Tactical25DPalette L6-L51, BLUE_CHARCOAL_V2_PALETTE L53-L98)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/projection.ts`
- **Contract**:
  ```ts
  // domain-hierarchy.ts: Tactical25DCameraKeyframeOverrideSchema に追加
  easing: z.enum(['ease-in-out', 'ease-out']).optional(),
  // domain-hierarchy.ts: Tactical25DBeatDisplayOverrideSchema に追加
  labeledPlayerIds: z.array(z.string().min(1)).optional(),

  // patch-schema.ts: Ai25DBeatPatchSchema に追加
  cameraTransitionMs: z.number().finite().min(0).max(5000).optional(),
  labeledPlayerIds: z.array(z.string().min(1)).optional(),
  // patch-schema.ts: Ai25DSlidePatchSchema に追加
  labeledPlayerIds: z.array(z.string().min(1)).optional(),

  // palette.ts: Tactical25DPalette / BLUE_CHARCOAL_V2_PALETTE に追加
  readonly focusBadgeAwayStroke: string; // '#CBD5E1'
  readonly focusBadgeAwayText: string;   // '#E2E8F0'
  ```
  - 振る舞い仕様・境界条件:
    1. 既存スキーマの `.strict()` 制約を維持したまま、新規フィールドをすべて `.optional()` として追加する。
    2. `labeledPlayerIds` は空配列 `[]` を許容する（ハイライトのみ・ラベル非表示の表現に利用）。
    3. `cameraTransitionMs` は `0`（補間抑止）から `5000` までの有限数値を許容する。
- **Concrete Test Cases**:
  - 型・スキーマ互換確認は `bun run ai:check` の TypeScript 検査および後続 Phase のテストで検証する。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/palette.ts`

### Phase 2: 名前バッジ同士の AABB 衝突回避強化
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/focus-badge-layout.ts` (resolveFocusBadgeLayouts L482-L651)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/callout-metrics.ts`
- **Contract**:
  ```ts
  // resolveFocusBadgeLayouts の公開シグネチャは変更しない
  export function resolveFocusBadgeLayouts(
    players: readonly BadgeLayoutPlayerInput[],
    uiScale: number,
    options: FocusBadgeLayoutOptions25D,
  ): ReadonlyMap<string, FocusBadgeBox25D>;
  ```
  - 振る舞い仕様・境界条件:
    1. `preferredSlot` のロック判定（L520-L544）で、画面外はみ出し `overflowPx === 0` に加え、確定済み他バッジ障害物（`placedObstacles`）との合計重なり面積が `0` である場合のみ `locked = true` とする。他バッジと重なる場合はロックを解除し 8 方向探索へフォールバックする（ピン・ボール・ゾーン等の `staticObstacles` との重なり時は従来通りロックを維持）。
    2. 8 方向探索ループ（L546-L615）で、各候補について `badgeOverlapArea = sum(computeOverlapArea(left, right, top, bottom, obs) for obs of placedObstacles)` と `staticCost`（`spec.bias` + 画面外はみ出し + `staticObstacles` + `calloutLeaders`）を分離して算出し、以下の辞書式順序で最良候補を選ぶ：
       - `badgeOverlapArea` が小さい候補を最優先（非衝突 `0` が衝突 `> 0` に常に勝つ）。
       - `badgeOverlapArea` が同点（浮動小数点許容 `1e-6` 以内）の場合は `staticCost` が小さい候補を採用する。
    3. 確定済みバッジの `placedObstacles` 追加時は既存マージン（`collidePadX = 6 * uiScale`, `collidePadY = 4 * uiScale`）を維持する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`（純粋関数 I/O テスト・`vi.mock` 禁止）:
    - `case 1 (preferredSlots unlock on badge collision)`: 近接 2 選手（例: `Vitinha`, `Fabián`）の両方に同一方向 `preferredSlots` を指定しても、2 人目のバッジがロック解除されて 1 人目のバッジ矩形（`left/right/top/bottom`）と非重複になること。
    - `case 2 (4 clustered players zero overlap)`: 密集した 4 名フォーカス（`1a` 相当）で、全バッジペアの `rectsOverlap(a, b)` が `false` であること。
    - `case 3 (minimum overlap area fallback when all 8 slots collide)`: 全 8 方向が既配置バッジ群と衝突せざるを得ない密集配置で、選ばれるスロットの他バッジ合計重なり面積が他 7 方向のいずれの合計重なり面積以下であること。
    - 既存テスト（静的障害物での `preferredSlots` ロック含む）が全件 PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/focus-badge-layout.ts video-studio/src/tactical-25d/__tests__/focus-badge-layout.test.ts`

### Phase 3: 相手チーム名前ラベルの灰色系配色分離
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (ProjectedOverlay25D L445-L500)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  ```ts
  // ProjectedOverlay25D の Props シグネチャは変更しない
  // バッジ描画ループ内の配色分岐:
  // const isAway = player?.team === 'away';
  // const badgeStroke = isAway ? palette.focusBadgeAwayStroke : palette.triggerPrimary;
  // const badgeTextFill = isAway ? palette.focusBadgeAwayText : palette.cardTextStructure;
  ```
  - 振る舞い仕様・境界条件:
    1. バッジ `<g>` に `data-focus-badge-team={player?.team ?? 'home'}` を付与する（既存の `data-focus-badge={box.label}` は維持）。
    2. `player?.team === 'away'` のとき、バッジ `<rect stroke>` およびコネクタ `<line stroke>` に `palette.focusBadgeAwayStroke`（`#CBD5E1`）、`<text fill>` に `palette.focusBadgeAwayText`（`#E2E8F0`）を適用する。
    3. `home`（および `away` 以外）のとき、従来通り `<rect stroke>`・`<line stroke>` に `palette.triggerPrimary`（`#FBFF00`）、`<text fill>` に `palette.cardTextStructure`（`#F8FAFC`）を適用する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`（実コンポーネント描画テスト・`vi.mock` 禁止）:
    - `case 1 (home vs away badge colors)`: `home` 選手と `away` 選手の両方がハイライト・バッジ表示されるフレームを描画し、`home` バッジが `stroke="#FBFF00"` / `fill="#F8FAFC"`、`away` バッジが `stroke="#CBD5E1"` / `fill="#E2E8F0"` かつ `data-focus-badge-team="away"` であること。
    - `case 2 (away connector stroke)`: `away` 選手のバッジが `top` 以外へ回避してコネクタ線が描画される場合、`<line data-focus-badge-connector>` の `stroke` も `palette.focusBadgeAwayStroke`（`#CBD5E1`）であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
