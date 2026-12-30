# TASK-228b: Antigravity 連携決定論 CLI 3 本・旧 Gemini 経路廃止 ＆ Colab 純粋レンダリング工場化

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add deterministic AI director CLIs, remove Gemini client, and convert Colab notebook to pure render factory`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel; prerequisite: `TASK-228a` DONE)
  - Wave 2: Phase 3 (`video-studio/package.json` & `colab/render_video.ipynb`; `agent-access-guard` の制約により Planner 直接実行, sequential after Wave 1)
- **Negative Contracts**:
  - `absent: video-studio/src/tactical-25d/ai-director/gemini-client.ts`
  - `absent: video-studio/src/tactical-25d/ai-director/enhance-cli.ts`
  - `absent: video-studio/src/tactical-25d/ai-director/prompt-builder.ts`
  - `absent: video-studio/src/tactical-25d/ai-director/__tests__/gemini-client.test.ts`
  - `rg(colab/render_video.ipynb): GEMINI_API_KEY|AI_DIRECTION_OVERRIDE|GEMINI_MODEL|enhance-cli`
  - `rg(video-studio/package.json): @google/genai|@google/generative-ai|openai`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **`GEMINI_API_KEY` 完全不要**: 全 3 本の決定論 CLI および `colab/render_video.ipynb` は外部 LLM API・環境変数 `GEMINI_API_KEY` を一切参照しない。
  2. **新旧二重持ちゼロ**: 旧 `gemini-client.ts`, `enhance-cli.ts`, `prompt-builder.ts`, `gemini-client.test.ts` は残さず完全削除し、座標サマリ抽出は `extract-motion.ts` へ一本化する。
  3. **追加 npm 依存ゼロ**: `video-studio/package.json` は `scripts` のみ追加し、`dependencies` / `devDependencies` は一切変更しない。
  4. **2.5D 描画エンジン・Share API 無改変**: `timeline-25d.ts`, `TacticalBoard25DComposition.tsx`, `src/app/api/tactical-export/share/route.ts` は変更しない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ローカル実行ランタイム**: CLI 3 本は Bun で TypeScript 直接実行（`bun run --cwd video-studio <script> -- ...` または `video-studio` 内で `bun run <script> -- ...`）。
  2. **`render:stills` の 1 回バンドル高速化**: `npx remotion bundle src/index.ts --out-dir <tmpBundle>` を起動時 1 回だけ実行し、対象ビート群へ `npx remotion still <tmpBundle> TacticalBoard <outDir>/beat-<beatId>.png --props=<absProps> --frame=<frame>` を連続実行した後に一時バンドルを削除する（`--only` 指定時は該当 `beatId` のみ出力）。
  3. **Colab 細線バンディング対策**: `colab/render_video.ipynb` は `IMAGE_FORMAT = 'png'`（`'png' | 'jpeg'` 切替可）および `CRF = 18` を設定変数として持ち、`remotion render` へ `--image-format={IMAGE_FORMAT}`・`--crf={CRF}` を渡す。
  4. **テスト規約**: 内部 `vi.mock` を禁止し、純粋関数 I/O（引数解析・動き差分計算・マニフェスト生成・ビート選択）でテストする。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/ai-director/extract-motion.ts`
  - `video-studio/src/tactical-25d/ai-director/extract-motion-cli.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-patch-cli.ts`
  - `video-studio/src/tactical-25d/ai-director/render-stills-cli.ts`
  - `video-studio/package.json`
  - `colab/render_video.ipynb`

## 2. Implementation Phases

