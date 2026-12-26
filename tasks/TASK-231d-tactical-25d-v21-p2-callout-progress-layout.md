# TASK-231d: 2.5D 動画 v2.1 P2-B — コールアウト `**語句**` 強調・上部ビート進捗バー・4:5 ピッチ縦配置最適化

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): add callout emphasis spans, top beat progress bar, and optimize 4:5 pitch vertical layout`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3, Phase 4 (parallel after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/projection.ts): // '4:5' and '1:1'`

## 1. Architectural Invariants & Design Decisions
- **Dependencies**: `TASK-231c` 完了後に実行（v2.1 連番タスクの最終仕上げ）。
- **Invariants (壊してはいけない前提条件)**:
  1. **4:5 以外のアスペクト比を不変に保つ**: `pitchH = height * 0.70` および下寄せ `defaultTyOffset = 72` は **`aspectRatio === '4:5'` のみ** に適用し、`9:16` / `16:9` / `1:1` の `pitchW` / `pitchH` / `defaultTyOffset = 16` は一切変更しない。
  2. **4:5 縦配置の収容保証**: 4:5（1080×1350）において、標準斜め俯瞰（`tilt = 43°, scale = 0.98`）で上部テキスト帯 ~34%・ピッチ帯 ~58%・下端余白 ~7.8% となり、かつ真上 2D（`tilt = 0°, scale = 0.98`）でもピッチ上下端が画面内に完全収容されること。
  3. **`**強調語**` 記法の幅計測整合**: `callout-metrics.ts` は `**` マーカーを除いた表示文字だけでカード幅を推定し、強調記法によるカード幅の過剰膨張や衝突判定ズレを起こさないこと。
  4. **上部進捗バーと既存 UI の非干渉**: 上部進捗バーは `top: Math.round(16 * uiScale)` に配置し、右上ロゴ（`top: 36 * uiScale`）やコールアウト最小 Y（`0.05 * height`）と重ならないこと。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`PitchLayout25D.defaultTyOffset` による SSOT 化**: `resolvePitchLayout25D` が `defaultTyOffset`（`4:5` は `72`、その他は `16`）を返し、`sampleCamera25D`（`static_tilt`, `director_track`, `auto_cinematic`）および `resolveBeatCameraKeyframe` のすべてがこの値を基準 Y オフセットとして使用する。
  2. **`trigger` コールアウトのコントラスト保証**: `structure` カードは通常文字 `#F8FAFC`・`**語句**` を `palette.cardAccentStructure`（`#38BDF8`）＋`fontWeight: 900`・左縦アクセントバー `#38BDF8`。`trigger` カードは `**語句**` を 1 つ以上含む場合、通常文字を `#F8FAFC`・`**語句**` を `palette.cardAccentTrigger`（`#FBFF00`）＋`fontWeight: 900` にして強調が際立つようにし、`**` を含まない従来カードは現行通り本文 `#FBFF00` を維持する。左縦アクセントバーは常に `palette.cardAccentTrigger`（`#FBFF00`）。
  3. **上部進捗バーの表示制御**: `showProgressBar?: boolean`（既定 `true`）を `Ai25DPatchSchema` / `Tactical25DOverlayOverridesSchema` へ追加し、`totalBeats >= 1 && showProgressBar` のときに全ビート数分のセグメントを描画する。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/callout-metrics.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/CalloutCards25D.tsx`
  - `video-studio/src/TacticalBoard25DComposition.tsx`

## 2. Implementation Phases

### Phase 1: `showProgressBar` スキーマ ＆ コールアウト `**語句**` パーサー・幅計測
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (Tactical25DOverlayOverridesSchema, L100-L125)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DPatchSchema, L129-L155)
  - `[MODIFY]` `video-studio/src/tactical-25d/callout-metrics.ts` (L1-L66)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/callout-metrics.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
- **Contract**:
  ```ts
  // domain-hierarchy.ts (Tactical25DOverlayOverridesSchema) & patch-schema.ts (Ai25DPatchSchema):
  //   showProgressBar: z.boolean().optional(),

  // video-studio/src/tactical-25d/callout-metrics.ts
  export interface CalloutTextSegment {
    readonly text: string;
    readonly highlighted: boolean;
  }
  export function parseCalloutLineSegments(line: string): readonly CalloutTextSegment[];
  export function stripCalloutEmphasisMarkers(line: string): string;
  ```
  - 振る舞い仕様・境界条件:
    1. `parseCalloutLineSegments` は `/\*\*([^*]+)\*\*/g` で文字列を分割し、マッチ部分を `{ text: group1, highlighted: true }`、非マッチ部分を `{ text, highlighted: false }` として空文字スパンを除いて返す。未閉鎖の `**` は通常テキストとして保持する。
    2. `stripCalloutEmphasisMarkers` は `parseCalloutLineSegments(line).map((s) => s.text).join('')` を返す。
    3. `measureLineEmWidth(line)` は `stripCalloutEmphasisMarkers(line)` に対して幅を計算する（`**ラヴィア**が引き出す` と `ラヴィアが引き出す` が同一幅になる）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/callout-metrics.test.ts`（純粋関数 I/O）:
    - `'**ラヴィア**が中央で受ける'` ➔ `[{ text: 'ラヴィア', highlighted: true }, { text: 'が中央で受ける', highlighted: false }]`。
    - 複数強調 `'**A**と**B**'` ➔ 3 スパン（`A`・`B` が `highlighted: true`）。
    - 未閉鎖 `'**途中'` ➔ `[{ text: '**途中', highlighted: false }]`。
    - `estimateCalloutCardBox(['**ラヴィア**反転'], 1.05, 1080).widthPx === estimateCalloutCardBox(['ラヴィア反転'], 1.05, 1080).widthPx`。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/callout-metrics.ts video-studio/src/tactical-25d/__tests__/callout-metrics.test.ts`

### Phase 2: 4:5 ピッチ縦配置の最適化 (`pitchH = height * 0.70`, `defaultTyOffset = 72`)
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/projection.ts` (PitchLayout25D / resolvePitchLayout25D / sampleCamera25D / resolveBeatCameraKeyframe, L30-L38, L132-L166, L257-L376)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projection.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/PitchSurface25D.tsx`
- **Contract**:
  ```ts
  export interface PitchLayout25D {
    readonly width: number;
    readonly height: number;
    readonly pitchW: number;
    readonly pitchH: number;
    readonly perspective: number;
    readonly uiScale: number;
    readonly isHorizontal: boolean;
    readonly defaultTyOffset: number; // '4:5' -> 72, others -> 16
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `resolvePitchLayout25D` で `aspectRatio === '4:5'` を明示分岐し、`pitchH = height * 0.70`、`pitchW = pitchH * (2 / 3)`、`defaultTyOffset = 72` を返す。`1:1` は `pitchH = height * 0.62`, `pitchW = pitchH * (2 / 3)`, `defaultTyOffset = 16` を維持。`16:9` / `9:16` も既存寸法＋`defaultTyOffset = 16` を維持。
    2. `sampleCamera25D`:
       - `static_tilt`: `ty: layout.defaultTyOffset * uiScale`。
       - `director_track`: `ty: (layout.defaultTyOffset + dir.panY) * uiScale`。
       - `auto_cinematic`: 従来の `ty` (`24`, `18`, `14`) を `layout.defaultTyOffset + (8 / 2 / -2)` として相対計算する（`defaultTyOffset = 16` では完全一致、`4:5` では `80 / 74 / 70` で下寄せ追従）。
    3. `resolveBeatCameraKeyframe`: `rawTy = (layout.defaultTyOffset * uiScale - y2 * scale) / uiScale`。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projection.test.ts`（純粋関数 I/O）:
    - 4:5 (1080×1350): `pitchH === 945`, `pitchW === 630`, `defaultTyOffset === 72`。
    - 4:5 `static_tilt` (`tilt = 43°`) のピッチ上端 `p(50, 0)` と下端 `p(50, 100)` 投影: `sy_top / height` が `0.30..0.38`、下端余白 `(height - sy_bot) / height` が `0.05..0.10`（圧縮成功）。
    - 4:5 真上 2D (`tilt = 0°`) のピッチ上下端が `[0, height]` 内に完全収容されること。
    - 9:16 / 16:9 / 1:1 の `defaultTyOffset === 16` と既存 `case 3〜7` が完全パスすること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/projection.ts video-studio/src/tactical-25d/__tests__/projection.test.ts`

### Phase 3: パッチ適用の `showProgressBar` 結線
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (applyAndValidateAi25DPatch, L825-L865)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `patch.showProgressBar !== undefined` の場合、`nextOverlayOverrides = { ...nextOverlayOverrides, showProgressBar: patch.showProgressBar }` へ格納する。
    2. 未指定時は既存の `overlayOverrides.showProgressBar` をそのまま保持する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O）:
    - `showProgressBar: false` を含むパッチ ➔ `payload.overlayOverrides?.showProgressBar === false`。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`

### Phase 4: タイムラインのビート進捗メタ (`beatProgress`) 算出 ＆ 型同期
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (ResolvedBeatProgress25D / Evaluated25DFrame / evaluate25DFrame, L145-L165, L375-L410, L785-L805)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx` (createBaseFrame に `beatProgress` 追加)
- **Reference Files (Read-Only)**:
  - `video-studio/src/TacticalBoard25DComposition.tsx`
- **Contract**:
  ```ts
  export interface ResolvedBeatProgress25D {
    readonly totalBeats: number;
    readonly activeBeatIndex: number;    // 0 .. Math.max(0, totalBeats - 1)
    readonly activeBeatProgress: number; // 0 .. 1 within active beat
  }
  // Evaluated25DFrame に追加:
  //   readonly beatProgress: ResolvedBeatProgress25D;
  ```
  - 振る舞い仕様・境界条件:
    1. `spans.length === 0` のときは `{ totalBeats: 0, activeBeatIndex: 0, activeBeatProgress: 0 }`。
    2. `spans.length >= 1` のときは、`timeSec < spans[0].startSec` なら index `0`・progress `0`、`timeSec >= spans[last].endSec` なら index `last`・progress `1`、該当スパン内なら `(timeSec - span.startSec) / Math.max(0.001, span.endSec - span.startSec)` を `[0, 1]` にクランプして返す。
    3. `projected-overlay-25d.test.tsx` の `createBaseFrame` へ `beatProgress: { totalBeats: 1, activeBeatIndex: 0, activeBeatProgress: 0.5 }` を追加して全体型整合を維持する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O）:
    - 3 ビート（`[0..1.8]`, `[1.8..4.2]`, `[4.2..6.6]`）で `timeSec = 0.9` ➔ `{ totalBeats: 3, activeBeatIndex: 0, activeBeatProgress: 0.5 }`、`timeSec = 3.0` ➔ `{ totalBeats: 3, activeBeatIndex: 1, activeBeatProgress: 0.5 }`。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`

### Phase 5: コールアウト `**語句**` 強調・左縦アクセントバー ＆ 上部ビート進捗バー描画
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/palette.ts` (cardAccentStructure / cardAccentTrigger, L25-L84)
  - `[MODIFY]` `video-studio/src/tactical-25d/CalloutCards25D.tsx` (L1-L95)
  - `[MODIFY]` `video-studio/src/TacticalBoard25DComposition.tsx` (top progress bar, L65-L126)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx` (~110 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/callout-metrics.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  ```ts
  // palette.ts 追加:
  //   readonly cardAccentStructure: string; // '#38BDF8'
  //   readonly cardAccentTrigger: string;   // '#FBFF00'
  // TacticalBoard25DComposition.tsx 内補助コンポーネント (export して直接単体テスト可):
  export function BeatProgressBar25D(props: {
    readonly beatProgress: ResolvedBeatProgress25D;
    readonly palette: Tactical25DPalette;
    readonly uiScale: number;
  }): React.JSX.Element | null;
  ```
  - 振る舞い仕様・境界条件:
    1. `CalloutCards25D.tsx`:
       - 各行を `parseCalloutLineSegments(line)` で分割し、`highlighted === true` のスパンを `<span data-callout-emphasis="true" style={{ color: accentColor, fontWeight: 900 }}>` で描画する（`structure` は `palette.cardAccentStructure`、`trigger` は `palette.cardAccentTrigger`）。
       - `trigger` カードでいずれかの行に `highlighted === true` が含まれる場合、ベース本文色を `palette.cardTextStructure`（`#F8FAFC`）にして強調スパンとのコントラストを確保する（強調なし `trigger` カードは従来通り `palette.triggerPrimary`）。
       - カード左端に縦アクセントバー（`data-callout-accent-bar="true"`, 幅 `4 * uiScale`, 背景 `accentColor`, `borderRadius: 2 * uiScale`, 上下余白 `6 * uiScale` または左端一体配置）を追加する。
    2. `TacticalBoard25DComposition.tsx`:
       - `showProgressBar = meta.overlayOverrides?.showProgressBar ?? true` が `true` かつ `frameData.beatProgress.totalBeats >= 1` のとき、`BeatProgressBar25D` を上部セーフエリア（`top: Math.round(16 * uiScale)`, `left/right: Math.round(44 * uiScale)`）に描画する。
       - 各セグメント: `idx < activeBeatIndex` は完了色（`rgba(248,250,252,0.85)`）、`idx === activeBeatIndex` はトラック内に `width: ${Math.round(activeBeatProgress * 100)}%` のハイライトフィル（`palette.brandPrefix` または `#F8FAFC`）、`idx > activeBeatIndex` は未到達トラック（`rgba(226,232,240,0.22)`）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx`（内部 `vi.mock` 禁止・`renderToStaticMarkup`）:
    - `structure` カード `'**ラヴィア**が中央で受ける'` ➔ `data-callout-emphasis="true"`・`#38BDF8`・`data-callout-accent-bar="true"` が出力され、`**` 記号が生出力されないこと。
    - `trigger` カード `'**背後**へのスルーパス'` ➔ 本文ベース色が `#F8FAFC`、強調スパンが `#FBFF00` でコントラスト分離されていること。
    - `BeatProgressBar25D`（`totalBeats: 4, activeBeatIndex: 1, activeBeatProgress: 0.5`）➔ 4 セグメントが出力され、進行中セグメントのフィル幅が `50%` であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/palette.ts video-studio/src/tactical-25d/CalloutCards25D.tsx video-studio/src/TacticalBoard25DComposition.tsx video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx`

## 3. End-to-End Verification (All v2.1 Acceptance Criteria: P0-1 〜 P2-3)
- 全連番タスク（`TASK-231a` → `TASK-231d`）完了後、以下の統合検証を実施する：
  1. **型チェック・Lint・ユニットテスト・全体ビルド**:
     - `cd video-studio && npm run typecheck`
     - `bun run ai:preflight`
  2. **実パッチ静止画検証 (`render:stills`)**:
     - `video-studio/src/sample-project-25d.json`（または実試合 `base.json`）に対して全 v2.1 機能（`focusBadgeMode: 'name'`, `showFocusBadge: false` ビート, `targetPlayerId` コールアウト, `sourcePlayerId` 矢印, `focusPlayerIds` ディミング, 既定 `brand`, `beats[0].camera.introFrom` + `drift: 'subtle_orbit'` + `tilt: 0`, 浮き球 `lofted: true` + `drawWithMotion` + `hideAfterMove`, `**語句**` 強調, `showProgressBar: true`, 4 種矢印）を含むテストパッチを作成。
     - `npm --prefix video-studio run apply-patch -- --input <base.json> --patch <v21-patch.json> --output /tmp/v21-props.json --preview-frames-out /tmp/v21-frames.json`
     - `npm --prefix video-studio run render:stills -- --props /tmp/v21-props.json --frames /tmp/v21-frames.json --out-dir /tmp/v21-stills`
  3. **動画レンダリング検証 (`remotion render`)**:
     - `npm --prefix video-studio run render -- --props=/tmp/v21-props.json /tmp/v21-preview.mp4`（または冒頭・浮き球遷移フレーム範囲指定）を実行し、仕様書 §5 の全 8 項目（**P0-1〜P2-3**）をフレーム単位および再生で確認する。
