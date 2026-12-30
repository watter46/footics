# TASK-228a: 2.5D ビート展開スキーマ・決定論補完ガード・block ゾーン修正 ＆ Web メモ整理

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add 2.5D beat expansion, deterministic layout guards, and block zone fix`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 3 (parallel)
  - Wave 2: Phase 2 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/ai-director): zoneType:\s*'pressing'`
  - `rg(video-studio/src): konva|react-konva|next/|dexie|@/lib/db`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **選手・ボール座標 100% 非破壊**: `beats[]` 展開で元スライド `basePayload.scenes[sourceSlideIndex]` を複製しても、選手座標・ボール座標・軌道フィールド・`photos`・`aspectRatio` は一切改変しない。
  2. **2.5D 描画エンジン無改変**: `video-studio/src/tactical-25d/timeline-25d.ts`、`TacticalBoard25DComposition.tsx`、`src/lib/tactical/engine/slide-timing.ts`、Share API (`src/app/api/tactical-export/share/route.ts`) は一切変更しない。
  3. **最終ビート独立尺の保証（終端ホールドセンチネル）**: `timeline-evaluator.ts` / `buildSlideSpans` は最終スライド到達時点で終了するため、`beats[]` 展開時は末尾に最終ビートの座標クローン・演出なし・`transitionDurationMs: 100`・`pauseMs: 最終ビートのpauseMs` の終端センチネル 1 枚を自動付与し、代表フレーム manifest からはセンチネルを除外する。
  4. **追加 npm 依存ゼロ**: `package.json` / `video-studio/package.json` への新規パッケージ追加を禁止する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`block` 実バグ修正**: `convertZonePatch()` の `zone.kind === 'block'` を `zoneType: 'buildup'` へ変更する（`timeline-25d.ts` の `blockBoxes` 条件 `shapeType === 'rect' && (zoneType === 'buildup' || zoneType === 'generic')` に一致）。
  2. **`beats[]` と `slides[]` の排他＆互換**: `Ai25DPatchSchema` は `beats` または `slides` のどちらか一方のみを受け付ける。`beats[]` モードは元スライドの手動 `arrows` / `zones` / `callouts` をクリアしてパッチのみ反映し、後方互換 `slides[]` モードは既存の追記挙動を維持する。
  3. **密度上限ガード**: 1 ビート（および 1 スライドパッチ）あたり `callouts <= 1`, `arrows <= 3`, `zones <= 2` を Zod `.max(...)` とバリデータの両方で強制する。
  4. **テスト規約**: 内部モジュールの `vi.mock` を禁止し、純粋関数 I/O または実 `TacticalStoreProvider` 接続のみで検証する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `src/features/tactical-unified/panels/export/export-ai-direction-panel.tsx`
  - `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`

## 2. Implementation Phases

