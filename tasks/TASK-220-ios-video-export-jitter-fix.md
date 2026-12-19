# TASK-220: iOS動画エクスポートのカクつき解消（realtime化・codec/framerate貫通・pitchCache再利用・Workerフォールバック保護）

- **Status**: `DONE`
- **Commit**: `fix(tactical-export): eliminate iOS video export jitter via realtime encoding, pitch cache reuse, and worker bitmap isolation`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4, Phase 5 (parallel, after Wave 1)
- **Negative Contracts**:
  - `rg(src/features/tactical-unified/panels/export/ios-export-presets.ts): latencyMode:\s*'quality'`
  - `rg(src/lib/tactical/export/video-mediabunny-export.ts): options\.latencyMode \?\? 'quality'`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. 1080p 固定解像度・8px マクロブロックアラインメントおよび単一レンダリングパイプライン（`renderTacticalPhaseFrameToCanvas`）を破壊しない。
  2. `IOS_ENCODER_PRESETS` の後方互換エイリアス（`IOS_ENCODER_PRESET`, `iphone12`, `iosGeneral`）と `24mbps` / `14mbps` 切替 UI 契約を維持する。
  3. プレビュー再生（`use-export-preview-animation.ts`）および戦術ボード本体（Konva）の挙動を変更しない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **Bフレーム完全無効化（iOS VideoToolbox 対策）**: `ios-export-presets.ts` の `latencyMode` および `video-mediabunny-export.ts` のデフォルト `latencyMode` を `'realtime'` に統一する（WebCodecs `EncodedVideoChunk` は DTS 非保持のため、`quality` 時の Bフレーム並び替えによる再生カクつきを根絶する）。
  2. **エンコーダ設定の完全貫通**: `use-share-page-export.ts` → `tactical-video-exporter.ts` → `video-mediabunny-export.ts` へ `fullCodecString`（`avc1.64002a`）と `h264Profile` を欠落なく転送し、Mediabunny `CanvasSource` に `framerate: options.fps` を明示指定する。
  3. **静止フレーム最適化の境界保護**: `video-mediabunny-export.ts` のポーズ描画スキップは、静止区間に入った最初のフレーム（移動完了 `progress = 1.0`）を必ず1回描画し、連続2フレーム目以降の完全同一静止フレームのみスキップする。
  4. **`pitchCache` Canvas の同一サイズ再利用**: `tactical-phase-frame-renderer.ts` は `cacheKey` 不一致時に同サイズなら既存 `pitchCache.canvas` を `clearRect` して再利用し、カメラ移動中の毎フレーム新規 Canvas アロケーション（iOS OOM / GC スパイク）を排除する。サイズ変更時のみ旧 Canvas の `width = 0; height = 0` を実行して解放する。
  5. **Worker フォールバック時の `ImageBitmap` detached 防止**: `exportVideoWithWorker` は `createImageBitmap` が利用可能な環境で Worker 送信用に `ImageBitmap` を複製して転送し、元の `options.playerPhotos` / `options.marbleTexture` を無傷で保持する。これにより Worker 失敗時のメインスレッド `exportVideoDirect`（Mediabunny）が detached bitmap で失敗して低 FPS な `MediaRecorder` に転落する連鎖崩壊を断つ。
- **Consumers (同期更新対象)**:
  - `src/features/tactical-unified/panels/export/ios-export-presets.ts`
  - `src/features/tactical-unified/components/use-share-page-export.ts`
  - `src/lib/tactical/export/tactical-video-exporter.ts`
  - `src/lib/tactical/export/video-mediabunny-export.ts`
  - `src/lib/tactical/export/pitch-cache-helpers.ts`
  - `src/lib/tactical/export/tactical-phase-frame-renderer.ts`
  - `src/lib/tactical/export/video-export-engine.ts`

## 2. Implementation Phases

