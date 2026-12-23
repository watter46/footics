# TASK-227b: 2.5D AI 演出エンジン・Gemini Helium クライアント・検証 CLI ＆ Colab プレビュー統合

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add Gemini Helium 2.5D AI director engine, validation CLI, and Colab preview pipeline`
- **Execution Waves**:
  - Wave 1: Phase 1 (reverse projection & AI 2.5D patch schema / merge / validator)
  - Wave 2: Phase 2 (prompt builder, Gemini Helium REST client with retry, Node CLI, sequential after Wave 1)
  - Wave 3: Phase 3 (`colab/render_video.ipynb` update; `agent-access-guard` の制約により Planner 直接実行, sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src): konva|react-konva|next/|dexie|@/lib/db`
  - `rg(video-studio/package.json): @google/genai|@google/generative-ai|openai`
  - `rg(video-studio/src/tactical-25d/ai-director): gemini-2\.5-flash`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **元データ 100% 非破壊**: AI 演出パッチ適用後でも、元 payload の各スライドにおける選手マーカーの `id` / `team` / `x` / `y` / `name` / `shirtNo` / `area`、ボールの `x` / `y` / `visible`、`photos`、`transitionDurationMs`、`pauseMs`、`aspectRatio` は一切改変・欠損させないこと。
  2. **追加 npm 依存ゼロ**: `video-studio/package.json` へ一切の新規依存を追加しない。Gemini API 呼び出しは Node.js 22 標準 `fetch`、バンドル実行は既存 `video-studio/node_modules/.bin/esbuild` を使用する。
  3. **座標系単一契約（Pitch Local `0..100` ➔ `screenNorm` 逆変換）**: AI にはピッチ白線内 `0..100` 座標のみを出力させ、`applyAndValidateAi25DPatch()` が `pitchLocalToScreenNorm()` / `scaleZoneDimsFromPitchLocal()` で厳密に `screenNorm` へ変換する（AI へ `screenNorm` を直接書かせない）。
  4. **無料枠最強モデル既定**: Google AI 公式一次ソース（`models` / `pricing` / `choosing-a-model`）に基づき、既定モデルは **`gemini-helium`**（無料枠 Free of charge 対応・Gemini 4 世代最新・Structured Outputs 対応）とする。
  5. **従来 2D 互換 100% 維持**: `aiDirection` が空（かつ Colab 側上書きも空）の場合、Colab ノートブックは AI 処理を完全スキップし、受け取った payload を無改変のままレンダリングする。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **境界線クロップ自動解除**: `applyAndValidateAi25DPatch()` は 2.5D ネイティブ解像度（`4:5 -> 1080x1350` 等）を優先するため、既定（`clearBoundaryBox: true`）で出力 payload の `boundaryBox` を `null` に設定する。
  2. **マンマーク矢印の表現**: `timeline-25d.ts` の `isManMarkArrow()` に合わせ、AI パッチの `kind: 'man_mark'` は `arrowType: 'defend'`, `startMarker: 'dot'`, `endMarker: 'dot'` へ変換する。`kind: 'pass' | 'move' | 'dribble'` はそれぞれ同名 `arrowType`＋`endMarker: 'arrow'` へ変換する。
  3. **ゾーン変換**:
     - `kind: 'block'` ➔ `RectZone`（`shapeType: 'rect'`, `zoneType: 'pressing'`, `color: '#94A3B8'`, `opacity: 0.14`, `strokeColor: '#CBD5E1'`）
     - `kind: 'danger'` ➔ `EllipseZone`（`shapeType: 'ellipse'`, `zoneType: 'danger'`, `color: '#EF4444'`, `opacity: 0.35`）
     - `kind: 'space'` ➔ `EllipseZone`（`shapeType: 'ellipse'`, `zoneType: 'space'`, `color: '#4ADE80'`, `opacity: 0.32`）
  4. **決定論的検証と自動リトライ**:
     - 検証項目: ① `TacticalExportSharePayloadSchema.safeParse()`、② 全 `targetPlayerId` / `sourcePlayerId` / `focusPlayerIds` / `connectLines` / `overlayOverrides.lineGroups` の選手 ID が対象スライド（またはフェーズ内）に実在すること、③ 全追加矢印・ゾーン中心・コールアウト `targetPitch` がピッチ白線内 `[2, 98]` に収まること、④ `validatePhasePinDistances()` によるピン重なり警告収集（警告のみ・失敗にはしない）。
     - ①〜③ の検証失敗時または JSON パース失敗時は、エラーメッセージ配列を会話履歴へ返して Gemini API へ最大 **2 回**（計 3 試行）自動リトライする。
  5. **Gemini REST エンドポイント**:
     - `POST https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
     - ヘッダー: `'Content-Type': 'application/json'`, `'x-goog-api-key': apiKey`
     - `generationConfig`: `{ responseMimeType: 'application/json', temperature: 0.25 }`
     - テストでは `fetchImpl` を DI で差し替えて検証し、`vi.mock` は一切使用しない。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/ai-director/prompt-builder.ts`
  - `video-studio/src/tactical-25d/ai-director/gemini-client.ts`
  - `video-studio/src/tactical-25d/ai-director/enhance-cli.ts`
  - `colab/render_video.ipynb`