### Phase 1: `extract-motion` 純粋モジュール・CLI 実装 ＆ 旧 Gemini 経路完全廃止
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/extract-motion.ts` (~170 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/extract-motion-cli.ts` (~75 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts` (~150 lines)
  - `[DELETE]` `video-studio/src/tactical-25d/ai-director/prompt-builder.ts`
  - `[DELETE]` `video-studio/src/tactical-25d/ai-director/gemini-client.ts`
  - `[DELETE]` `video-studio/src/tactical-25d/ai-director/enhance-cli.ts`
  - `[DELETE]` `video-studio/src/tactical-25d/ai-director/__tests__/gemini-client.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/projection.ts`
  - `src/lib/tactical/export/share-payload.ts`
- **Contract**:
  ```ts
  // extract-motion.ts (スライド・選手座標型)
  export interface MotionPlayerPoint {
    readonly id: string;
    readonly team: 'home' | 'away' | 'neutral';
    readonly shirtNo?: string;
    readonly name?: string;
    readonly x: number;
    readonly y: number;
  }
  export interface MotionSlideSummary {
    readonly slideIndex: number;
    readonly label?: string;
    readonly transitionDurationMs: number;
    readonly pauseMs: number;
    readonly durationMs: number;
    readonly ball: { readonly x: number; readonly y: number; readonly visible: boolean };
    readonly players: readonly MotionPlayerPoint[];
  }
  export interface PlayerMovementDelta {
    readonly playerId: string;
    readonly team: 'home' | 'away' | 'neutral';
    readonly shirtNo?: string;
    readonly name?: string;
    readonly from: { readonly x: number; readonly y: number };
    readonly to: { readonly x: number; readonly y: number };
    readonly dx: number;
    readonly dy: number;
    readonly distance: number;
  }
  ```
  ```ts
  // extract-motion.ts (移動差分サマリ型・関数シグネチャ)
  export interface SlideTransitionMotion {
    readonly fromSlideIndex: number;
    readonly toSlideIndex: number;
    readonly movedPlayers: readonly PlayerMovementDelta[];
    readonly ballMotion: {
      readonly from: { readonly x: number; readonly y: number };
      readonly to: { readonly x: number; readonly y: number };
      readonly distance: number;
      readonly moved: boolean;
      readonly fromNearestPlayerId?: string;
      readonly toNearestPlayerId?: string;
    };
  }
  export interface MotionSummary {
    readonly title: string;
    readonly aspectRatio: AspectRatio;
    readonly playerMoveThreshold: number;
    readonly slides: readonly MotionSlideSummary[];
    readonly transitions: readonly SlideTransitionMotion[];
  }
  export function extractMotionSummary(
    payload: TacticalExportSharePayload,
    options?: { readonly playerMoveThreshold?: number; readonly ballOwnerThreshold?: number },
  ): MotionSummary;
  ```
  - 振る舞い仕様・境界条件:
    1. ピッチローカル座標 (`0..100`) は `screenNormToPitchLocal()` で変換し小数点 1 桁丸め（`Math.round(v * 10) / 10`）。ベンチ選手 (`area === 'bench'`) と `photos` base64 は完全に除外する。
    2. 既定閾値: `playerMoveThreshold = 3.0`、`ballOwnerThreshold = 8.0`。
    3. `transitions`: 隣接スライド `(i -> i + 1)` ごとに、両スライドに存在する同 `id` 選手の移動距離 `Math.hypot(to.x - from.x, to.y - from.y)` を計算し、`>= playerMoveThreshold` の選手のみ距離降順で `movedPlayers` へ格納する。
    4. `ballMotion`: `moved = distance >= 1.0`。`fromNearestPlayerId` / `toNearestPlayerId` は当該スライドの選手のうちボールとの距離が最小かつ `<= ballOwnerThreshold` の選手 ID（不在なら `undefined`）。
    5. `extract-motion-cli.ts`: `--input <raw.json> --output <summary.json> [--threshold <num>]` を受け取り、`TacticalExportSharePayloadSchema.parse()` ➔ `extractMotionSummary()` ➔ 整形 JSON 出力。必須引数欠落時は stderr 出力して `process.exit(1)`。`parseExtractMotionArgs` を純粋関数 export し、`if (import.meta.main)` でのみ `main()` を実行する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`（純粋関数 I/O・`vi.mock` 禁止）:
    - `case 1`: 2 スライド間で大きく移動した選手のみが `movedPlayers` に距離降順で抽出され、閾値未満（`< 3.0`）の選手と `bench` 選手・`photos` が除外されること。
    - `case 2`: ボール移動元/先の最近傍選手（距離 `<= 8.0`）が `fromNearestPlayerId` / `toNearestPlayerId` に推定され、付近に選手がいなければ `undefined` になること。
    - `case 3`: 単一スライド入力時に `transitions` が空配列になりエラーにならないこと。
    - `case 4`: `parseExtractMotionArgs` が正常引数と欠落エラーを正しく判定すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/extract-motion.ts video-studio/src/tactical-25d/ai-director/extract-motion-cli.ts video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts && npm --prefix video-studio run typecheck`

### Phase 2: `apply-patch` CLI ＆ `render:stills` CLI 実装
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/apply-patch-cli.ts` (~110 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/render-stills-cli.ts` (~135 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts` (~130 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/ai-director/deterministic-layout.ts`
- **Contract**:
  ```ts
  // apply-patch-cli.ts (純粋 export)
  export interface ApplyPatchCliArgs {
    readonly input: string;
    readonly patch: string;
    readonly output: string;
    readonly previewFramesOut?: string;
  }
  export interface PreviewFramesFileOutput extends BeatPreviewFramesManifest {
    readonly pinWarnings: readonly PinOverlapWarning[];
  }
  export function parseApplyPatchArgs(argv: readonly string[]): ApplyPatchCliArgs;
  export function buildPreviewFramesFileOutput(
    payload: TacticalExportSharePayload,
    beatMeta: readonly ExpandedBeatMeta[],
    pinWarnings: readonly PinOverlapWarning[],
  ): PreviewFramesFileOutput;
  ```
  ```ts
  // render-stills-cli.ts (純粋 export)
  export interface RenderStillsCliArgs {
    readonly props: string;
    readonly frames: string;
    readonly outDir: string;
    readonly only?: readonly string[];
  }
  export function parseRenderStillsArgs(argv: readonly string[]): RenderStillsCliArgs;
  export function selectTargetBeats(
    manifest: Pick<BeatPreviewFramesManifest, 'beats'>,
    only?: readonly string[],
  ): readonly BeatPreviewFrameEntry[];
  export function formatBeatStillFilename(beatId: string): string;
  ```
  - 振る舞い仕様・境界条件:
    1. `apply-patch-cli.ts`: `--input <raw.json> --patch <beats-patch.json> --output <enhanced.json> [--preview-frames-out <frames.json>]`。`applyAndValidateAi25DPatch()` が `ok: false` なら `errors` を stderr 出力して `process.exit(1)`。成功時は `enhanced.json` と（指定時）`frames.json`（`fps`, `durationInFrames`, `beats[]`, `pinWarnings[]`）を書き出し、要約ログを stdout 出力する。
    2. `render-stills-cli.ts`: `--props <enhanced.json> --frames <frames.json> --out-dir <dir> [--only <beatId,...>]`。
       - `--only` はカンマ区切り（空白トリム・空要素除外）。`selectTargetBeats()` は指定 `beatId` が 1 件でも manifest に存在しない場合、未知の `beatId` を明記して Error を throw する。
       - `formatBeatStillFilename(beatId)`: パストラバーサル防止のため `[^a-zA-Z0-9_-]` を `_` へ正規化し `beat-<sanitized>.png` を返す。
       - CLI 実行部（`if (import.meta.main)` 時のみ起動）: `outDir` を `mkdirSync({ recursive: true })`、`mkdtempSync` で一時バンドル dir 作成 ➔ `video-studio/` を `cwd` にして `npx remotion bundle src/index.ts --out-dir <tmpBundle>` を 1 回実行 ➔ 選択ビートごとに `npx remotion still <tmpBundle> TacticalBoard <outPng> --props=<absProps> --frame=<frame>` を連続実行 ➔ `finally` で一時バンドルを必ず削除する。
    3. CLI エントリガード: 両ファイルとも `if (import.meta.main)` でのみ `main()` を実行し、ユニットテストからの import 時に副作用を起こさないこと。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts`（純粋関数 I/O・`vi.mock` 禁止）:
    - `case 1`: `parseApplyPatchArgs` が必須引数および `--preview-frames-out` を解析し、`--patch` 欠落時に throw すること。
    - `case 2`: `buildPreviewFramesFileOutput` が `beats[]` と `pinWarnings[]` を含む完全な manifest オブジェクトを返すこと。
    - `case 3`: `parseRenderStillsArgs` が `--only 0a,2b` を `['0a', '2b']` に分解すること。
    - `case 4`: `selectTargetBeats` が `--only` 省略時に全ビート、`--only ['1a']` 時に該当ビートのみ返し、存在しない `beatId` 指定時に throw すること。
    - `case 5`: `formatBeatStillFilename('0a') === 'beat-0a.png'` および不正文字が安全にサニタイズされること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-patch-cli.ts video-studio/src/tactical-25d/ai-director/render-stills-cli.ts video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts && npm --prefix video-studio run typecheck`

### Phase 3: `video-studio/package.json` スクリプト登録 ＆ `colab/render_video.ipynb` 純粋工場化（Planner 直接実行）
- **Target Files**:
  - `[MODIFY]` `video-studio/package.json` (`scripts`, L8-L12)
  - `[MODIFY]` `colab/render_video.ipynb` (Cells 1-4)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/extract-motion-cli.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-patch-cli.ts`
  - `video-studio/src/tactical-25d/ai-director/render-stills-cli.ts`
- **Contract**:
  - `video-studio/package.json`: `scripts` に以下 3 本を追加（`dependencies` / `devDependencies` は無変更）:
    - `"extract-motion": "bun run src/tactical-25d/ai-director/extract-motion-cli.ts"`
    - `"apply-patch": "bun run src/tactical-25d/ai-director/apply-patch-cli.ts"`
    - `"render:stills": "bun run src/tactical-25d/ai-director/render-stills-cli.ts"`
  - `colab/render_video.ipynb`（Markdown + Code 4 セルの純粋工場構成）:
    1. **Markdown Cell**: 確定済み `enhanced.json` を Share API または Google Drive から取得し、60fps H.264 MP4 を書き出す純粋レンダリング工場である旨を明記（Gemini 言及削除）。
    2. **Cell 1（入力ソース取得）**: `INPUT_SOURCE = 'share'`（`'share' | 'drive'`）, `DRIVE_BASE_DIR`, `FOOTICS_BASE_URL`, `SHARE_ID`, `GITHUB_REPO`, `GITHUB_BRANCH`, `IMAGE_FORMAT = 'png'`（`'png' | 'jpeg'`）, `CRF = 18` を設定。`AI_DIRECTION_OVERRIDE`・`GEMINI_MODEL`・`has_ai_direction` を削除。
    3. **Cell 2（環境構築）**: 既存維持（`GITHUB_PAT`, `git clone/pull`, Node 22, `npm ci`, `npx remotion browser ensure`）。
    4. **Cell 3（60fps H.264 MP4 本レンダリング）**: 旧 Gemini 生成セル・旧 AI プレビューセルを削除し、`props_path` を直接 `npx remotion render src/index.ts TacticalBoard <output_mp4> --props=<props_path> --codec=h264 --pixel-format=yuv420p --image-format=<IMAGE_FORMAT> --crf=<CRF>` で書き出す（`GEMINI_API_KEY` 参照ゼロ）。
    5. **Cell 4（簡易チェック）**: 既存 `ffprobe` & 3 フレーム抽出表示を維持。
- **Concrete Test Cases**:
  - `colab/render_video.ipynb` が有効な JSON かつ全コードセルが Python `ast.parse` を通過すること。
  - `video-studio/package.json` が有効な JSON で、`extract-motion` / `apply-patch` / `render:stills` が登録済みであること。
- **Verification**:
  - `python3 -c "import ast, json; nb=json.load(open('colab/render_video.ipynb')); [ast.parse(''.join(c['source'])) for c in nb['cells'] if c['cell_type']=='code']; pkg=json.load(open('video-studio/package.json')); assert all(k in pkg['scripts'] for k in ('extract-motion','apply-patch','render:stills')); print('OK:', len(nb['cells']), 'cells')"`
