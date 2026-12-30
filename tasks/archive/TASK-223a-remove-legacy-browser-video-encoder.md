# TASK-223a: 旧ブラウザ動画エンコーダ・iOS 録画 UI 全廃リファクタリング

- **Status**: `DONE`
- **Commit**: `refactor(tactical): remove legacy browser video encoder and /export UI`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(src): mediabunny|exportMultiSlideMp4Video|exportVideoWithMediaRecorder|ios-export-presets|use-share-page-export|share-page-client-view`
  - `rg(package.json): "mediabunny":`
  - `rg(src/app/manifest.ts): '/export'`
  - `absent: src/lib/tactical/export/tactical-video-exporter.ts`
  - `absent: src/lib/tactical/export/video-export-engine.ts`
  - `absent: src/lib/tactical/export/video-mediabunny-export.ts`
  - `absent: src/lib/tactical/export/video-media-recorder-export.ts`
  - `absent: src/lib/tactical/export/video-mediabunny.worker.ts`
  - `absent: src/lib/tactical/export/video-codec-support.ts`
  - `absent: src/lib/tactical/export/video-export-types.ts`
  - `absent: src/features/tactical-unified/panels/export/ios-export-presets.ts`
  - `absent: src/features/tactical-unified/components/use-share-page-export.ts`
  - `absent: src/features/tactical-unified/components/share-page-client-view.tsx`
  - `absent: src/app/export/page.tsx`
  - `absent: src/app/export/share/[shareId]/page.tsx`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **維持する共有・描画基盤（削除禁止）**: `src/app/api/tactical-export/share/route.ts`、`src/lib/tactical/export/share-store.ts`、`share-kv.ts`、`share-payload.ts`、`share-photos.ts`、`tactical-phase-frame-renderer.ts`（配下 Canvas2D ラスタライザ一式）、`video-crop-calc.ts` は一切削除・破壊しない。
  2. **現行ボード機能の無傷維持**: ボード画面のエクスポートモーダル（PNG/ZIP 静止画書き出し・JSON 保存/読込・プレビュー再生）・Space 即再生・左パネルサムネイル・上部バー画像コピー・Chrome 拡張機能に影響を与えない。
  3. **現行テストカバレッジの保全**: `video-export.test.ts` に混在している現行機能テスト（`calculateBoundaryCrop`、`ExportTargetSchema`、`ExportPreviewPlayer`、`useExportPreviewAnimation` の `ImageBitmap` ライフサイクル、`hasActiveFrameEffects`）は削除せず維持する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **新旧併用・フォールバック全面禁止**: ブラウザ内自作動画エンコーダ（`mediabunny` / WebCodecs Worker / MediaRecorder / iOS プリセット）と `/export` 録画ページ群を完全削除し、互換 re-export を一切残さない。
  2. **`trajectory.test.ts` の import 修正**: `tactical-video-exporter.ts` 経由だった `matchSlidePlayers` を定義元の `@/lib/tactical/engine/player-matching` へ直接向ける。
  3. **`video-export.test.ts` の先回り純化**: Phase 3 で `video-export.test.ts` の `calculateBoundaryCrop` を `@/lib/tactical/export/video-crop-calc` へ、`preloadSlidePlayerPhotos` の spy 対象を `@/lib/tactical/export/share-photos` へ切り替える（後続 `TASK-223b` の `share-payload.ts` 純粋化と整合）。
- **Consumers (同期更新対象)**:
  - `src/lib/tactical/__tests__/trajectory.test.ts`
  - `src/features/tactical-unified/__tests__/video-export.test.ts`
  - `package.json`
  - `src/app/manifest.ts`

## 2. Implementation Phases

### Phase 1: 旧ブラウザ動画エンコーダ・`/export` 画面・旧専用テストの一括削除
- **Target Files**:
  - `[DELETE]` `src/lib/tactical/export/tactical-video-exporter.ts`
  - `[DELETE]` `src/lib/tactical/export/video-export-engine.ts`
  - `[DELETE]` `src/lib/tactical/export/video-mediabunny-export.ts`
  - `[DELETE]` `src/lib/tactical/export/video-media-recorder-export.ts`
  - `[DELETE]` `src/lib/tactical/export/video-mediabunny.worker.ts`
  - `[DELETE]` `src/lib/tactical/export/video-codec-support.ts`
  - `[DELETE]` `src/lib/tactical/export/video-export-types.ts`
  - `[DELETE]` `src/features/tactical-unified/panels/export/ios-export-presets.ts`
  - `[DELETE]` `src/features/tactical-unified/components/use-share-page-export.ts`
  - `[DELETE]` `src/features/tactical-unified/components/share-page-client-view.tsx`
  - `[DELETE]` `src/app/export/page.tsx`
  - `[DELETE]` `src/app/export/share/[shareId]/page.tsx`
  - `[DELETE]` `src/lib/tactical/__tests__/tactical-video-exporter.test.ts`
  - `[DELETE]` `src/lib/tactical/__tests__/video-export-engine.test.ts`
  - `[DELETE]` `src/app/export/__tests__/export-pages.test.tsx`
  - `[MODIFY]` `src/lib/tactical/__tests__/trajectory.test.ts` (L11)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/engine/player-matching.ts`
