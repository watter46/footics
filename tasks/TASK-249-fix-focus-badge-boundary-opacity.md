# TASK-249: 2.5D ビート境界フェードイン・フェードアウトのラベル対象選手判定を実描画条件へ統一

- **Status**: `DONE`
- **Commit**: `fix(video-studio): align focus badge boundary opacity with actual labeled players`
- **Execution Waves**:
  - Wave 1: Phase 1 (single phase)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/timeline): slideOverrides\?\.\[span\.slideIndex\]`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `resolveSpanLabeledPlayerIds` の公開シグネチャ（引数 `(span, overlayOverrides)` および戻り値 `ReadonlySet<string>`）と、`computePlayerBadgeBoundaryOpacityMap` / `computeArrowsEndFadeOpacity` のフェード計算式（ビート 0 遅延なし・ビート 1 以降 `0.10s` 遅延 + `0.20s` フェードイン・終了前 `0.15s` フェードアウト）を維持する。
  2. `resolveSpanLabeledPlayerIds` の返却集合は、`timeline-25d.ts` および `resolve-players-and-ball.ts` における `shouldShowLabel` と `resolveFocusBadgeLabel(player, focusBadgeMode) !== undefined` の判定結果と 1:1 で一致させる。旧 `span.slideIndex` 参照や全ピッチ選手返却へのフォールバックは一切残さない。
  3. `video-studio/src/tactical-25d/timeline/focus-badge-opacity.ts` は React/DOM/Remotion 非依存の純粋 TypeScript モジュールかつ 300 行以内を維持し、`resolveFocusBadgeLabel` は `./resolve-players-and-ball` から単方向インポートして循環依存を発生させない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`slideOverrides` キーの統一**: `overlayOverrides?.slideOverrides?.[span.slide.id]` を参照する（`timeline-25d.ts` / `resolve-players-and-ball.ts` / `resolve-motion-trails.ts` と統一）。
  2. **`showFocusBadge === false` の早期空返却**: `slideOverride?.showFocusBadge === false` のときは空集合を返す。
  3. **スライド単位のハイライト対象抽出**: `span.slide.callouts ?? []` から `c.targetRing && c.targetPlayerId` を満たす `targetPlayerId` を `ringTargetPlayerIds` へ収集し、`player.area === 'pitch'` かつ `(player.focus?.enabled === true || ringTargetPlayerIds.has(player.id))` の選手のみ対象とする。
  4. **`labeledPlayerIds` の積集合と空配列の厳密扱い**: `Array.isArray(slideOverride?.labeledPlayerIds)` が真なら `new Set(slideOverride.labeledPlayerIds)` を作り、ハイライト対象との積集合に絞る（空配列 `[]` の場合も空集合として扱い、フォールスルーしない）。
  5. **ラベル表示可能性の 1:1 一致**: `focusBadgeMode = slideOverride?.focusBadgeMode ?? overlayOverrides?.focusBadgeMode ?? 'name'` を解決し、`resolveFocusBadgeLabel(player, focusBadgeMode) !== undefined` を満たす選手 ID のみを返す（`shirtNo` のみの選手や空白のみ `name` の選手も実描画と一致）。
  6. **コミット・プッシュ手順（Planner 統合時）**: 作業ツリーに別件の未ステージ削除が残存しているため、必ず `bun run ai:commit --task tasks/TASK-249-fix-focus-badge-boundary-opacity.md` で本タスク対象ファイルのみ分離コミットし、Colab 反映のため `git push origin main` まで実施する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`（`computePlayerBadgeBoundaryOpacityMap` 経由で間接利用、シグネチャ変更なし）

## 2. Implementation Phases

