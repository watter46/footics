# TASK-229: Share API 1 本化連携（CLI 直接取得・再アップロード ＆ Video タブ AI 指示コピー導線）

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add Share API pull/push CLIs and Video tab AI prompt copy`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 4 (parallel)
  - Wave 2: Phase 2, Phase 3 (parallel; sequential after Wave 1 / Phase 1)
  - Wave 3: Phase 5 (`video-studio/package.json`; `agent-access-guard` 制約により Planner 直接実行, sequential after Wave 2)
- **Negative Contracts**:
  - `rg(colab/render_video.ipynb): GEMINI_API_KEY|AI_DIRECTION_OVERRIDE|GEMINI_MODEL`
  - `rg(video-studio/package.json): @google/genai|@google/generative-ai|openai`
  - `rg(video-studio/src/tactical-25d/ai-director/__tests__): vi\.mock`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **Share API サーバー ＆ Colab 無改変**: `src/app/api/tactical-export/share/route.ts`、`src/lib/tactical/export/share-store.ts`、`colab/render_video.ipynb` は一切変更しない。
  2. **最新 1 件自動取得の決定論保証**: Share API 一覧（`GET /api/tactical-export/share`）は `createdAt` 降順ソートで `items[0]` を返す。`apply-and-validate.ts` は元データの `createdAt` を維持するため、Share API へ再アップロードする際は必ず `createdAt = Math.max(nowMs, payload.createdAt + 1)` へ更新して送信し、演出済みデータが確実に先頭 1 件となることを保証する。
  3. **共有通信ロジックの一元化（二重管理禁止）**: URL 正規化・ヘッダ付与・取得・再アップロード・`createdAt` 更新はすべて `video-studio/src/tactical-25d/ai-director/share-client.ts` に集約し、各 CLI は同モジュールのみを利用する。
  4. **追加 npm 依存ゼロ**: `video-studio/package.json` は `scripts` のみ追加し、`dependencies` / `devDependencies` は変更しない。
  5. **既存導線の維持**: `extract-motion` のローカル `--input` モード、`apply-patch` のローカル書き出し専用モード、および Video タブの「Studio JSON保存」「共有IDをコピー」「クラウドに送信」と 1 行バーのレイアウトを維持する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **既定エンドポイント ＆ 上書き優先順**: `--base-url` > 環境変数 `FOOTICS_BASE_URL` > 既定値 `'https://footics.watool.workers.dev'`。入力値が末尾スラッシュ付きでも `/api/tactical-export/share` 付きでも単一エンドポイント URL へ正規化する。
  2. **Cloudflare 互換リクエストヘッダ**: Colab と同様に `User-Agent: 'Mozilla/5.0 (compatible; FooticsStudioCli/1.0)'` および `Accept: 'application/json'` を付与する（POST 時は `Content-Type: 'application/json'` を追加）。
  3. **取得とアップロードの 2 経路両立**: 1 発確定用の `apply-patch --upload-share` に加え、静止画プレビュー確認・反復修正後に確認済み JSON のみを上げる単体 CLI `push-share` を提供する。
  4. **テスト規約**: 内部モジュールの `vi.mock` を禁止する。`share-client.ts` は `fetchImpl` 引数 DI で純粋 I/O テストし、`export-modal.test.tsx` は実 `TacticalStoreProvider` 接続で検証する。
- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-25d/ai-director/share-client.ts`
  - `video-studio/src/tactical-25d/ai-director/push-share-cli.ts`
  - `video-studio/src/tactical-25d/ai-director/extract-motion-cli.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-patch-cli.ts`
  - `video-studio/package.json`
  - `src/features/tactical-unified/panels/export/export-video-controls.tsx`
  - `src/features/tactical-unified/panels/export/export-modal-body.tsx`

## 2. Implementation Phases

### Phase 1: Share API 共通クライアント ＆ 単体アップロード CLI（`push-share`）実装
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/share-client.ts` (~160 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/push-share-cli.ts` (~85 lines)
  - `[ADD]` `video-studio/src/tactical-25d/ai-director/__tests__/share-client.test.ts` (~160 lines)
- **Reference Files (Read-Only)**:
  - `src/app/api/tactical-export/share/route.ts`
  - `src/lib/tactical/export/share-payload.ts`
  - `src/lib/tactical/export/share-store.ts`
