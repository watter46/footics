# TASK-225: Colab 動画出力デフォルト最適化・上書き防止 ＆ エクスポート基盤クリーンアップ

- **Status**: `DONE`
- **Commit**: `refactor(export): default colab to share mode with timestamped output and clean up share store`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3, Phase 5 (parallel; Phase 1〜3 は Worker 並列、Phase 5 は `agent-access-guard` の制約により Planner 直接実行)
  - Wave 2: Phase 4 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(src): __index__`
  - `rg(src): preloadMarbleTextureBitmap|unpackPlayerPhotos|MARBLE_TEXTURE_PATH`
  - `rg(src): shareUrl`
  - `rg(package.json): "mp4-muxer"|"webm-muxer"`
  - `rg(colab/render_video.ipynb): urllib\.request`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **Share API 互換維持（`shareUrl` 除く）**: `POST /api/tactical-export/share` の `{ success, shareId, expiresInSeconds }`、`GET /api/tactical-export/share`（一覧・`createdAt` 降順・最大 50 件）、`GET /api/tactical-export/share?id=...`、`DELETE /api/tactical-export/share?id=...` の契約を壊さない。
  2. **エクスポートモーダル UI・操作維持**: 共有 ID 表示・コピーボタン、Studio JSON 保存、クラウド送信、プレビュー再生、PNG/ZIP 書き出しの振る舞いを維持する。
  3. **写真プリロード現役関数維持**: `share-photos.ts` の `blobToBase64` / `createBitmapFromUrlOrBase64` / `packPlayerPhotos` / `preloadPlayerPhotos` / `preloadSlidePlayerPhotos` は現役利用中のため削除・シグネチャ変更しない。
  4. **ローカル開発・テスト用フォールバック維持**: KV バインディング未接続時（ローカル `next dev` / テスト）は引き続き `share-store.ts` の `memoryStore` で動作する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **KV 一覧管理の標準化（手動管理の全面廃止）**:
     - `kv.put(shareId, serialized, { expirationTtl: ttlSeconds, metadata: summary })` でサマリーを KV 標準 `metadata` に保存する。
     - `listSharedExportData` は `kv.list({ limit: 1000, cursor })` を `list_complete === true`（または `cursor` なし）まで走査し、型ガード `isShareSummary(key.metadata)` を満たす要素のみ抽出して `createdAt` 降順・最大 50 件で返却する（旧レガシーキーや `metadata` 欠落キーは型ガードで自動除外）。
     - `deleteSharedExportData` は `kv.delete(shareId)` のみ実行する（別キー更新なし）。
  2. **ID 生成の `nanoid` 統一**:
     - `import { customAlphabet } from 'nanoid';` を用い、既存と同じ文字集合 `'23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ'`・10 桁の生成器に置き換える。
  3. **Colab 出力ファイル名とデフォルト設定**:
     - `INPUT_SOURCE = 'share'`、`FOOTICS_BASE_URL = 'https://footics.watool.workers.dev/'`、`SHARE_ID = ''`。
     - 出力名は `{safe_title}_{safe_res}_{timestamp}.mp4`（`safe_res` は `payload.get('resolution') or '1080p'` をサニタイズ、`timestamp` は日本時間 JST `UTC+9` の `YYYYMMDD_HHMMSS`）。
     - HTTP 取得は Colab 標準 `requests.get(..., timeout=30)` + `raise_for_status()` + `resp.json()` に置換する。`input_dir` 作成は `INPUT_SOURCE != 'share'` 時のみ行う。
  4. **テスト規約**:
     - `route.test.ts` の KV 結合テストは内部 `vi.mock` を使わず、`globalThis` にフェイク `TACTICAL_SHARE_KV` オブジェクトを注入・クリーンアップして実 `share-kv.ts` ➔ `share-store.ts` ➔ `route.ts` 経路を検証する。
     - `Negative Contracts` に抵触する禁止語（`shareUrl` 等）をテストコード内にも残さない（厳密一致 `toEqual` でレスポンス構造を検証）。
- **Consumers (同期更新対象)**:
  - `src/lib/tactical/export/share-kv.ts`
  - `src/lib/tactical/export/share-store.ts`
  - `src/app/api/tactical-export/share/route.ts`
  - `src/app/api/tactical-export/share/__tests__/route.test.ts`
  - `src/lib/tactical/export/share-photos.ts`
  - `src/lib/tactical/export/__tests__/share-payload.test.ts`
  - `src/features/tactical-unified/panels/export/use-export-share.ts`
  - `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`
  - `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`
  - `src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx`
  - `src/features/tactical-unified/panels/export/__tests__/export-preview-camera-sync.test.tsx`
  - `colab/render_video.ipynb`
  - `package.json`
  - `bun.lock`

## 2. Implementation Phases

### Phase 1: KV 標準 `list()` 化・`nanoid` 化・API `shareUrl` 廃止
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/export/share-kv.ts` (L3-L20)
  - `[MODIFY]` `src/lib/tactical/export/share-store.ts` (L1-L246)
  - `[MODIFY]` `src/app/api/tactical-export/share/route.ts` (L38-L45)
  - `[MODIFY]` `src/app/api/tactical-export/share/__tests__/route.test.ts` (L64-L212)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