### Phase 1: `resolveSpanLabeledPlayerIds` の実描画条件 1:1 統一と実ボード回帰テスト追加
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/focus-badge-opacity.ts` (`resolveSpanLabeledPlayerIds`, L15-L37)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline/__tests__/focus-badge-v25.test.ts` (実ボード相当の回帰テスト追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline/resolve-players-and-ball.ts` (`resolveFocusBadgeLabel`, L36-L52; `shouldShowLabel`, L158-L169)
  - `video-studio/src/tactical-25d/timeline-25d.ts` (`ringTargetPlayerIds` / `highlightedIds` / `slideOverride` / `labeledPlayerIdSet`, L125-L190)
- **Contract**:
  ```ts
  import type {
    FocusBadgeMode,
    Tactical25DOverlayOverrides,
  } from '@/lib/types/tactical/domain-hierarchy';
  import { resolveFocusBadgeLabel } from './resolve-players-and-ball';

  export function resolveSpanLabeledPlayerIds(
    span: SlideSpan | undefined,
    overlayOverrides: Tactical25DOverlayOverrides | null,
  ): ReadonlySet<string>;
  ```
  - 振る舞い仕様・境界条件:
    1. `span` が `undefined` の場合は空集合を返す。
    2. `slideOverride = overlayOverrides?.slideOverrides?.[span.slide.id]` を取得し、`slideOverride?.showFocusBadge === false` の場合は即座に空集合を返す。
    3. `labeledPlayerIdSet = Array.isArray(slideOverride?.labeledPlayerIds) ? new Set(slideOverride.labeledPlayerIds) : null` とする（`[]` の場合はサイズ 0 の `Set` となり、以降の選手は 1 件も追加されない）。
    4. `ringTargetPlayerIds`: `span.slide.callouts ?? []` を走査し、`callout.targetRing && callout.targetPlayerId` の `targetPlayerId` を追加する。
    5. `focusBadgeMode`: `slideOverride?.focusBadgeMode ?? overlayOverrides?.focusBadgeMode ?? 'name'` を解決する。
    6. `span.slide.players` を走査し、以下の 4 条件をすべて満たす `player.id` のみを結果集合へ追加する:
       - `player.area === 'pitch'`
       - `player.focus?.enabled === true || ringTargetPlayerIds.has(player.id)`
       - `labeledPlayerIdSet === null || labeledPlayerIdSet.has(player.id)`
       - `resolveFocusBadgeLabel(player, focusBadgeMode) !== undefined`
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/timeline/__tests__/focus-badge-v25.test.ts`（内部 `vi.mock` 禁止・`evaluate25DFrame` と `resolveSpanLabeledPlayerIds` の純粋関数 I/O テスト）:
    - 既存 `case 1` 〜 `case 5` がすべて PASS すること。
    - `case 6 (real-board 22 players with focus.enabled toggling)`:
      - 全 22 選手（home 11 + away 11、全員 `area: 'pitch'`・名前あり）が `s0`, `s1`, `s2` に常駐し、`s0` は `p1` のみ `focus.enabled=true`、`s1` は `p1` と `p2` が `focus.enabled=true`、`s2` は `p2` のみ `focus.enabled=true`。
      - beat 1 の 1F（`startSec + 1/60`）➔ 新規フォーカス `p2` の `focusBadgeOpacity < 0.25`、継続 `p1` の `focusBadgeOpacity === 1`、非フォーカス選手は `focusBadgeOpacity === undefined` かつ `focusBadgeLabel === undefined`。
      - beat 1 中間（`startSec + 0.5`）➔ `p2` の `focusBadgeOpacity === 1`。
      - beat 1 終了前 0.15s 以内（`endSec - 0.08`）➔ 次ビート `s2` で `focus.enabled=false` になる `p1` の `focusBadgeOpacity` が `> 0` かつ `< 1` に減衰し、継続 `p2` は `1` を維持。
    - `case 7 (slideOverrides[slide.id] labeledPlayerIds / empty array / showFocusBadge: false)`:
      - 全スライドに同一選手一覧（`p1`, `p2`, `p3` 全員 `focus.enabled=true`）が存在し、`slideOverrides` に `s0: { labeledPlayerIds: ['p1'] }`, `s1: { labeledPlayerIds: ['p1', 'p2'] }`, `s2: { labeledPlayerIds: ['p2'] }`, `s3: { showFocusBadge: false }`, `s4: { labeledPlayerIds: [] }` を指定。
      - `s1` の 1F（`1 + 1/60`）➔ 新規ラベル対象 `p2` の `focusBadgeOpacity < 0.25`、継続 `p1` は `1`。
      - `s1` 終了前 0.15s 以内（`1.92`）➔ 次ビート `s2` で `labeledPlayerIds` 外になる `p1` が `0 < focusBadgeOpacity < 1` に減衰し、`p2` は `1`。
      - `s2` 終了前 0.15s 以内（`2.92`）➔ 次ビート `s3` が `showFocusBadge: false` のため `p2` が `0 < focusBadgeOpacity < 1` に減衰。
      - `s3`（`showFocusBadge: false`）および `s4`（`labeledPlayerIds: []`）➔ `resolveSpanLabeledPlayerIds` が空集合を返し、フレーム上の全選手で `focusBadgeLabel === undefined`。
    - `case 8 (targetRing callout highlight & pitch/labelable parity)`:
      - `s0` は `p1(focus.enabled=false)`、`s1` は `p1(focus.enabled=false)` を `targetRing: true, targetPlayerId: 'p1'` の callout で強調しつつ、`benchPlayer(area: 'bench', focus.enabled=true)`・`shirtOnly(name: '', shirtNo: '7', focus.enabled=true)`・`nameless(name: '   ', shirtNo: '', focus.enabled=true)` を同居させる。
      - `s1` の 1F（`1 + 1/60`）➔ `p1` の `focusBadgeOpacity < 0.25`（フェードイン発火）。
      - `resolveSpanLabeledPlayerIds` ➔ `p1` と `shirtOnly` を含み、`benchPlayer` と `nameless` を含まないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline/focus-badge-opacity.ts video-studio/src/tactical-25d/timeline/__tests__/focus-badge-v25.test.ts`
