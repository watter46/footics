# TASK-232: 2.5D戦術動画のコールアウト改行・マンマークディミング除外・浮き球影と始点マージン修正

- **Status**: `DONE`
- **Commit**: `fix(video-studio): fix 2.5d callout wrapping, man_mark dimming, lofted shadow, and arrow start margin`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d): width: 'fit-content'`
  - `rg(video-studio/src/tactical-25d): awayDimMinOpacity: 0\.22`
  - `rg(video-studio/src/tactical-25d/PitchSurface25D.tsx): stroke="#000000"`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `man_mark` による非フォーカスディミング除外は不透明度（`opacity`）のみを対象とし、`highlightRing` および `focusBadgeLabel` は付与しない（`highlightedIds` に混ぜない）。
  2. コールアウトカードの `maxWidth: '82%'`・`transform: 'translate(-50%, -50%)'`・`whiteSpace: 'pre-wrap'` は維持し、長文時の画面外はみ出しを防ぐ。
  3. 浮き球（`isLofted === true`）以外の矢印（通常パス・移動・ドリブル・`structure_line`）および選手近傍から離れた生座標矢印の描画・幾何は一切変更しない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. コールアウトカード幅は `width: 'max-content'` に完全置換する（`fit-content` との条件分岐やフォールバック禁止）。
  2. `BLUE_CHARCOAL_V2_PALETTE.awayDimMinOpacity` は `0.22` → `0.28` に変更し、既存テストの期待値も同期更新する。
  3. 浮き球パス矢印の地面影は `PitchSurface25D.tsx` の `renderArrow` で `stroke={palette.arrowPass}`（`#F8FAFC`）、`strokeOpacity={0.26}`、`strokeWidth={0.58}`、`strokeDasharray="1.8 1.4"` に統一し、黒影（`#000000`）は廃止する。
  4. `shouldShortenArrowStart` は `shouldShortenArrowEnd` と対称なシグネチャ・近接判定（`ARROW_NEAR_PLAYER_DIST` 以内に選手がいれば `true`）へ統一する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx`
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

## 2. Implementation Phases

### Phase 1: コールアウトカードの語中改行修正
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/CalloutCards25D.tsx` (CalloutCards25D L52-L77)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  - `CalloutCards25D` のカードコンテナ `style`:
    1. `width: 'fit-content'` を `width: 'max-content'` に変更する。
    2. `maxWidth: '82%'`・`left: callout.screenX`・`transform: 'translate(-50%, -50%)'`・`whiteSpace: 'pre-wrap'` は維持する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx`（内部 `vi.mock` 禁止・`renderToStaticMarkup` 直接検証）:
    - `uses max-content width with 82% maxWidth to prevent premature line wrapping near screen edges`: `screenX` が画面右寄り（例: `920`）のコールアウトをレンダリングし、出力 HTML に `width:max-content` および `max-width:82%` が含まれ、`width:fit-content` が含まれないこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/CalloutCards25D.tsx video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx`

### Phase 2: 浮き球パス矢印の地面影視認性改善
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/PitchSurface25D.tsx` (renderArrow L121-L150)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
- **Contract**:
  - `renderArrow` の `if (arrow.isLofted)` 分岐:
    1. `<path>` の属性を `stroke={palette.arrowPass}`（`#F8FAFC`）、`strokeOpacity={0.26}`、`strokeWidth={0.58}`、`strokeDasharray="1.8 1.4"`、`strokeLinecap="round"`、`strokeLinejoin="round"` とする。
    2. `data-lofted-arrow-shadow={arrow.id}`、矢じり `<polygon>` なし、`<g opacity={arrow.opacity}>` は維持する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`（内部 `vi.mock` 禁止・`renderToStaticMarkup` 直接検証）:
    - 既存テスト `renders only a ground shadow curve without an arrowhead polygon for lofted pass arrows` を更新:
      - `data-lofted-arrow-shadow="arr-lofted"` を含むこと
      - `stroke="#F8FAFC"`、`stroke-opacity="0.26"`、`stroke-dasharray="1.8 1.4"` を含むこと
      - `stroke="#000000"` および `<polygon` を含まないこと
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/PitchSurface25D.tsx video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`

### Phase 3: `man_mark` 対象選手のディミング除外・アウェイ下限調整・矢印始点近接マージン対称化
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/palette.ts` (BLUE_CHARCOAL_V2_PALETTE.awayDimMinOpacity L70)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (shouldShortenArrowStart L463-L471, evaluate25DFrame L774-L835 and L975-L1010)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/geometry.ts`
- **Contract**:
  ```ts
  function shouldShortenArrowStart(
    arrow: DomainArrowAnnotation,
    startPitch: PitchLocalPoint,
    pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>,
  ): boolean;
  ```
  - 振る舞い仕様・境界条件:
    1. `BLUE_CHARCOAL_V2_PALETTE.awayDimMinOpacity` を `0.22` → `0.28` に変更する。
    2. `evaluate25DFrame` の `manMarks` 生成ループで、有効な `man_mark`（`opacity > 0` かつ `pts.length >= 2`）の `entry.item.sourcePlayerId` / `entry.item.targetPlayerId` が存在すれば `manMarkPlayerIds: Set<string>` に追加する。
    3. 選手不透明度計算で `shouldDimNonFocus && !highlightRing && !manMarkPlayerIds.has(p.id)` のときのみ非フォーカスディミングを適用する（`manMarkPlayerIds` に含まれる選手は `baseOpacity` を維持し、`highlightRing` は `false` のまま、`focusBadgeLabel` は `undefined` のまま）。
    4. `shouldShortenArrowStart` は `arrow.sourcePlayerId && pitchPlayersById.has(arrow.sourcePlayerId)` が `true` の場合に加え、`pitchPlayersById.values()` のいずれかに対し `Math.hypot(startPitch.x - pos.x, startPitch.y - pos.y) <= ARROW_NEAR_PLAYER_DIST` を満たせば `true` を返す（`shouldShortenArrowEnd` と完全対称）。呼び出し側（L826）で `pts[0]` を渡す。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（内部 `vi.mock` 禁止・純粋関数 `evaluate25DFrame` I/O テスト）:
    - 既存ディミングテスト更新: `awayDimMinOpacity` の期待値を `0.28 / 0.45`（effective `0.28`）へ更新し、`slideOverrides.dimOthersOpacity` の下限超過ケース（例: `0.7`, `0.7 * 0.45 = 0.315 >= 0.28`）でアウェイも `0.7` になることを検証。
    - `exempts active man_mark source and target players from non-focus dimming without adding focus rings`: 1名フォーカス＋有効な `man_mark`（`sourcePlayerId` / `targetPlayerId` 指定）があるフレームで、マーク対象の非フォーカスアウェイ選手とソース選手の `opacity === 1`・`highlightRing === false`・`focusBadgeLabel === undefined` となり、マーク対象外の非フォーカスアウェイ選手は `0.28 / 0.45` にディミングされること。
    - `shortens raw-coordinate arrow start when starting near a player pin`: `sourcePlayerId` 未指定の生座標パス矢印で、始点が選手座標近傍（`ARROW_NEAR_PLAYER_DIST` 以内）のとき、選手不在の同座標矢印より始点が `ARROW_START_MARGIN` 分短縮されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/palette.ts video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