- **Contract**:
  ```ts
  // share-client.ts (定数・公開型)
  export const DEFAULT_FOOTICS_BASE_URL = 'https://footics.watool.workers.dev';
  export const SHARE_API_PATH = '/api/tactical-export/share';
  export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

  export interface FetchSharePayloadOptions {
    readonly shareId?: string; // undefined / '' / 'latest' => 最新 1 件取得
    readonly baseUrl?: string;
    readonly fetchImpl?: FetchLike;
  }
  export interface FetchSharePayloadResult {
    readonly shareId: string;
    readonly payload: TacticalExportSharePayload;
  }
  export interface UploadSharePayloadOptions {
    readonly baseUrl?: string;
    readonly nowMs?: number;
    readonly fetchImpl?: FetchLike;
  }
  export interface UploadSharePayloadResult {
    readonly shareId: string;
    readonly expiresInSeconds: number;
    readonly createdAt: number;
  }
  ```
  ```ts
  // share-client.ts ＆ push-share-cli.ts (公開関数シグネチャ)
  export function resolveShareEndpointUrl(baseUrl?: string, envBaseUrl?: string): string;
  export function preparePayloadForShareUpload(
    payload: TacticalExportSharePayload,
    nowMs?: number,
  ): TacticalExportSharePayload;
  export function fetchSharePayload(
    options?: FetchSharePayloadOptions,
  ): Promise<FetchSharePayloadResult>;
  export function uploadSharePayload(
    payload: TacticalExportSharePayload,
    options?: UploadSharePayloadOptions,
  ): Promise<UploadSharePayloadResult>;

  // push-share-cli.ts
  export interface PushShareCliArgs {
    readonly input: string;
    readonly baseUrl?: string;
  }
  export function parsePushShareArgs(argv: readonly string[]): PushShareCliArgs;
  ```
  - 振る舞い仕様・境界条件:
    1. `resolveShareEndpointUrl(baseUrl, envBaseUrl)`: 空白トリム後の優先順は `baseUrl` > `envBaseUrl` > `DEFAULT_FOOTICS_BASE_URL`。末尾スラッシュを除去し、既に `/api/tactical-export/share` で終わっていれば二重付与せずそのまま返し、そうでなければ `SHARE_API_PATH` を連結する。
    2. `preparePayloadForShareUpload(payload, nowMs = Date.now())`: 元オブジェクトを変更せず浅いコピーで `createdAt: Math.max(nowMs, payload.createdAt + 1)` を設定して返す。
    3. `fetchSharePayload`:
       - `shareId` が未指定・空文字・`'latest'`（大文字小文字無視）のとき、まず `GET <endpoint>` を呼び出し、`items[0].shareId` を取得する（`items` が空または非配列なら明確な Error を throw）。
       - 確定した `resolvedShareId` で `GET <endpoint>?id=${encodeURIComponent(resolvedShareId)}` を呼び出し、`body.data` を `TacticalExportSharePayloadSchema.parse()` で検証して `{ shareId: resolvedShareId, payload }` を返す。
       - 非 2xx レスポンス時は JSON の `error` 文字列（取得不能時は status テキスト）を含めて Error を throw。
    4. `uploadSharePayload`:
       - `preparePayloadForShareUpload(payload, options?.nowMs)` で `createdAt` を進めた payload を `POST <endpoint>` へ送信する。
       - レスポンスの `shareId` が非空文字列であることを確認し、`{ shareId, expiresInSeconds, createdAt }` を返す（`expiresInSeconds` 欠落時は `86400` 既定）。
    5. `push-share-cli.ts`: `--input <enhanced.json> [--base-url <url>]` を解析し、ファイルを読み込んで `TacticalExportSharePayloadSchema.parse()` ➔ `uploadSharePayload()` ➔ stdout に `[push-share] Uploaded: shareId=<id> (createdAt=<ts>, expiresIn=<sec>s)` を出力する。`if (import.meta.main)` でのみ `main()` を実行する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/share-client.test.ts`（純粋関数 + `fetchImpl` DI・`vi.mock` 禁止）:
    - `case 1`: `resolveShareEndpointUrl` が既定 URL・末尾スラッシュ付き URL・既に `/api/tactical-export/share` を含む URL・環境変数フォールバックを正しく正規化すること。
    - `case 2`: `preparePayloadForShareUpload` が `nowMs <= payload.createdAt` の場合でも `payload.createdAt + 1` に進め、元オブジェクトを変更しないこと。
    - `case 3`: `fetchSharePayload({ shareId: 'latest', fetchImpl })` が一覧 API ➔ 詳細 API の順で 2 回リクエストし、`items[0].shareId` の payload を返すこと。`items: []` 時は Error を throw すること。
    - `case 4`: `fetchSharePayload({ shareId: 'abc1234567', fetchImpl })` が一覧 API を呼ばず直接 `?id=abc1234567` を取得し、404 応答時に `error` メッセージ付きで throw すること。
    - `case 5`: `uploadSharePayload` が更新済み `createdAt` と `User-Agent` ヘッダ付きで POST し、`{ shareId, expiresInSeconds, createdAt }` を返すこと。
    - `case 6`: `parsePushShareArgs` が `--input` と任意 `--base-url` を解析し、`--input` 欠落時に throw すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/share-client.ts video-studio/src/tactical-25d/ai-director/push-share-cli.ts video-studio/src/tactical-25d/ai-director/__tests__/share-client.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/share-client.test.ts && npm --prefix video-studio run typecheck`