### Phase 1: iOS プリセット realtime 化・fullCodecString 貫通・Mediabunny framerate & ポーズ初回描画修正
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/ios-export-presets.ts` (IosEncoderPreset, IOS_PRESET_24MBPS, IOS_PRESET_14MBPS, L15-L53)
  - `[MODIFY]` `src/features/tactical-unified/components/use-share-page-export.ts` (handleExportClick, L128-L148)
  - `[MODIFY]` `src/lib/tactical/export/tactical-video-exporter.ts` (MultiSlideVideoExportOptions, exportMultiSlideMp4Video, exportMultiSlideWebmVideo, L41-L65, L130-L160, L212-L245)
  - `[MODIFY]` `src/lib/tactical/export/video-mediabunny-export.ts` (exportVideoWithMediabunny, L75-L170)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/video-export-types.ts`
- **Contract**:
  ```ts
  // ios-export-presets.ts
  export interface IosEncoderPreset {
    readonly id: IosEncoderPresetKey;
    readonly label: string;
    readonly shortLabel: string;
    readonly description: string;
    readonly codec: 'avc1.64002a';
    readonly maxQueueSize: number;
    readonly bitrateMbps: 24 | 14;
    readonly fps: 60;
    readonly latencyMode: 'realtime';
    readonly keyFrameIntervalSec: 2 | 1;
  }

  // tactical-video-exporter.ts
  export interface MultiSlideVideoExportOptions {
    fullCodecString?: string;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `IOS_PRESET_24MBPS` / `IOS_PRESET_14MBPS` ともに `latencyMode: 'realtime'` とする。
    2. `use-share-page-export.ts` の `exportMultiSlideMp4Video` 呼び出しに `fullCodecString: activePreset.codec` を追加する。
    3. `tactical-video-exporter.ts` の `exportMultiSlideMp4Video` / `exportMultiSlideWebmVideo` は `exportTacticalVideo` へ `fullCodecString: options.fullCodecString` および `h264Profile: options.h264Profile` を転送する。
    4. `video-mediabunny-export.ts` の `CanvasSource` コンストラクタ設定に `framerate: options.fps` を追加し、`latencyMode` は `options.latencyMode ?? 'realtime'` とする。
    5. `video-mediabunny-export.ts` のフレームループで `let lastRenderedPaused = false` を管理し、`shouldSkipRender` を `frameIdx > 0 && isPaused && lastRenderedPaused && !hasDynamicEffect && !hasDirectorCamera` とする。`!shouldSkipRender` 時に描画を行い、`lastRenderedPaused = isPaused` を更新する（移動終了直後の静止初回フレームは必ず描画される）。
- **Concrete Test Cases**:
  - Phase 4（`video-export-engine.test.ts`）および Phase 5（`tactical-video-exporter.test.ts`）で検証する。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/ios-export-presets.ts src/features/tactical-unified/components/use-share-page-export.ts src/lib/tactical/export/tactical-video-exporter.ts src/lib/tactical/export/video-mediabunny-export.ts`

### Phase 2: pitchCache の Canvas 再利用化と明示解放（iOS OOM / GC スパイク根絶）
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/export/pitch-cache-helpers.ts` (PitchCacheEntry, releasePitchCacheEntry, L1-L63)
  - `[MODIFY]` `src/lib/tactical/export/tactical-phase-frame-renderer.ts` (pitchCache, _resetPitchCache, renderTacticalPhaseFrameToCanvas, L45-L49, L190-L220)
  - `[ADD]` `src/lib/tactical/export/__tests__/pitch-cache-reuse.test.ts` (~110 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/renderers/offscreen-canvas-pool.ts`
