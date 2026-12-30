# TASK-223b: Footics 実データ共有スキーマ純粋化 ＆ エクスポートモーダル（Video タブ）刷新

- **Status**: `DONE`
- **Commit**: `feat(tactical): separate pure share payload and add studio video export UI`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 3 (parallel)
  - Wave 2: Phase 2, Phase 4 (parallel after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(src/lib/tactical/export/share-payload.ts): share-photos|packPlayerPhotos|preloadSlidePlayerPhotos|preloadMarbleTextureBitmap`
  - `rg(src/features/tactical-unified/panels/export): iPhoneに送信|iPhone（PWA）|iPhone Export`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **DB 依存の完全遮断**: `src/lib/tactical/export/share-payload.ts` から `share-photos.ts` の re-export を完全削除し、`video-studio/`（Remotion / Colab）が `share-payload.ts` を import しても Dexie (`@/lib/db/*`) 依存が一切混入しない純粋モジュールにする。
  2. **ペイロード単一ビルダー（SSOT）**: エクスポートモーダル（Video タブ）の「クラウド送信」と「Studio JSON 保存」は、単一のビルダー関数（`buildStudioExportPayload`）から同一スキーマのペイロードを生成する。
  3. **後方互換維持**: `TacticalExportSharePayloadSchema` への `resolution` 追加はデフォルト値 `'1080p'` 付きとし、既存の共有 API (`POST/GET /api/tactical-export/share`) と既存ペイロードを壊さない。
  4. **既存 PNG/ZIP・JSON タブの無傷維持**: 画像タブ（PNG/ZIP・1x/2x/4x）と JSON タブ（プロジェクト丸ごと保存/読込）の操作・挙動を変更しない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`resolution` & `exportFps` の仕様**:
     - `VideoExportResolutionSchema = z.enum(['1080p', '2k'])` を定義し、`TacticalExportSharePayloadSchema` へ `resolution: VideoExportResolutionSchema.optional().default('1080p')` を追加する。
     - `exportFps` のデフォルトを `60` へ統一する（`30 | 60` 許容は維持）。
  2. **1スライド動画の許可**: Video タブのクラウド送信・Studio JSON 保存の下限を `slides.length < 1` へ緩和し、ディレクターカメラ付き 1 スライド動画も出力可能にする。
  3. **`boundaryBox` 単位バグ修正**: `tactical-phase-frame-renderer.ts` の `baseWidth / baseHeight` 未指定時フォールバックを `0..100` パーセント前提の `boundaryBox.width / 100`・`boundaryBox.height / 100` へ修正する。
  4. **Video タブ UI 構成**: 横1行ボトムバーに ① 解像度切替（`1080p` / `2K`）＋ `60fps` 表示、② 発行済み `shareId` バッジ＆コピーボタン、③ `Cancel` / `Studio JSON保存` / `クラウドに送信` を配置する。
- **Consumers (同期更新対象)**:
  - `src/lib/tactical/export/share-payload.ts`
  - `src/lib/tactical/export/__tests__/share-payload.test.ts`
  - `src/features/tactical-unified/hooks/konva-slide-export.ts`
  - `src/features/tactical-unified/panels/export/use-export-preview-textures.ts`
  - `src/features/tactical-unified/panels/toolbar/top-bar.tsx`
  - `src/lib/tactical/export/tactical-phase-frame-renderer.ts`
  - `src/features/tactical-unified/panels/export/use-export-share.ts`
  - `src/features/tactical-unified/panels/export/use-export-modal-state.ts`
  - `src/features/tactical-unified/panels/export/export-modal-body.tsx`
  - `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`
  - `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`
  - `src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx`

## 2. Implementation Phases

### Phase 1: `share-payload.ts` 純粋スキーマ分離 ＆ `resolution` 拡張
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/export/share-payload.ts` (L52-L141)
  - `[MODIFY]` `src/lib/tactical/export/__tests__/share-payload.test.ts` (L1-L20, schema tests)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-photos.ts`
- **Contract**:
  ```ts
  export const VideoExportResolutionSchema = z.enum(['1080p', '2k']);
  export type VideoExportResolution = z.infer<typeof VideoExportResolutionSchema>;
  // TacticalExportSharePayloadSchema に追加:
  //   resolution: VideoExportResolutionSchema.optional().default('1080p')
  //   exportFps: z.union([z.literal(30), z.literal(60)]).optional().default(60)
  ```
  - 振る舞い仕様・境界条件:
    1. `share-payload.ts` L132-L140 の `export { ... } from './share-photos'` を完全削除する。
    2. `TacticalExportSharePayload` 型へ `resolution: VideoExportResolution;` を含める。
    3. `share-payload.test.ts` で `blobToBase64`, `createBitmapFromUrlOrBase64`, `packPlayerPhotos`, `preloadMarbleTextureBitmap`, `preloadPlayerPhotos`, `preloadSlidePlayerPhotos`, `unpackPlayerPhotos` の import 元を `../share-photos` へ変更する。
- **Concrete Test Cases**:
  - `src/lib/tactical/export/__tests__/share-payload.test.ts`:
    - `resolution` 未指定時に `'1080p'`、`exportFps` 未指定時に `60` が補完されること。
    - `resolution: '2k'` を渡した際にそのまま保持され、不正値（例: `'4k'`）は parse エラーになること。
    - 既存全ケース（DB 顔写真 pack/preload、名前マッチ、マーブル読み込み等）がすべて PASS すること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/export/share-payload.ts src/lib/tactical/export/__tests__/share-payload.test.ts`

### Phase 2: `share-photos` 直接 import への Consumer 移行
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/hooks/konva-slide-export.ts` (L8)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/use-export-preview-textures.ts` (L4)
  - `[MODIFY]` `src/features/tactical-unified/panels/toolbar/top-bar.tsx` (L27-L30)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-photos.ts`
- **Contract**:
  - 上記 3 ファイルの `preloadSlidePlayerPhotos` import 元を `@/lib/tactical/export/share-payload` から `@/lib/tactical/export/share-photos` へ変更する。
  - `top-bar.tsx` の `type TacticalSceneLike` は引き続き `@/lib/tactical/export/share-payload` から import する。
- **Concrete Test Cases**:
  - `konva-slide-export.ts` / `use-export-preview-textures.ts` / `top-bar.tsx` に関連する既存テストがすべて PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/hooks/konva-slide-export.ts src/features/tactical-unified/panels/export/use-export-preview-textures.ts src/features/tactical-unified/panels/toolbar/top-bar.tsx`

### Phase 3: `tactical-phase-frame-renderer.ts` の `boundaryBox` `/ 100` 修正
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/export/tactical-phase-frame-renderer.ts` (L98-L108)
  - `[ADD]` `src/lib/tactical/export/__tests__/tactical-phase-frame-renderer-boundary.test.ts` (~80 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/video-crop-calc.ts`
- **Contract**:
  ```ts
  // baseWidth / baseHeight 未指定時（boundaryBox.width / height は 0..100 パーセント）:
  const canonicalW =
    options.baseWidth ??
    Math.max(1, Math.round(w / Math.max(0.01, boundaryBox.width / 100)));
  const canonicalH =
    options.baseHeight ??
    Math.max(1, Math.round(h / Math.max(0.01, boundaryBox.height / 100)));
  ```
  - 振る舞い仕様・境界条件:
    1. `options.baseWidth` / `options.baseHeight` が明示指定されている場合は既存どおりその値を優先する。
    2. 未指定時のみ `boundaryBox.width / 100`・`boundaryBox.height / 100` で逆算する（例: `w = 500`, `boundaryBox.width = 50` ➔ `canonicalW = 1000`）。
- **Concrete Test Cases**:
  - `src/lib/tactical/export/__tests__/tactical-phase-frame-renderer-boundary.test.ts`（内部 `vi.mock` 禁止・実 Canvas2D / mock ctx 呼び出し検証）:
    - `baseWidth` / `baseHeight` 未指定かつ `width: 540, height: 675, boundaryBox: { x: 10, y: 10, width: 50, height: 50, enabled: true }` 指定時、`ctx.drawImage` の切り抜き元サイズが `canonicalW = 1080, canonicalH = 1350` ベース（`cropX = 108, cropY = 135, cropW = 540, cropH = 675`）で呼ばれること。
    - `baseWidth: 1440, baseHeight: 1800` 明示指定時はその値がそのまま使われること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/export/tactical-phase-frame-renderer.ts src/lib/tactical/export/__tests__/tactical-phase-frame-renderer-boundary.test.ts`

### Phase 4: 共通 Studio/Share ペイロードビルダー ＆ Share / Modal State 拡張
- **Target Files**:
  - `[ADD]` `src/features/tactical-unified/panels/export/build-studio-export-payload.ts` (~80 lines)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/use-export-share.ts` (L1-L108)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/use-export-modal-state.ts` (L26-L149)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts` (L1-L221)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
  - `src/lib/tactical/export/share-photos.ts`
  - `src/features/tactical-unified/hooks/konva-slide-export.ts`
- **Contract**:
  ```ts
  export interface BuildStudioExportPayloadInput {
    project: DomainTacticalProject;
    activePhaseId: string;
    activeSlideId: string;
    teamVisibility: 'both' | 'home' | 'away';
    resolution: VideoExportResolution;
    exportFps?: 30 | 60;
    photos: Record<string, string>;
    createdAt?: number;
  }
  export function buildStudioExportPayload(
    input: BuildStudioExportPayloadInput,
  ): TacticalExportSharePayload;
  export function sanitizeStudioFilename(title?: string): string;
  ```
  - 振る舞い仕様・境界条件:
    1. `buildStudioExportPayload` は `selectDomainRenderSnapshot` と `selectDomainActivePhaseSlides` を用いて、`version: 1`, `createdAt`, `title`, `orientation`（`'9:16'` なら `'vertical'` 他は `'horizontal'`）, `aspectRatio`, `boundaryBox`, `pitchTransform`, `directorCamera`, `screenBackground: snapshot.screenBackground ?? null`, `pitchAppearance`, `teamVisibility`, `resolution`, `exportFps: input.exportFps ?? 60`, `scenes`, `photos` を純粋に組み立てる。
    2. `useExportShare({ onError })` は `packPlayerPhotos` を `@/lib/tactical/export/share-photos` から直接 import し、以下を返す：
       - `isCreatingShareLink`, `isDownloadingStudioJson`, `shareId: string | null`, `shareUrl: string | null`
       - `createShareLink(resolution: VideoExportResolution)`: `slides.length < 1` のみエラー。`buildStudioExportPayload` で生成し `POST /api/tactical-export/share` へ送信。成功時 `shareId` / `shareUrl` を保存し `toast.success('クラウドに送信しました（ID: ...）')` を表示。
       - `downloadStudioJson(resolution: VideoExportResolution)`: `slides.length < 1` のみエラー。同一の `buildStudioExportPayload` で生成した JSON を `downloadBlob` で `${sanitizeStudioFilename(project.title)}.studio.json` として保存し `toast.success` を表示。
       - `clearShareLink()`: `shareId` / `shareUrl` を `null` にクリア。
    3. `useExportModalState()` に `videoResolution`（`useState<VideoExportResolution>('1080p')`）と `setVideoResolution` を追加して返却する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`（実 `TacticalStoreProvider` 接続・`fetch` / `URL.createObjectURL` 等のブラウザ外部境界のみ spy）:
    - `createShareLink('2k')` が `resolution: '2k'`, `exportFps: 60`, `aspectRatio`, `boundaryBox`, `pitchTransform`, `teamVisibility` を送信し、レスポンスの `shareId` を状態へ保持すること。
    - スライド1枚のフェーズでも `createShareLink('1080p')` と `downloadStudioJson('2k')` がエラーなく成功すること（0枚のみ `onError`）。
    - `downloadStudioJson('2k')` がクラウド送信と同一スキーマ（`resolution: '2k'`, `exportFps: 60`, `scenes`, `photos`）の JSON Blob を生成してダウンロードすること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/build-studio-export-payload.ts src/features/tactical-unified/panels/export/use-export-share.ts src/features/tactical-unified/panels/export/use-export-modal-state.ts src/features/tactical-unified/panels/export/__tests__/use-export-share.test.ts`

### Phase 5: `export-modal-body.tsx` Video タブ UI 刷新 ＆ 結合テスト
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/export-modal-body.tsx` (L22-L45, L175-L215)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx` (L1-L156)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx` (L1-L218)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/export/use-export-modal-state.ts`
  - `src/features/tactical-unified/panels/export/use-export-share.ts`
- **Contract**:
  - Video タブ（`activeTab === 'video'`）の `renderBottomControls()` を以下構成へ刷新する：
    1. 解像度トグル（`1080p` / `2K`）＋ `60fps` 表示。選択値は `state.videoResolution` / `state.setVideoResolution` へ連動。
    2. `share.shareId` が存在するとき、共有 ID 表示＋クリックで `navigator.clipboard.writeText(share.shareId)` を呼ぶコピーボタンを表示（完了時 `toast.success`）。
    3. アクションボタン：`Cancel`、`Studio JSON保存`（`() => share.downloadStudioJson(videoResolution)`）、`クラウドに送信`（`() => share.createShareLink(videoResolution)`）。
    4. `isBusy` に `share.isDownloadingStudioJson` も含め、処理中は各ボタンを disabled にする。
    5. 旧ラベル（`iPhoneに送信` 等）と不要アイコン（`Smartphone`）を完全削除する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx` & `export-modal.test.tsx`（実 `TacticalStoreProvider` 接続）:
    - Video タブで `1080p` / `2K` を切り替え、「クラウドに送信」クリック時に選択解像度 `'2k'` で `createShareLink('2k')` が呼ばれること。
    - `share.shareId` 設定時に ID バッジとコピーボタンが表示され、クリックでクリップボードへ `shareId` がコピーされること。
    - 「Studio JSON保存」クリック時に選択解像度で `downloadStudioJson` が呼ばれること。
    - 既存の Image タブ（PNG/ZIP・1x/2x/4x）と `screenBackground` 伝播テストが引き続き PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/export-modal-body.tsx src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx src/features/tactical-unified/panels/export/__tests__/export-modal.test.tsx`