## 2. Implementation Phases

### Phase 1: ピッチ逆座標変換 ＆ AI 2.5D パッチスキーマ・合成・決定論的検証
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/projection.ts` (pitchLocalToScreenNorm, scaleZoneDimsFromPitchLocal, L75-L102)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (~145 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (~250 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts` (~180 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/export/share-payload.ts`
  - `video-studio/src/tactical-25d/pin-validator.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  ```ts
  // video-studio/src/tactical-25d/projection.ts (追加)
  export function pitchLocalToScreenNorm(
    point: PitchLocalPoint,
    aspectRatio: AspectRatio,
  ): { readonly x: number; readonly y: number };
  // x = bounds.xMin + (point.x / 100) * bounds.xSpan
  // y = bounds.yMin + (point.y / 100) * bounds.ySpan

  export function scaleZoneDimsFromPitchLocal(
    dims: { readonly width: number; readonly height: number },
    aspectRatio: AspectRatio,
  ): { readonly width: number; readonly height: number };
  // width = (dims.width / 100) * bounds.xSpan
  // height = (dims.height / 100) * bounds.ySpan
  ```
  ```ts
  // video-studio/src/tactical-25d/ai-director/patch-schema.ts (抜粋・全 Zod .strict())
  export type Ai25DArrowKind = 'pass' | 'move' | 'dribble' | 'man_mark';
  export type Ai25DZoneKind = 'block' | 'danger' | 'space';
  export interface Ai25DCalloutPatch {
    readonly id: string;
    readonly lines: readonly string[]; // 1..3 行
    readonly phase: 'structure' | 'trigger';
    readonly screenX: number; // 0.05..0.95
    readonly screenY: number; // 0.08..0.85
    readonly targetPlayerId?: string;
    readonly targetPitch?: PitchLocalPoint; // 2..98
    readonly targetRing?: boolean;
  }
  export interface Ai25DArrowPatch {
    readonly id: string;
    readonly kind: Ai25DArrowKind;
    readonly curveType?: 'straight' | 'curved' | 'arc';
    readonly sourcePlayerId?: string;
    readonly targetPlayerId?: string;
    readonly points: readonly PitchLocalPoint[]; // min 2
  }
  export interface Ai25DZonePatch {
    readonly id: string;
    readonly kind: Ai25DZoneKind;
    readonly x: number; readonly y: number;
    readonly width: number; readonly height: number;
    readonly rotation?: number; readonly label?: string;
    readonly targetPlayerId?: string;
  }
  export interface Ai25DSlidePatch {
    readonly slideIndex: number;
    readonly callouts?: readonly Ai25DCalloutPatch[];
    readonly arrows?: readonly Ai25DArrowPatch[];
    readonly zones?: readonly Ai25DZonePatch[];
    readonly focusPlayerIds?: readonly string[];
    readonly connectLines?: ReadonlyArray<{ readonly fromPlayerId: string; readonly toPlayerId: string }>;
  }
  ```
  ```ts
  // video-studio/src/tactical-25d/ai-director/apply-and-validate.ts
  export interface Ai25DPatch {
    readonly cameraPreset?: 'auto_cinematic' | 'static_tilt' | 'director_track';
    readonly autoSlideLabelCard?: boolean;
    readonly brand?: { readonly prefix: string; readonly rest: string; readonly visible: boolean };
    readonly slides: readonly Ai25DSlidePatch[];
    readonly overlayOverrides?: Tactical25DOverlayOverrides;
  }
  export interface Apply25DPatchResult {
    readonly ok: boolean;
    readonly payload?: TacticalExportSharePayload;
    readonly errors: readonly string[];
    readonly pinWarnings: readonly PinOverlapWarning[];
  }
  export function applyAndValidateAi25DPatch(
    basePayload: TacticalExportSharePayload,
    rawPatch: unknown,
    options?: { readonly clearBoundaryBox?: boolean },
  ): Apply25DPatchResult;
  ```
  - 振る舞い仕様・境界条件:
    1. `Ai25DPatchSchema`（`.strict()`）は `patch-schema.ts` で export し、`applyAndValidateAi25DPatch()` は失敗時に具体エラー一覧を返す。
    2. 範囲外 `slideIndex`・実在しない選手 ID・ピッチ白線 `[2, 98]` 外の矢印点/ゾーン中心/ターゲット点をすべて `errors` へ収集する。
    3. 合成時は元 `scenes[i].players` / `ball` / `transitionDurationMs` / `pauseMs` / `photos` を完全保持したまま、対象選手へ `focus: { enabled: true }` と `connectLines`（重複除外）を追加し、変換済み `callouts` / `arrows` / `zones` と `videoPreset: { renderMode: 'tactical_25d', theme: 'blue_charcoal_v2', cameraPreset, brand, autoSlideLabelCard }`・`overlayOverrides` を付与する。
    4. 既定（`clearBoundaryBox !== false`）で `boundaryBox: null` とし、最終 `TacticalExportSharePayloadSchema.safeParse()` と `validatePhasePinDistances()` を実行して結果を返す。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O）:
    - `case 1`: `pitchLocalToScreenNorm` ➔ `screenNormToPitchLocal` が `4:5` / `9:16` / `16:9` / `1:1` すべてで誤差 `1e-6` 以内に往復一致する。
    - `case 2`: 正常パッチ適用後、`ok === true`・`renderMode === 'tactical_25d'`・`boundaryBox === null`・元選手座標/ボール座標完全不変・`man_mark` が `arrowType: 'defend'`＋`dot/dot` へ変換される。
    - `case 3`: 存在しない `targetPlayerId` または白線外座標（`x: 105`）を含むパッチは `ok === false` かつ具体的な `errors` を返す。
    - `case 4`: 選手距離が近い入力でも `ok === true` かつ `pinWarnings` が配列で返る。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/projection.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts && npm --prefix video-studio run typecheck`

### Phase 2: プロンプト生成・Gemini Helium REST クライアント・自動リトライ CLI
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/prompt-builder.ts` (~160 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/gemini-client.ts` (~165 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/enhance-cli.ts` (~145 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/gemini-client.test.ts` (~150 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-video-adapter.ts`
- **Contract**:
  ```ts
  // prompt-builder.ts
  export interface PromptContextSummary {
    readonly title: string;
    readonly aspectRatio: AspectRatio;
    readonly slides: ReadonlyArray<{
      readonly slideIndex: number;
      readonly label?: string;
      readonly durationMs: number;
      readonly ball: { readonly x: number; readonly y: number; readonly visible: boolean };
      readonly players: ReadonlyArray<{
        readonly id: string;
        readonly team: 'home' | 'away' | 'neutral';
        readonly shirtNo?: string;
        readonly name?: string;
        readonly x: number;
        readonly y: number;
      }>;
    }>;
  }
  export function buildPitchLocalSummary(payload: TacticalExportSharePayload): PromptContextSummary;
  export function buildAi25DSystemPrompt(): string;
  export function buildAi25DUserPrompt(summary: PromptContextSummary, direction: string): string;
  export function buildAi25DRetryPrompt(errors: readonly string[]): string;
  ```
  ```ts
  // gemini-client.ts
  export const DEFAULT_GEMINI_MODEL = 'gemini-helium' as const;
  export interface EnhanceWithGeminiOptions {
    readonly apiKey: string;
    readonly direction: string;
    readonly model?: string;
    readonly maxRetries?: number;
    readonly fetchImpl?: typeof fetch;
  }
  export interface EnhanceWithGeminiResult {
    readonly payload: TacticalExportSharePayload;
    readonly attempts: number;
    readonly model: string;
    readonly pinWarnings: readonly PinOverlapWarning[];
  }
  export function enhancePayloadWithGemini(
    basePayload: TacticalExportSharePayload,
    options: EnhanceWithGeminiOptions,
  ): Promise<EnhanceWithGeminiResult>;
  ```
  - 振る舞い仕様・境界条件:
    1. `buildPitchLocalSummary()`: `screenNormToPitchLocal()` で各スライドの選手・ボール座標をピッチ白線内 `0..100`（小数点 1 桁丸め）へ要約し、`photos` 等の巨大 base64 は完全に除外してトークン消費を最小化する。
    2. `enhancePayloadWithGemini()`:
       - `model` 既定値は `'gemini-helium'`、`maxRetries` 既定値は `2`（最大 3 試行）。
       - Gemini REST API (`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`) へ `systemInstruction`＋`contents`＋`generationConfig: { responseMimeType: 'application/json', temperature: 0.25 }` を送信する。
       - レスポンステキストから JSON（コードフェンス混入時は安全に抽出）を `JSON.parse` し、`applyAndValidateAi25DPatch()` を実行。NG なら `buildAi25DRetryPrompt(errors)` をマルチターン履歴へ積んで自動再試行する。全試行失敗時は最終エラー一覧付きで throw する。
    3. `enhance-cli.ts`:
       - 引数: `--input <path> --output <path> [--direction <text>] [--model <id>] [--preview-frames-out <path>]`。
       - `direction` は `--direction` ＞ 入力 JSON の `aiDirection` の優先順で解決。空なら入力をそのまま `--output` へコピーして終了コード `0` で終了（AI 未実行）。
       - 環境変数 `GEMINI_API_KEY` を読み、`enhancePayloadWithGemini()` を実行して検証済み JSON を `--output` へ書き出す。
       - `--preview-frames-out` 指定時は `resolveVideoMetadata()`＋`resolveEffectiveSlideSegments()` を使って各スライドの代表フレーム番号（各スライド停止区間の直前/中央フレーム）配列 JSON を書き出す（Colab 静止画プレビューセル用）。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/gemini-client.test.ts`（純粋関数 I/O ＋ `fetchImpl` DI、内部 `vi.mock` 禁止）:
    - `case 1`: 1 回目で正常パッチ JSON を返すフェイク `fetchImpl` ➔ `attempts === 1`, `model === 'gemini-helium'`, `payload.videoPreset?.renderMode === 'tactical_25d'`, リクエスト先 URL が `models/gemini-helium:generateContent` かつ `x-goog-api-key` ヘッダ付き。
    - `case 2`: 1 回目で不正な選手 ID を返し、2 回目で修正済み JSON を返すフェイク `fetchImpl` ➔ `attempts === 2` で成功し、2 回目のリクエスト body に 1 回目の検証エラー内容が含まれる。
    - `case 3`: 3 回連続でバリデーション失敗すると明確なエラーメッセージで reject される。
    - `case 4`: `buildPitchLocalSummary()` が巨大な `photos` base64 を含めず、ピッチ内 `0..100` 座標のみを出力する。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/prompt-builder.ts video-studio/src/tactical-25d/ai-director/gemini-client.ts video-studio/src/tactical-25d/ai-director/enhance-cli.ts video-studio/src/tactical-25d/ai-director/__tests__/gemini-client.test.ts && npm --prefix video-studio run typecheck`

### Phase 3: Colab ノートブック全自動 AI 演出 ＆ 静止画プレビュー統合（Planner 直接実行）
- **Target Files**:
  - `[MODIFY]` `colab/render_video.ipynb` (Cells 1-6)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/enhance-cli.ts`
  - `colab/render_video.ipynb`
- **Contract**:
  - セル構成と振る舞い仕様:
    1. **Cell 1（入力ソース取得）**: 既存 `INPUT_SOURCE = 'share'`・`FOOTICS_BASE_URL`・`SHARE_ID`・`GITHUB_REPO`・`GITHUB_BRANCH` を維持し、任意上書き定数 `AI_DIRECTION_OVERRIDE = ''` と `GEMINI_MODEL = 'gemini-helium'` を追加。`payload.get('aiDirection')` の有無をログ出力する。
    2. **Cell 2（環境構築）**: 既存のまま維持（`git clone/pull`, Node 22, `npm ci`, `remotion browser ensure`）。
    3. **Cell 3（AI 2.5D 演出生成・自動スキップ対応）**:
       - `effective_direction = AI_DIRECTION_OVERRIDE.strip() or str(payload.get('aiDirection') or '').strip()`。
       - 空ならスキップし、`render_props_path = props_path` のまま従来通り進む。
       - 非空なら Colab シークレット `GEMINI_API_KEY` を取得し、`video-studio` 内で `npx esbuild src/tactical-25d/ai-director/enhance-cli.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=/tmp/ai-enhance.mjs` ➔ `node /tmp/ai-enhance.mjs --input ... --output /tmp/footics-enhanced-input.json --model ... --preview-frames-out /tmp/preview-frames.json`（環境変数 `GEMINI_API_KEY` 渡し、`AI_DIRECTION_OVERRIDE` があるときのみ `--direction` 渡し）を実行し、`render_props_path = Path('/tmp/footics-enhanced-input.json')` へ切り替える。
    4. **Cell 4（静止画プレビュー確認）**:
       - `/tmp/preview-frames.json` が存在する場合（または先頭・中央・末尾の最大 5 フレーム）、各フレームを `npx remotion still src/index.ts TacticalBoard /tmp/preview-slide-{i}.png --props={render_props_path} --frame={frame}` で書き出し、`IPython.display.display(Image(...))` で Colab 上に一覧表示する。
    5. **Cell 5（MP4 本レンダリング）**: 既存 Cell 3 と同一コマンドだが `--props={render_props_path}` を渡す。
    6. **Cell 6（ffprobe & 3 フレームチェック）**: 既存 Cell 4 をそのまま維持。
- **Concrete Test Cases**:
  - `python3 -m json.tool colab/render_video.ipynb > /dev/null` が exit code 0 で通ること。
  - ノートブック内の Python セルすべてが構文エラーなし（`ast.parse` 通過）であること。
- **Verification**:
  - `python3 -c "import ast, json; nb=json.load(open('colab/render_video.ipynb')); [ast.parse(''.join(c['source'])) for c in nb['cells'] if c['cell_type']=='code']; print('Notebook OK:', len(nb['cells']), 'cells')"`