- **Contract**:
  ```ts
  // src/lib/tactical/export/share-kv.ts
  export interface KVListKeyLike {
    name: string;
    expiration?: number;
    metadata?: unknown;
  }

  export interface KVListResultLike {
    keys: KVListKeyLike[];
    list_complete?: boolean;
    cursor?: string;
  }

  export interface KVNamespaceLike {
    put(
      key: string,
      value: string,
      options?: { expirationTtl?: number; metadata?: unknown },
    ): Promise<void>;
    get(key: string, options?: { type?: 'text' | 'json' }): Promise<unknown>;
    list?(options?: {
      prefix?: string;
      limit?: number;
      cursor?: string;
    }): Promise<KVListResultLike>;
    delete?(key: string): Promise<void>;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `share-store.ts` の `generateShareId` は `customAlphabet('23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ', 10)` に置換する。
    2. `saveSharedExportData` は `kv.put(shareId, serialized, { expirationTtl: ttlSeconds, metadata: summary })` のみ実行し、手動一覧キー更新を全廃する。
    3. `listSharedExportData` は `typeof kv.list === 'function'` のとき `cursor` ページネーションで全キーを走査し、型ガード `isShareSummary(key.metadata)` を満たす `TacticalExportShareSummary` のみ抽出して `createdAt` 降順・最大 50 件を返す。`isShareSummary` は `shareId`/`title`/`aspectRatio`/`orientation` が文字列、`createdAt`/`sceneCount` が有限数値、`hasBoundaryCrop` が真偽値であることを検証する。
    4. `deleteSharedExportData` は `kv.get(shareId)` で存在確認後に `kv.delete?.(shareId)` のみ実行する（別キー更新なし）。
    5. `route.ts` の `POST` 成功レスポンスは `{ success: true, shareId, expiresInSeconds: 86400 }` のみを返す（廃止 URL フィールド削除）。
- **Concrete Test Cases**:
  - `src/app/api/tactical-export/share/__tests__/route.test.ts`（内部 `vi.mock` 禁止・メモリ＆`globalThis.TACTICAL_SHARE_KV` 注入テスト）:
    - `POST` レスポンスが `{ success: true, shareId, expiresInSeconds: 86400 }` と厳密一致し、`shareId` が 10 桁許可文字集合に一致すること。
    - `globalThis.TACTICAL_SHARE_KV` 注入時、`POST` で `kv.put` が 1 回だけ呼ばれ、`expirationTtl: 86400` と `metadata` に `TacticalExportShareSummary` が渡ること。
    - `kv.list()` に `metadata` 欠落キーや壊れたメタデータキーが混在しても除外され、正常サマリーのみ `createdAt` 降順で返ること（複数ページ `cursor` 走査も検証）。
    - `DELETE` で対象キーのみ削除され、余計な `kv.put` が呼ばれないこと。
- **Verification**:
  - `bun run ai:check src/lib/tactical/export/share-kv.ts src/lib/tactical/export/share-store.ts src/app/api/tactical-export/share/route.ts src/app/api/tactical-export/share/__tests__/route.test.ts`

### Phase 2: `share-photos.ts` 未使用エクスポート削除 ＆ テスト整理
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/export/share-photos.ts` (L1-L75, L260-L289)
  - `[MODIFY]` `src/lib/tactical/export/__tests__/share-payload.test.ts` (L1-L25, L165-L175, L345-L380)
- **Reference Files (Read-Only)**:
  - なし
- **Contract**:
  - `share-photos.ts` から呼び出し元 0 件の `MARBLE_TEXTURE_PATH`、`preloadMarbleTextureBitmap`、`unpackPlayerPhotos` および不要になった `PitchAppearanceConfig` import を完全削除する。
  - `blobToBase64`, `createBitmapFromUrlOrBase64`, `packPlayerPhotos`, `preloadPlayerPhotos`, `preloadSlidePlayerPhotos` はそのまま維持する。
  - `share-payload.test.ts` から削除対象 2 関数の import および該当 2 テストケースを削除し、残りの全テストケースを維持する。