### Phase 2: `extract-motion` CLI へ Share API 直接取得オプション追加
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/extract-motion-cli.ts` (ExtractMotionCliArgs, parseExtractMotionArgs, main, L15-L89)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/share-client.ts`
- **Contract**:
  ```ts
  // extract-motion-cli.ts
  export interface ExtractMotionCliArgs {
    readonly input?: string;
    readonly shareId?: string; // '<id>' | 'latest'
    readonly saveRaw?: string;
    readonly baseUrl?: string;
    readonly output: string;
    readonly threshold?: number;
  }
  export function parseExtractMotionArgs(
    argv: readonly string[],
  ): ExtractMotionCliArgs;
  ```
  - 振る舞い仕様・境界条件:
    1. `--input <raw.json>` と `--share-id <id|latest>` は排他必須（両方欠落または両方同時指定は Error throw）。`--output <summary.json>` は引き続き必須。
    2. `--save-raw <raw.json>` は `--share-id` 指定時のみ許可（`--input` と同時指定された場合は Error throw）。
    3. `async function main()` 内で、`args.shareId` 指定時は `fetchSharePayload({ shareId: args.shareId, baseUrl: args.baseUrl })` を呼び出す。`args.saveRaw` 指定時は取得した `payload` を整形 JSON で書き出す（親ディレクトリ自動作成）。その後 `extractMotionSummary()` ➔ `--output` 書き出し ➔ resolved `shareId` を含む要約ログを stdout 出力する。
    4. top-level `if (import.meta.main)` は `main().catch(...)` で stderr 出力＋`process.exit(1)` とする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`:
    - `case 1`: `parseExtractMotionArgs` が `--share-id latest --save-raw /tmp/raw.json --output /tmp/sum.json --base-url https://example.com` を正常解析すること。
    - `case 2`: `parseExtractMotionArgs` が `--input` と `--share-id` の両方指定時、両方欠落時、および `--input` + `--save-raw` 併用時に Error を throw すること。
    - `case 3`: 既存ローカル `--input` 解析・モーション抽出ケースがすべて継続 PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/extract-motion-cli.ts video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts && npm --prefix video-studio run typecheck`

### Phase 3: `apply-patch` CLI へ Share API 再アップロードオプション追加
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-patch-cli.ts` (ApplyPatchCliArgs, parseApplyPatchArgs, main, L22-L135)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/share-client.ts`
- **Contract**:
  ```ts
  // apply-patch-cli.ts
  export interface ApplyPatchCliArgs {
    readonly input: string;
    readonly patch: string;
    readonly output: string;
    readonly previewFramesOut?: string;
    readonly uploadShare?: boolean;
    readonly baseUrl?: string;
  }
  export function parseApplyPatchArgs(
    argv: readonly string[],
  ): ApplyPatchCliArgs;
  ```
  - 振る舞い仕様・境界条件:
    1. 新規任意オプション: `--upload-share`（値なし boolean フラグ）、`--base-url <url>`（`--upload-share` 時の送信先上書き）。
    2. `async function main()` 内で、パッチ適用成功 ＆ `--output`（および任意 `--preview-frames-out`）書き出し完了後に `args.uploadShare === true` なら `uploadSharePayload(result.payload, { baseUrl: args.baseUrl })` を実行し、新 `shareId` を stdout へ出力する（例: `[apply-patch] Uploaded to Share API: shareId=<id> (createdAt=<ts>)`）。
    3. パッチ検証失敗（`result.ok === false`）時はアップロードを実行せず `process.exit(1)`。
    4. top-level `if (import.meta.main)` は `main().catch(...)` で stderr 出力＋`process.exit(1)` とする。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts`:
    - `case 1`: `parseApplyPatchArgs` が `--upload-share` と `--base-url` を解析し、未指定時は `uploadShare` が `undefined` であること。
    - `case 2`: 既存 `parseApplyPatchArgs` / `buildPreviewFramesFileOutput` / `render-stills-cli` テストがすべて継続 PASS すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-patch-cli.ts video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts && bun test video-studio/src/tactical-25d/ai-director/__tests__/cli-helpers.test.ts && npm --prefix video-studio run typecheck`

### Phase 4: Web エクスポート画面（Video タブ）へ「AI 指示コピー」最小導線追加
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/export-video-controls.tsx` (ExportVideoControlsProps, ExportVideoControls, L1-L113)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/export-modal-body.tsx` (handleCopyShareId, renderBottomControls, L90-L105, L175-L195)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx` (L218-L260)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/export/use-export-share.ts`
- **Contract**:
  ```ts
  // export-video-controls.tsx (追加 export & Props 拡張)
  export function buildAntigravitySharePrompt(shareId: string): string;

  interface ExportVideoControlsProps {
    // 既存 props はすべて維持し、以下 1 件を追加:
    onCopyAiPrompt: () => void;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `buildAntigravitySharePrompt(shareId)`:
       - 戻り値: `` `共有ID ${shareId} の戦術ボードを Share API から取得して 2.5D 動画演出を作成し、静止画確認後に Share API へ再アップロードしてください` ``
    2. `ExportVideoControls`:
       - `shareId` が存在するときのみ表示される既存バッジ内に、既存の「共有IDをコピー」ボタン（`aria-label="共有IDをコピー"`）を残したまま、区切り線と「AI指示をコピー」ボタン（`aria-label="AI指示をコピー"`、`Sparkles` アイコン（12px）＋テキスト `AI指示`、`onClick={onCopyAiPrompt}`）を追加する。
       - 既存の下部 1 行バーのレイアウト・解像度選択（1080p / 2K）・`Cancel`・`Studio JSON保存`・`クラウドに送信` は変更しない。
    3. `ExportModalBody`:
       - `handleCopyAiPrompt` を追加し、`share.shareId` 存在時に `copyText(buildAntigravitySharePrompt(share.shareId), 'AI指示をコピーしました', 'AI指示のコピーに失敗しました')` を呼び出し、`ExportVideoControls` の `onCopyAiPrompt` へ渡す。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx`（実 `TacticalStoreProvider` 接続・内部 `vi.mock` 禁止）:
    - `case 1`: Video タブで「クラウドに送信」成功後、`share-2k-id` と「共有IDをコピー」「AI指示をコピー」の両ボタンが表示されること。
    - `case 2`: 「共有IDをコピー」クリックで `navigator.clipboard.writeText` に `'share-2k-id'` が渡され、「AI指示をコピー」クリックで `buildAntigravitySharePrompt('share-2k-id')` の 1 行指示文字列が渡されること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/export-video-controls.tsx src/features/tactical-unified/panels/export/export-modal-body.tsx src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx`

### Phase 5: `video-studio/package.json` スクリプト登録（Planner 直接実行）
- **Target Files**:
  - `[MODIFY]` `video-studio/package.json` (scripts, L8-L15)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/push-share-cli.ts`
- **Contract**:
  - `video-studio/package.json` の `scripts` に以下 1 本を追加する（`dependencies` / `devDependencies` は一切変更しない）:
    - `"push-share": "bun run src/tactical-25d/ai-director/push-share-cli.ts"`
- **Concrete Test Cases**:
  - `video-studio/package.json` が有効な JSON で、`extract-motion` / `apply-patch` / `render:stills` / `push-share` の全 4 本が登録されていること。
- **Verification**:
  - `bun -e "const pkg = await Bun.file('video-studio/package.json').json(); const req = ['extract-motion','apply-patch','render:stills','push-share']; if (!req.every((k) => k in pkg.scripts)) process.exit(1); console.log('OK:', req.join(', '));"`