### Phase 1: ビート展開スキーマ ＆ 決定論レイアウト・代表フレーム純粋モジュール
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (L31-L106)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts` (~190 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts` (~170 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-video-adapter.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
  - `src/lib/tactical/export/share-payload.ts`
- **Contract**:
  ```ts
  // patch-schema.ts (追加・変更箇所)
  export const Ai25DBeatModeSchema = z.enum(['hold', 'move']);
  export type Ai25DBeatMode = z.infer<typeof Ai25DBeatModeSchema>;
  export const Ai25DBeatPatchSchema: z.ZodType<Ai25DBeatPatch>;
  // fields: beatId, sourceSlideIndex, mode, pauseMs?(0..10000),
  // transitionDurationMs?(0..30000), callouts?(max 1), arrows?(max 3),
  // zones?(max 2), focusPlayerIds?, connectLines?
  // Ai25DCalloutPatchSchema: screenX?, screenY? (optional)
  // Ai25DArrowPatchSchema: points? (optional, min 2 when present)
  // Ai25DSlidePatchSchema: callouts?(max 1), arrows?(max 3), zones?(max 2)
  // Ai25DPatchSchema: beats?(min 1), slides? (refine: XOR required)
  ```
  ```ts
  // deterministic-layout.ts (公開型)
  export interface ExpandedBeatMeta {
    readonly beatId: string;
    readonly slideIndex: number;
    readonly sourceSlideIndex: number;
    readonly mode: Ai25DBeatMode;
  }
  export interface BeatPreviewFrameEntry extends ExpandedBeatMeta {
    readonly frame: number;
    readonly timeSec: number;
  }
  export interface BeatPreviewFramesManifest {
    readonly fps: 30 | 60;
    readonly durationInFrames: number;
    readonly beats: readonly BeatPreviewFrameEntry[];
  }
  export interface ResolveCalloutPositionParams {
    readonly callout: Ai25DCalloutPatch;
    readonly playerPositions: ReadonlyMap<string, PitchLocalPoint>;
    readonly aspectRatio: AspectRatio;
    readonly phase: DomainTacticalPhase;
    readonly timeSec: number;
    readonly totalSec: number;
    readonly width: number;
    readonly height: number;
    readonly cameraPreset: VideoCameraPreset;
    readonly cameraOverrides?: readonly Tactical25DCameraKeyframeOverride[];
  }
  ```
  ```ts
  // deterministic-layout.ts (公開関数シグネチャ)
  export function extractSlidePlayerPitchPositions(
    scene: TacticalSceneLike,
    aspectRatio: AspectRatio,
  ): ReadonlyMap<string, PitchLocalPoint>;
  export function resolveArrowPitchPoints(
    arrow: Ai25DArrowPatch,
    playerPositions: ReadonlyMap<string, PitchLocalPoint>,
  ):
    | { readonly ok: true; readonly points: readonly PitchLocalPoint[] }
    | { readonly ok: false; readonly error: string };
  export function resolveCalloutScreenPosition(
    params: ResolveCalloutPositionParams,
  ): { readonly screenX: number; readonly screenY: number };
  export function expandBeatsToScenes(
    baseScenes: readonly TacticalSceneLike[],
    beats: readonly Ai25DBeatPatch[],
  ): { readonly scenes: TacticalSceneLike[]; readonly beatMeta: readonly ExpandedBeatMeta[] };
  export function computeBeatPreviewFrames(
    payload: TacticalExportSharePayload,
    beatMeta: readonly ExpandedBeatMeta[],
  ): BeatPreviewFramesManifest;
  ```
  - 振る舞い仕様・境界条件:
    1. `resolveArrowPitchPoints`: `arrow.points` 指定時はそのまま返す。省略時は `sourcePlayerId` & `targetPlayerId` 両方必須（欠落またはマップ不在時は `{ ok: false, error }`）。`curveType` が `'curved'` または `'arc'` の場合、中点 `((s.x+e.x)/2, (s.y+e.y)/2)` から法線単位ベクトル `(-dy/len, dx/len)` 方向へ `clamp(len * 0.18, 3, 12)` オフセットした 3 点目（`x, y` を `[2, 98]` へクランプ、`len < 0.001` は 2 点直線）を `[start, ctrl, end]` として返す。
    2. `resolveCalloutScreenPosition`: `screenX` / `screenY` が両方指定済みならそのまま返す。ターゲット（`targetPlayerId` ➔ `targetPitch` ➔ 未指定は `(50, 50)`）を `resolvePitchLayout25D` + `sampleCamera25D` + `projectPitchToScreen` で画面正規化座標 `(tx, ty) = (proj.sx / width, proj.sy / height)` へ投影。未指定 `screenX = tx < 0.45 ? 0.28 : tx > 0.55 ? 0.72 : 0.5`、未指定 `screenY = ty < 0.35 ? 0.78 : 0.18`。ターゲットとの距離 `< 0.16` なら未指定軸を反転退避（`screenY` 未指定なら `0.18 <-> 0.78`、それ以外は `screenX` を `1 - screenX`）し、最終値を `[0.05, 0.95]` / `[0.08, 0.85]` へクランプ。
    3. `expandBeatsToScenes`: 各ビートは `structuredClone(baseScenes[beat.sourceSlideIndex])` で複製し、選手・ボール座標および軌道フィールドは一切改変しない。`id = `${baseId}__beat_${beat.beatId}``、`arrows = []`、`zones = []`、`callouts = []`。`mode === 'hold'` は `transitionDurationMs = beat.transitionDurationMs ?? 0`, `pauseMs = beat.pauseMs ?? 1800`、`mode === 'move'` は省略時に元スライド値を維持。末尾に最終ビート座標のクローン（`id = `${lastId}__end_hold``, `arrows/zones/callouts = []`, `transitionDurationMs = 100`, `pauseMs = lastScene.pauseMs ?? 1800`）を 1 枚追加し、`beatMeta` には展開ビート分のみ返す。
    4. `computeBeatPreviewFrames`: `resolveTacticalVideoMetadata(payload)` と `resolveEffectiveSlideSegments(meta.phase.slides)` を使用。各 `beatMeta[i]` に対し `seg = segs[beat.slideIndex]`（単一スライド時は `startTimeMs = 0, playerMoveMs = 0, playerPauseMs = totalMs, effectiveDurationMs = totalMs`）から `sampleMs = seg.playerPauseMs > 0 ? seg.startTimeMs + seg.playerMoveMs + seg.playerPauseMs * 0.5 : seg.startTimeMs + seg.effectiveDurationMs * 0.5` を算出し、`frame = clamp(Math.round((sampleMs / 1000) * fps), 0, durationInFrames - 1)` を返す。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts`（純粋関数 I/O・`vi.mock` 禁止）:
    - `case 1`: `Ai25DPatchSchema` が `beats[]` と `slides[]` の排他チェック・密度上限超過（`callouts: 2`, `arrows: 4`, `zones: 3`）を拒否すること。
    - `case 2`: `resolveArrowPitchPoints` が `points` 省略時に直線 2 点・`curved`/`arc` 3 点を `[2, 98]` 内で決定論生成し、片側 ID 欠落時に `ok: false` を返すこと。
    - `case 3`: `resolveCalloutScreenPosition` が `screenX`/`screenY` 省略時にターゲット投影位置と距離 `>= 0.16` 離れた安全位置へ配置し、上部ターゲット時は下部帯 (`0.78`) へ退避すること。
    - `case 4`: `expandBeatsToScenes` が 3 スライド ➔ 5 ビート（`hold` + `move`）を展開し、元座標不変・一意 ID・手動アノテーション初期化・末尾センチネル付与（計 6 シーン、`beatMeta.length === 5`）を満たすこと。
    - `case 5`: `computeBeatPreviewFrames` がセンチネルを除外した 5 ビート分の単調増加フレーム番号を `[0, durationInFrames - 1]` 内で返すこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/ai-director/deterministic-layout.ts video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/deterministic-layout.test.ts && npm --prefix video-studio run typecheck`

### Phase 2: `apply-and-validate.ts` の実バグ修正・ビート展開統合・検証強化
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (L35-L600)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts` (L96-L368)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  ```ts
  export interface Apply25DPatchResult {
    readonly ok: boolean;
    readonly payload?: TacticalExportSharePayload;
    readonly beatMeta?: readonly ExpandedBeatMeta[];
    readonly errors: readonly string[];
    readonly pinWarnings: readonly PinOverlapWarning[];
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `convertZonePatch`: `zone.kind === 'block'` の `zoneType` を `'pressing'` ➔ **`'buildup'`** へ修正（`shapeType: 'rect'`, `color: '#94A3B8'`, `opacity: 0.14`, `strokeColor: '#CBD5E1'` 維持）。
    2. `beats[]` 検証:
       - `beatId` 重複禁止（エラー報告）。
       - `sourceSlideIndex` が `0..basePayload.scenes.length - 1` の範囲外ならエラー。
       - 単調非減少検証: `beats[i].sourceSlideIndex < beats[i - 1].sourceSlideIndex` なら明確なエラーを返す。
       - 密度上限（`callouts <= 1`, `arrows <= 3`, `zones <= 2`）をスキーマ通過後も防御確認する。
    3. 矢印補完・検証: 各ビート（またはスライド）の `extractSlidePlayerPitchPositions()` を使い `resolveArrowPitchPoints()` で解決し、全点がピッチ範囲 `[2, 98]` に収まることを検証してから `convertArrowPatch()` へ渡す。
    4. コールアウト自動配置: 展開済みシーン列（コールアウト未追加状態）から `sharePayloadToNormalizedProject` で仮 `phase` と `resolveEffectiveSlideSegments` 準拠のビート代表時刻を算出し、`resolveCalloutScreenPosition()` で `screenX`/`screenY` を補完してから `convertCalloutPatch()` を適用する。
    5. 後方互換 `slides[]` モード: 既存通り元スライド 1:1 複製＋アノテーション追記を維持し、`beatMeta` には各スライドの `{ beatId: 'slide-' + idx, slideIndex: idx, sourceSlideIndex: idx, mode: 'move' }` を返す。
    6. 既存 `apply-and-validate.test.ts`: `z-block` の期待値を `zoneType: 'buildup'` へ更新し、既存 `ConnectLine` アサーションを現行 `ConnectLineSchema` 既定値（`glowBlur` / `glowOpacity`）と整合させた上で新規テストを追加する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O・`vi.mock` 禁止）:
    - `case 1`: `zone.kind === 'block'` パッチ適用後、`zoneType === 'buildup'` かつ `evaluate25DFrame()`（`timeline-25d.ts`）で `blockBoxes` に 1 件以上描画されること。
    - `case 2`: 3 スライド入力へ 5 ビート（`0a:hold, 0b:hold, 1a:move, 2a:move, 2b:hold`）を適用 ➔ 選手・ボール座標不変、`scenes.length === 6`（終端センチネル含む）、`beatMeta.length === 5`、`0a` の `pauseMs === 1800`・`transitionDurationMs === 0`、元スライド手動矢印が引き継がれないこと。
    - `case 3`: `sourceSlideIndex` 逆行 (`[0, 2, 1]`) および重複 `beatId` が `ok: false` で拒否されること。
    - `case 4`: `points` 省略矢印（`sourcePlayerId` + `targetPlayerId`）と `screenX`/`screenY` 省略コールアウトが自動補完されて `ok: true` になり、1 ビートあたり矢印 4 本・コールアウト 2 件・ゾーン 3 件が `ok: false` になること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts && npm --prefix video-studio run typecheck`

### Phase 3: Web エクスポート画面の演出メモ欄軽量整理
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/export-ai-direction-panel.tsx` (L18-L54)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx` (L230-L307)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/export/export-modal-body.tsx`
- **Contract**:
  - `export-ai-direction-panel.tsx`:
    - ラベル文言: `演出メモ（任意・空欄で OK）`
    - `textarea` の `aria-label`: `演出メモ（任意）`
    - `placeholder`: `任意メモ（空欄で OK。例: 前半の4-4-2ブロックとハーフスペース侵入に注目）`
    - 既存 props・`MAX_AI_DIRECTION_LENGTH = 4000`・クリアボタン・`onKeyDown` stopPropagation・ストア `aiDirection` 更新挙動は一切変更しない。
  - `export-modal-body.test.tsx`:
    - `getByLabelText('AI 2.5D 演出指示')` / `queryByLabelText('AI 2.5D 演出指示')` を `'演出メモ（任意）'` へ同期更新。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`（実 `TacticalStoreProvider` 接続・内部 `vi.mock` 禁止）:
    - `case 1`: Video タブ表示時に `演出メモ（任意）` 入力で実 `documentStore` の `aiDirection` が更新されること。
    - `case 2`: Image / JSON タブ表示時には `演出メモ（任意）` 入力欄が表示されないこと。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/export-ai-direction-panel.tsx src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`