- **Concrete Test Cases**:
  - `src/lib/tactical/export/__tests__/share-payload.test.ts`:
    - 残存全テスト（スキーマ検証、`blobToBase64`、`createBitmapFromUrlOrBase64`、`packPlayerPhotos`、`preloadPlayerPhotos`）が PASS すること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/export/share-photos.ts src/lib/tactical/export/__tests__/share-payload.test.ts`

### Phase 3: `use-export-share.ts` の廃止 URL 状態削除 ＆ フックテスト更新
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/use-export-share.ts` (L23-L138)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts` (L90-L245)
- **Reference Files (Read-Only)**:
  - `src/app/api/tactical-export/share/route.ts`
- **Contract**:
  ```ts
  // useExportShare の戻り値から廃止 URL フィールドを除去
  export function useExportShare(options: ShareOptions): {
    isCreatingShareLink: boolean;
    isDownloadingStudioJson: boolean;
    shareId: string | null;
    createShareLink: (resolution: VideoExportResolution) => Promise<void>;
    downloadStudioJson: (resolution: VideoExportResolution) => Promise<void>;
    clearShareLink: () => void;
  };
  ```
  - 振る舞い仕様・境界条件:
    1. `use-export-share.ts` 内の廃止 URL state・setter・`window.location.origin` 連結・返却プロパティをすべて削除する。
    2. `shareId` の設定・`clearShareLink`・トースト通知・`downloadStudioJson` の動作は維持する。
    3. `use-export-share.test.ts` の fetch モックレスポンスから廃止 URL フィールドを除き、`result.current.shareId` が設定されることを検証する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`（実 `TacticalStoreProvider` 接続・内部 `vi.mock` 禁止）:
    - `createShareLink` 成功後に `result.current.shareId` がレスポンスの `shareId` と一致し、`clearShareLink()` で `null` に戻ること。
    - 1 スライドフェーズでの `createShareLink` / `downloadStudioJson` 成功、0 スライドでの `onError` 呼び出しが維持されること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/use-export-share.ts src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`

### Phase 4: エクスポートモーダル関連テスト 3 件の型同期
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx` (L115-L225)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx` (L215-L230)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-preview-camera-sync.test.tsx` (L60-L80)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/export/use-export-share.ts`
- **Contract**:
  - Phase 3 で `useExportShare` 戻り値から廃止 URL プロパティを削除したことに合わせ、上記 3 テストファイル内のモック `share` オブジェクトおよび fetch モックレスポンスから該当プロパティを削除する。
- **Concrete Test Cases**:
  - 上記 3 テストファイルの既存全テストケース（共有 ID 表示・コピー・2k 送信・カメラ同期）が型エラーなし＆全 PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx src/features/tactical-unified/panels/export/__tests__/export-preview-camera-sync.test.tsx`

### Phase 5: Colab ノートブック刷新 ＆ 未使用パッケージ削除（Planner 直接実行）
- **Target Files**:
  - `[MODIFY]` `colab/render_video.ipynb` (Cell 1: L31-L98)
  - `[MODIFY]` `package.json` (dependencies: mp4-muxer, webm-muxer)
  - `[MODIFY]` `bun.lock` (lockfile sync)
- **Reference Files (Read-Only)**:
  - `src/app/api/tactical-export/share/route.ts`
- **Contract**:
  - `agent-access-guard` により Worker は `colab/**`・`package.json` を編集不可のため、本 Phase は Planner 自身が直接編集・コマンド実行する。
  - `colab/render_video.ipynb` Cell 1 の仕様:
    1. 初期設定を `INPUT_SOURCE = 'share'`、`FOOTICS_BASE_URL = 'https://footics.watool.workers.dev/'`、`SHARE_ID = ''` へ変更する。
    2. `urllib.request` を削除し、Colab 標準 `requests` を利用した `fetch_json(url)`（`User-Agent` / `Accept` ヘッダ付き、`timeout=30`、`resp.raise_for_status()`、`return resp.json()`）へ置換する。
    3. `input_dir.mkdir(parents=True, exist_ok=True)` は `INPUT_SOURCE != 'share'`（`'drive'` モード）の分岐内のみで実行する（`output_dir.mkdir` は共通で実行）。
    4. 出力 MP4 パスを JST タイムスタンプ＆解像度付きへ変更する：
       - `JST = timezone(timedelta(hours=9))`
       - `timestamp = datetime.now(JST).strftime('%Y%m%d_%H%M%S')`
       - `safe_res = sanitize_filename(str(payload.get('resolution') or '1080p'))`
       - `output_mp4 = output_dir / f'{safe_title}_{safe_res}_{timestamp}.mp4'`
    5. Cell 2〜4 は変更せず維持する。
  - `package.json` / `bun.lock`:
    - `bun remove mp4-muxer webm-muxer` を実行し、両パッケージとロックファイルエントリを削除する。
- **Concrete Test Cases**:
  - `colab/render_video.ipynb` が妥当な JSON（nbformat 4）かつ Cell 1 の Python 構文が `ast.parse` でエラー 0 であること。
  - `colab/render_video.ipynb` に `INPUT_SOURCE = 'share'`・`FOOTICS_BASE_URL = 'https://footics.watool.workers.dev/'`・`requests`・`strftime('%Y%m%d_%H%M%S')` が含まれ、`urllib.request` が含まれないこと。
  - `package.json` に `mp4-muxer` / `webm-muxer` が存在しないこと。
- **Verification**:
  - `python3 -c "import ast, json; nb=json.load(open('colab/render_video.ipynb')); [ast.parse(''.join(c['source'])) for c in nb['cells'] if c['cell_type']=='code']; print('Notebook OK')"`