- **Contract**:
  - 上記 `[DELETE]` 対象15ファイルをすべて物理削除する。空になったディレクトリ（`src/app/export/` 配下）も削除する。
  - `src/lib/tactical/__tests__/trajectory.test.ts` L11 の `import { matchSlidePlayers } from '../export/tactical-video-exporter';` を `import { matchSlidePlayers } from '@/lib/tactical/engine/player-matching';` へ変更する。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/trajectory.test.ts`:
    - 既存全ケース（直線・カーブ・WeakMap キャッシュによる `matchSlidePlayers` 検証）が PASS すること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/__tests__/trajectory.test.ts`

### Phase 2: `package.json` から `mediabunny` 削除 ＆ `src/app/manifest.ts` 更新
- **Target Files**:
  - `[MODIFY]` `package.json` (`dependencies.mediabunny`)
  - `[MODIFY]` `src/app/manifest.ts` (L3-L30)
- **Reference Files (Read-Only)**:
  - なし
- **Contract**:
  - `package.json` の `dependencies` から `"mediabunny"` を削除する。
  - `src/app/manifest.ts` の `manifest()` 返却値を更新する：
    1. `start_url`: `'/export'` ➔ `'/'`
    2. `name`: `'Footics'`
    3. `short_name`: `'Footics'`
    4. `description`: `'Footics Tactical Analysis Platform'`
    5. `display`, `background_color`, `theme_color`, `icons` は既存値を維持する。
- **Concrete Test Cases**:
  - `src/app/manifest.ts` が TypeScript strict / Biome 検証を通過し、`start_url` が `'/'` であること。
- **Verification**:
  - `bun run ai:check src/app/manifest.ts`

### Phase 3: `video-export.test.ts` の旧エンコーダテスト除去・現行機能テスト保全
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/__tests__/video-export.test.ts` (L1-L667)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/video-crop-calc.ts`
  - `src/lib/tactical/export/share-photos.ts`
- **Contract**:
  - 以下の旧エンコーダ依存 import・mock・テストケースのみを削除する：
    1. `vi.mock('mediabunny', ...)` および `exportVideoWithMediabunny`, `getSupportedH264Codec`, `video-export-engine` の import を削除する。
    2. `describe('Codec Detection Fallback')`（`getSupportedH264Codec` 検証）を削除する。
    3. `exportVideoWithMediabunny` を直接呼び出すテスト（マルチスライド/単一スライド動画出力、`pauseMs` 毎フレーム描画）を削除する。
  - 以下の現行本番機能テストはそのまま維持し、import 元を正本モジュールへ更新する：
    1. `calculateBoundaryCrop` の import 元を `@/lib/tactical/export/video-crop-calc` へ変更し、`describe('calculateBoundaryCrop')`, `describe('2K QHD ...')`, `describe('Color Precision ...')` を維持する。
    2. `describe('ExportTargetSchema Validation')` を維持する。
    3. `describe('ExportPreviewPlayer controls')` を維持する。
    4. `useExportPreviewAnimation` の動的カメラワークテストおよび `describe('useExportPreviewAnimation bitmap lifecycle')` を維持し、L12/L479 の `preloadSlidePlayerPhotos` spy 対象を `@/lib/tactical/export/share-photos` へ変更する。
    5. `hasActiveFrameEffects` の矢印/ゾーンエフェクト検出テストを維持する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/__tests__/video-export.test.ts`（`mediabunny` 参照ゼロ）:
    - 残存する現行機能テスト全件（`calculateBoundaryCrop`, `ExportTargetSchema`, `ExportPreviewPlayer`, `useExportPreviewAnimation`, `hasActiveFrameEffects`）が PASS すること。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/__tests__/video-export.test.ts`