- **Contract**:
  ```ts
  // pitch-cache-helpers.ts
  export interface PitchCacheEntry {
    key: string;
    canvas: OffscreenCanvas | HTMLCanvasElement;
    ctx: AnyCanvasRenderingContext2D;
    width: number;
    height: number;
  }

  export function releasePitchCacheEntry(entry: PitchCacheEntry | null): void;

  // tactical-phase-frame-renderer.ts
  export function _resetPitchCache(): void;
  ```
  - 振る舞い仕様・境界条件:
    1. `releasePitchCacheEntry(entry)` は `entry` が非 null の場合、`entry.canvas.width = 0; entry.canvas.height = 0;` を try/catch ガード付きで安全に実行する。
    2. `_resetPitchCache()` は `releasePitchCacheEntry(pitchCache)` を呼んだ上で `pitchCache = null` とする。
    3. `renderTacticalPhaseFrameToCanvas` で `pitchCache` ミス（`pitchCache.key !== cacheKey`）となった場合：
       - `pitchCache` が存在し `pitchCache.width === baseWidth && pitchCache.height === baseHeight` であれば新規 Canvas を作らず、`pitchCache.ctx.clearRect(0, 0, baseWidth, baseHeight)` → `drawPitchTo(pitchCache.ctx)` → `pitchCache.key = cacheKey` として再利用する。
       - 既存 `pitchCache` がないかサイズが異なる場合は、旧 `pitchCache` を `releasePitchCacheEntry(pitchCache)` で解放した上で `createPitchCanvasAndContext(baseWidth, baseHeight)` を1回呼び出し、新しい `PitchCacheEntry` を保存する。
