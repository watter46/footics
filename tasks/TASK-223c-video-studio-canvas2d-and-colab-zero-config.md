# TASK-223c: Video Studio Canvas2D 単一エンジン化 ＆ Colab ゼロ設定ランナー化

- **Status**: `DONE`
- **Commit**: `feat(video-studio): unify Canvas2D frame rendering and zero-config Colab runner`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 4 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src): konva|react-konva|next/|dexie|@/lib/db`
  - `rg(video-studio/src): <svg|renderPlayer|renderBall`
  - `rg(video-studio/src): pitchTransform:\s*undefined`
  - `rg(colab/render_video.ipynb): PHASE_INDEX|QUALITY`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **描画単一エンジン（プレビュー＝PNG＝動画 100% パリティ）**: `video-studio/` 内に戦術要素の独自描画・SVG 簡易描画を一切置かず、`<canvas>` から本体正本の `renderTacticalPhaseFrameToCanvas` を直接呼び出す。
  2. **DB / ホスト依存ゼロ**: `video-studio/src/**` の推移的 import に Dexie (`@/lib/db/*`), Konva, Zustand, Next.js を一切混入させない。
  3. **パッケージ完全分離**: `@remotion/google-fonts` は `video-studio/package.json` のみに追加し、ルート `package.json` は一切変更しない。
  4. **Footics 側 SSOT**: 解像度・FPS・出力タイトル・対象フェーズは JSON ペイロード内を唯一正本とし、Colab ノートブック側に画質やフェーズ番号の上書き変数を残さない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **解像度＆ネイティブ高精細描画式（拡大ボケ・余白ゼロ）**:
     - `1080p` 基準サイズ: `PITCH_BOUNDARY_CONFIGS[aspectRatio]` の `(width, height)`（`4:5`→`1080×1350`, `16:9`→`1920×1080`, `9:16`→`1080×1920`, `1:1`→`1080×1080`）。
     - `2k` 基準サイズテーブル: `4:5`→`1440×1800`, `16:9`→`2560×1440`, `9:16`→`1440×2560`, `1:1`→`1440×1440`。
     - 境界線クロップ無効時（`!isBoundaryCropActive(boundaryBox)`）: `width = renderBaseWidth = targetW`, `height = renderBaseHeight = targetH`。
     - 境界線クロップ有効時（`box.x/y/width/height` は `0..100`）:
       - `cropW = (box.width / 100) * targetW`, `cropH = (box.height / 100) * targetH`, `cropAspect = cropW / cropH`。
       - 長辺をターゲット長辺 `Math.max(targetW, targetH)` に合わせて算出（`cropAspect >= 1` なら `rawW = longEdge, rawH = longEdge / cropAspect`、縦長なら `rawH = longEdge, rawW = longEdge * cropAspect`）し、8px 境界へ丸める（`Math.max(64, Math.round(v / 8) * 8)`）。
       - ネイティブ逆算: `renderBaseWidth = Math.round(width / (box.width / 100))`, `renderBaseHeight = Math.round(height / (box.height / 100))`。
  2. **総尺（フレーム数）式**:
     - `durationMs = calculateUnifiedTotalDuration(phase.slides, phase.directorCamera)`。
     - `durationInFrames = Math.max(1, Math.ceil((durationMs / 1000) * fps))`。
  3. **3D カメラ演出の優先制御**:
     - `TacticalBoardComposition` では `renderTacticalPhaseFrameToCanvas` の `pitchTransform` に `hasActiveDirectorCameraTrack(meta.phase.directorCamera) ? null : meta.pitchTransform` を渡す（`directorPitchTransform` が静止 `pitchTransform` で上書きされるのを防止し、かつ `pitchTransform: undefined` を書かない）。
  4. **アセット待機（`delayRender` / `continueRender`）**:
     - マウント時に 1 回だけ `delayRender` を取得し、`@remotion/google-fonts/NotoSansJP` の `loadFont().waitUntilDone()`、全 `meta.photos`（DataURL ➔ `HTMLImageElement`）、およびマーブル質感使用時のみ `staticFile('assets/pitch-marble-texture.jpg')` のロード完了後に `continueRender` を呼ぶ。エラー時は `cancelRender(err)` を呼ぶ。
- **Consumers (同期更新対象)**:
  - `video-studio/package.json`
  - `video-studio/package-lock.json`
  - `video-studio/remotion.config.ts`
  - `video-studio/src/tactical-video-adapter.ts`
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`
  - `video-studio/src/TacticalBoardComposition.tsx`
  - `video-studio/src/Root.tsx`
  - `colab/render_video.ipynb`

## 2. Implementation Phases

### Phase 1: `video-studio/` 依存追加（Google Fonts）＆ Public Dir 設定
- **Target Files**:
  - `[MODIFY]` `video-studio/package.json` (dependencies)
  - `[MODIFY]` `video-studio/package-lock.json` (lockfile sync)
  - `[MODIFY]` `video-studio/remotion.config.ts` (L1-L25)
- **Reference Files (Read-Only)**:
  - `public/assets/pitch-marble-texture.jpg`
- **Contract**:
  - `video-studio/package.json` の `dependencies` に `@remotion/google-fonts`（`remotion` と同一バージョン系 `4.0.551` 互換）を追加し、`npm --prefix video-studio install` で `video-studio/package-lock.json` を更新する（ルート `package.json` / `bun.lock` は触らない）。
  - `video-studio/remotion.config.ts` に `Config.setPublicDir(path.resolve(process.cwd(), '../public'));` を追加し、`staticFile('assets/pitch-marble-texture.jpg')` でルート `public/assets/pitch-marble-texture.jpg` を複製なし参照できるようにする。
- **Concrete Test Cases**:
  - `npm --prefix video-studio run typecheck` がエラー 0 で通ること。
- **Verification**:
  - `npm --prefix video-studio run typecheck`

### Phase 2: `tactical-video-adapter.ts` 刷新（両形式正規化・解像度・総尺）＆ 単体テスト
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-video-adapter.ts` (L1-L130)
  - `[MODIFY]` `video-studio/src/__tests__/tactical-video-adapter.test.ts` (L1-L263)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
  - `src/lib/tactical/engine/director-camera.ts`
  - `src/lib/tactical/shared/pitch-geometry.ts`
  - `src/lib/tactical/export/video-crop-calc.ts`
  - `video-studio/src/sample-project.json`
- **Contract**:
  ```ts
  export type TacticalVideoProps =
    | TacticalExportSharePayload
    | (DomainTacticalProject & { readonly phaseIndex?: number });

  export const VIDEO_FPS = 60 as const;

  export interface ResolvedVideoMetadata {
    readonly width: number;
    readonly height: number;
    readonly renderBaseWidth: number;
    readonly renderBaseHeight: number;
    readonly fps: 30 | 60;
    readonly durationInFrames: number;
    readonly phase: DomainTacticalPhase;
    readonly boundaryBox: BoundaryBox | null;
    readonly pitchTransform: PitchTransform | null;
    readonly pitchAppearance: PitchAppearanceConfig;
    readonly screenBackground: ScreenBackgroundConfig | null;
    readonly photos: Record<string, string>;
    readonly teamVisibility: 'both' | 'home' | 'away';
    readonly resolution: VideoExportResolution;
  }

  export function resolveTacticalVideoMetadata(
    rawProps: unknown,
  ): ResolvedVideoMetadata;
  ```
  - 振る舞い仕様・境界条件:
    1. 旧 `resolveTacticalVideoFrame`・`ResolvedVideoFrame`・`generatePitchSvg` 依存を完全削除する（SVG パイプライン廃止）。
    2. 入力判別: `rawProps` がオブジェクトかつ `Array.isArray(rawProps.scenes)` なら **Studio/Share ペイロード形式** として `TacticalExportSharePayloadSchema.parse(rawProps)` ➔ `sharePayloadToNormalizedProject(payload)` で正規化する。それ以外は **DomainTacticalProject 形式** として `DomainTacticalProjectSchema.parse(rawProps)` で解決し、`resolution: '1080p'`, `fps: 60`, `photos: {}`, `teamVisibility: 'both'` を補完する。
    3. `boundaryBox` は `isBoundaryCropActive(phase.boundaryBox) && phase.boundaryBox.enabled !== false ? phase.boundaryBox : null` で確定し、Design Decisions の具体式どおり `(width, height, renderBaseWidth, renderBaseHeight)` を算出する。
    4. `pitchTransform` は Share 形式では `payload.pitchTransform ?? null`、Project 形式では `null` とし、`phase.slides` 内の `pitchTransform` を潰さない。
    5. `durationInFrames = Math.max(1, Math.ceil((calculateUnifiedTotalDuration(phase.slides, phase.directorCamera) / 1000) * fps))`。
- **Concrete Test Cases**:
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`（純粋関数 I/O テスト・モックなし）:
    - Studio/Share ペイロード（`scenes`, `photos`, `resolution: '2k'`, `teamVisibility: 'home'`, `directorCamera`, `pitchTransform`）正規化で `4:5`→`1440×1800`, `60fps`, `photos`, `teamVisibility: 'home'`, `pitchTransform` が欠落なく保持されること。
    - 全 4 アスペクト比（`4:5`, `16:9`, `9:16`, `1:1`）の `1080p` / `2k` 解像度テーブルが一致すること。
    - 既存 `sample-project.json`（`DomainTacticalProject` 形式）が後方互換で解決され `1080×1350`・`60fps` になること。
    - `boundaryBox: { x: 10, y: 10, width: 50, height: 50, enabled: true }` 有効時、`width/height` が 8px 境界に揃い、`renderBaseWidth === Math.round(width / 0.5)`・`renderBaseHeight === Math.round(height / 0.5)` となること。
    - `directorCamera` の総尺がスライド尺より長い場合、`calculateUnifiedTotalDuration` と一致する `durationInFrames` になること。
    - `phase.slides[0].pitchTransform` が `undefined` へ潰されずそのまま維持されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-video-adapter.ts video-studio/src/__tests__/tactical-video-adapter.test.ts && npm --prefix video-studio run typecheck`

### Phase 3: `TacticalBoardComposition.tsx` Canvas2D 単一エンジン化 ＆ `Root.tsx` 同期
- **Target Files**:
  - `[MODIFY]` `video-studio/src/TacticalBoardComposition.tsx` (L1-L127)
  - `[MODIFY]` `video-studio/src/Root.tsx` (L1-L32)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-video-adapter.ts`
  - `src/lib/tactical/export/tactical-phase-frame-renderer.ts`
  - `src/lib/tactical/engine/director-camera.ts`
- **Contract**:
  - `TacticalBoardComposition.tsx`:
    1. 旧 SVG 描画（`renderPlayer`, `renderBall`, `<svg>`, `SOCCER_BALL_SVG` import）を完全削除する。
    2. `useMemo` で `resolveTacticalVideoMetadata(props)` を解決し、`useCurrentFrame()` から `timeMs = (frame / meta.fps) * 1000` を算出する。
    3. `useEffect`（アセット依存が変わった時のみ）で `delayRender('Loading tactical board assets')` を発行し、以下を並列待機する：
       - `@remotion/google-fonts/NotoSansJP` の `loadFont('normal', { weights: ['400', '700'], subsets: ['japanese', 'latin'] }).waitUntilDone()`
       - `meta.photos` の全エントリ（`new Image()` + `onload`/`onerror`、1枚失敗しても全体は継続し成功分を格納）
       - マーブル判定（`meta.pitchAppearance.pitchBackgroundType === 'marble'` または `texture === 'marble'`）が真のときのみ `staticFile('assets/pitch-marble-texture.jpg')` を `new Image()` でロード
       完了後に state 更新 ➔ `continueRender(handle)`（例外時は `cancelRender(err)`）。
    4. `useLayoutEffect` で `assetsReady` かつ `canvasRef.current` の 2D context 取得時に `renderTacticalPhaseFrameToCanvas` を同期実行する（`baseWidth: meta.renderBaseWidth`, `baseHeight: meta.renderBaseHeight`, `boundaryBox: meta.boundaryBox`, `playerPhotos`, `marbleTexture`, `pitchAppearance`, `screenBackground`, `teamVisibility`, `pitchTransform: hasActiveDirectorCameraTrack(meta.phase.directorCamera) ? null : meta.pitchTransform`, `directorCamera: meta.phase.directorCamera ?? null`, `applyEffects: true`, `effectTimeMs: timeMs`）。
    5. JSX は `<canvas ref={canvasRef} width={meta.width} height={meta.height} style={{ width: meta.width, height: meta.height, display: 'block' }} />` のみを描画する。
  - `Root.tsx`:
    - `calculateMetadata` で `meta.width`, `meta.height`, `meta.fps`, `meta.durationInFrames` を返し、型整合を保つ。
- **Concrete Test Cases**:
  - `npm --prefix video-studio run typecheck` がエラー 0 で通ること。
  - `cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project.json` が `TacticalBoard` コンポジション（`1080x1350`, `60fps`）を DB/Konva/Next 依存エラーなく解決すること。
- **Verification**:
  - `npm --prefix video-studio run typecheck && (cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project.json)`

### Phase 4: `colab/render_video.ipynb` ゼロ設定ランナー化
- **Target Files**:
  - `[MODIFY]` `colab/render_video.ipynb` (L1-L181)
- **Reference Files (Read-Only)**:
  - `src/app/api/tactical-export/share/route.ts`
- **Contract**:
  - `PHASE_INDEX`・`QUALITY`・固定 `INPUT_FILENAME` を削除し、Footics 側 JSON をそのまま `--props` 渡しするゼロ設定ランナーへ刷新する：
    1. **Cell 1（入力ソース取得）**:
       - `INPUT_SOURCE = 'drive'`（`'drive'` | `'share'`）、`DRIVE_BASE_DIR = '/content/drive/MyDrive/footics-render'`、`FOOTICS_BASE_URL = ''`（`'share'` モード時のみ利用）、`SHARE_ID = ''`（空なら最新1件自動取得）。
       - `'drive'` モード: `input_dir` 配下の `*.json` から更新日時（`stat().st_mtime`）最新の 1 件を自動選択。見つからなければ明確な案内付き `FileNotFoundError`。
       - `'share'` モード: `SHARE_ID` 未指定なら `GET {FOOTICS_BASE_URL}/api/tactical-export/share` の `items[0]['shareId']` を自動取得し、`GET {FOOTICS_BASE_URL}/api/tactical-export/share?id={share_id}` の `data` を `/tmp/footics-share-input.json` へ保存。
       - 読み込んだ JSON の `title`（空なら入力ファイル stem）を安全なファイル名へサニタイズし、`output_mp4 = output_dir / f'{safe_title}.mp4'` を決定。
    2. **Cell 2（環境構築）**: repo clone/pull、Node.js 22 導入、`npm ci`、`npx remotion browser ensure`（自作 `apt-get install fonts-noto-cjk` は不要）。
    3. **Cell 3（レンダリング）**: 取得した JSON を改変せずそのまま `--props={props_path}` で `npx remotion render src/index.ts TacticalBoard {output_mp4} --codec=h264 --pixel-format=yuv420p` を実行。
    4. **Cell 4（簡易確認＆DL）**: `ffprobe` 結果と start/mid/end 3 フレーム表示＋ `output_mp4` パス出力。
- **Concrete Test Cases**:
  - `colab/render_video.ipynb` が妥当な JSON（nbformat 4）であり、`PHASE_INDEX` / `QUALITY` を含まないこと。
- **Verification**:
  - `python3 -m json.tool colab/render_video.ipynb > /dev/null`