- **Concrete Test Cases**:
  - `src/lib/tactical/export/__tests__/pitch-cache-reuse.test.ts`（内部モック禁止・Canvas 生成数および `width/height` リセットの直接観測）:
    - `case 1`: 同一解像度（`1920x1080`）で `pitchTransform.zoom` がフレームごとに変化する連続 5 フレーム描画 ➔ `OffscreenCanvas` / `canvas` 生成は初回 1 回のみで、2〜5 フレーム目は同一 Canvas に `clearRect` + 再描画されて再利用されること。
    - `case 2`: 同一 `cacheKey` の連続描画 ➔ 2 フレーム目は `drawImage` キャッシュヒットし、`clearRect` によるピッチ再描画が走らないこと。
    - `case 3`: 解像度が `1920x1080` ➔ `1080x1920` に変化 ➔ 旧 Canvas の `width === 0` かつ `height === 0` に解放され、新サイズの Canvas が生成されること。
    - `case 4`: `_resetPitchCache()` 呼び出し ➔ 保持中 Canvas の `width === 0`, `height === 0` となり次回描画で再生成されること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/export/pitch-cache-helpers.ts src/lib/tactical/export/tactical-phase-frame-renderer.ts src/lib/tactical/export/__tests__/pitch-cache-reuse.test.ts`

### Phase 3: Worker フォールバック時の ImageBitmap detached 回避と二重 Mediabunny 失敗排除
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/export/video-export-engine.ts` (exportVideoWithWorker, exportTacticalVideo, L80-L212)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/video-mediabunny.worker.ts`
  - `src/lib/tactical/export/video-export-types.ts`
- **Contract**:
  ```ts
  // video-export-engine.ts (内部ヘルパー)
  async function cloneBitmapsForWorker(options: VideoExportOptions): Promise<{
    playerPhotos: VideoExportOptions['playerPhotos'];
    marbleTexture: VideoExportOptions['marbleTexture'];
    transferList: Transferable[];
  }>;
  ```
  - 振る舞い仕様・境界条件:
    1. `cloneBitmapsForWorker` は `options.playerPhotos` と `options.marbleTexture` 内の `ImageBitmap` を走査する。
       - `typeof globalThis.createImageBitmap === 'function'` なら `await globalThis.createImageBitmap(bitmap)` で複製した `ImageBitmap` を Worker 用ペイロードと `transferList` に積む（元 `options` の `ImageBitmap` はメインスレッド側に無傷のまま残す）。
       - `createImageBitmap` 不在環境（テスト等）では元 `bitmap` を `transferList` に積む。
    2. `exportVideoWithWorker` は複製ペイロードと `transferList` を `worker.postMessage` へ渡す。Worker が `ERROR` / `onerror` / 起動例外で失敗した場合は `worker.terminate()` 後、無傷のままの元 `options` で `exportVideoDirect(options)` を実行する。
    3. `exportTacticalVideo` で `exportVideoWithWorker(options)` が例外を投げた場合、既に内部で `exportVideoDirect`（メインスレッド Mediabunny）も試行済みのため、`exportMp4Video` / `exportTransparentWebm` 経由で Mediabunny を重複実行せず、警告ログ出力のうえで直接 `exportVideoWithMediaRecorder` へフォールバックする（`format === 'webm'` 時は `transparent: options.transparent ?? true` を維持）。
- **Concrete Test Cases**:
  - Phase 4（`video-export-engine.test.ts`）で検証する。
- **Verification**:
  - `bun run ai:check src/lib/tactical/export/video-export-engine.ts`

### Phase 4: video-export-engine.test.ts の契約検証テスト追加・更新
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/__tests__/video-export-engine.test.ts` (Mediabunny Pipeline & Backward Compatibility, L421-L776)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/video-export-engine.ts`
  - `src/lib/tactical/export/video-mediabunny-export.ts`
- **Contract**:
  - 既存の全テストを維持した上で、Phase 1・Phase 3 で導入した不変条件と回帰防止テストを追加する。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/video-export-engine.test.ts`（ブラウザ境界 `Worker` / `createImageBitmap` / 外部パッケージ `mediabunny` のみ stub/mock、内部モジュール mock 禁止）:
    - `case 1 (Mediabunny config)`: `exportVideoWithMediabunny` 呼び出し時、`CanvasSource` に `framerate: 60`, `latencyMode: 'realtime'`, `fullCodecString: 'avc1.64002a'` が渡されること（`latencyMode` 未指定時のデフォルトも `'realtime'`）。
    - `case 2 (Pause boundary frame)`: 移動 100ms + ポーズ 200ms の 2 スライド（`fps: 10`, `totalFrames: 3`）で、静止初回フレーム（`frameIdx = 1`）は描画され、連続静止フレーム（`frameIdx = 2`）のみスキップされること。
    - `case 3 (Worker bitmap isolation on fallback)`: `createImageBitmap` がクローンを返す環境で Worker が `ERROR` を返した場合、Worker へはクローンが転送され、フォールバック先の `exportVideoDirect`（Mediabunny）には元の未転送 `ImageBitmap` が無傷で渡り、MP4 `Blob` を正常返却すること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/__tests__/video-export-engine.test.ts`

### Phase 5: tactical-video-exporter.test.ts の fullCodecString / realtime 貫通テスト追加
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/__tests__/tactical-video-exporter.test.ts` (exportMultiSlideVideo pipeline, L427-L635)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/tactical-video-exporter.ts`
  - `src/features/tactical-unified/panels/export/ios-export-presets.ts`
- **Contract**:
  - `IOS_PRESET_24MBPS` / `IOS_PRESET_14MBPS` の `latencyMode === 'realtime'` 契約と、`exportMultiSlideMp4Video` の `fullCodecString` / `fps` / `latencyMode` が下流 `CanvasSource` まで欠落なく貫通することを検証する。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/tactical-video-exporter.test.ts`:
    - `case 1`: `IOS_PRESET_24MBPS` および `IOS_PRESET_14MBPS` の `latencyMode` が `'realtime'`、かつ `codec === 'avc1.64002a'` であること。
    - `case 2`: `exportMultiSlideMp4Video` に `fullCodecString: 'avc1.64002a'`, `latencyMode: 'realtime'`, `fps: 60`, `bitrate: 14_000_000` を渡したとき、`CanvasSource` が `{ codec: 'avc', fullCodecString: 'avc1.64002a', latencyMode: 'realtime', framerate: 60, bitrate: 14_000_000 }` を受け取って MP4 `Blob` を返すこと。
- **Verification**:
  - `bun run ai:check src/lib/tactical/__tests__/tactical-video-exporter.test.ts`
