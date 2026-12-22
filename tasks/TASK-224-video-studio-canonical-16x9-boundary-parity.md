# TASK-224: Video Studio 16:9 基準キャンバス統一・境界線トリミング一致・再生パリティ修正

- **Status**: `DONE`
- **Commit**: `fix(video-studio): align canonical 16:9 canvas, boundary crop, and playback parity`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2 (sequential after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src): TWO_K_BASE_DIMENSIONS|PITCH_BOUNDARY_CONFIGS`
  - `rg(video-studio/src): effectTimeMs:\s*timeMs`
  - `rg(video-studio/src): konva|react-konva|next/|dexie|@/lib/db`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **16:9 仮想キャンバス単一座標系（Footics 本体との完全パリティ）**: Footics 本体のボード画面・レイアウトプレビュー・エクスポートプレビューと同様、動画生成時の仮想キャンバス基準は常に **16:9**（`1080p: 1920×1080`、`2k: 2560×1440`）とする。`phase.aspectRatio` は仮想キャンバスの中央に内接描画するピッチの向き・比率のみを決定し、選手座標（`0..100`）および `boundaryBox`（`0..100`）は常に 16:9 仮想キャンバス基準で解釈する。
  2. **境界線 = 自由トリミング可能な描画範囲**: `boundaryBox` が無効（`enabled === false`）または全面（`x: 0, y: 0, width: 100, height: 100` ＝ デフォルト 16:9）のときは 16:9 全画面を出力する。プリセット（4:5 / 9:16 / 1:1）および自由ドラッグによる任意サイズで有効なときは、16:9 仮想キャンバスから該当矩形を切り抜いて出力する。
  3. **DB / ホスト依存ゼロ・単一描画エンジン維持**: `video-studio/src/**` は引き続き `renderTacticalPhaseFrameToCanvas` を単一エンジンとし、Konva / Next.js / Dexie への依存を混入させない。
  4. **新旧二重持ち・フォールバック禁止**: 旧 `TWO_K_BASE_DIMENSIONS` および `phase.aspectRatio` をキャンバス基準にしていた寸法分岐を完全削除し、`TacticalBoardComposition` の全フレーム固定 `pitchTransform` 上書き・`effectTimeMs` 上書きを撤去する。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **16:9 基準キャンバス＋自由トリミング解像度式（8px アライメント・現行プレビュー準拠）**:
     - `CANONICAL_BASE_DIMENSIONS`: `'1080p' -> { width: 1920, height: 1080 }`, `'2k' -> { width: 2560, height: 1440 }`。
     - `MAX_RENDER_BASE_EDGE = 8192`（極小トリミング時の Canvas 上限超過防止）。
     - `boundaryBox === null` 時: `width = renderBaseWidth = base.width`, `height = renderBaseHeight = base.height`。
     - `boundaryBox !== null` 時:
       - `cropW = (boundaryBox.width / 100) * base.width`、`cropH = (boundaryBox.height / 100) * base.height`、`cropAspect = cropW / Math.max(1, cropH)`。
       - 短辺目標 `shortTarget = base.height`（1080 / 1440）、長辺上限 `longCap = base.width`（1920 / 2560）で比率維持フィット:
         - `cropAspect >= 1`: `rawH = shortTarget`, `rawW = shortTarget * cropAspect`（`rawW > longCap` なら `rawW = longCap`, `rawH = longCap / cropAspect`）。
         - `cropAspect < 1`: `rawW = shortTarget`, `rawH = shortTarget / cropAspect`（`rawH > longCap` なら `rawH = longCap`, `rawW = longCap * cropAspect`）。
       - `width = snapTo8Px(rawW)`、`height = snapTo8Px(rawH)`（`Math.max(64, Math.round(v / 8) * 8)`）。
       - 内部描画キャンバス逆算: `rawBaseW = Math.round(width / Math.max(0.01, boundaryBox.width / 100))`, `rawBaseH = Math.round(height / Math.max(0.01, boundaryBox.height / 100))`。
       - `maxEdge = Math.max(rawBaseW, rawBaseH) > MAX_RENDER_BASE_EDGE` のときは `factor = MAX_RENDER_BASE_EDGE / maxEdge` で両辺を等倍縮小（`Math.max(64, Math.round(... * factor))`）し 16:9 比率を維持する。
     - 算出結果の代表値:
       - 16:9 全面/縮小 → `1920×1080`（2K: `2560×1440`）
       - 4:5 プリセット（`width: 45, height: 100`）→ `1080×1352`（2K: `1440×1800`）
       - 9:16 プリセット（`width: 31.64, height: 100`）→ `1080×1920`（2K: `1440×2560`）
       - 1:1 プリセット（`width: 56.25, height: 100`）→ `1080×1080`（2K: `1440×1440`）
       - 自由トリミング（`width: 60, height: 70`）→ `1648×1080`（2K: `2192×1440`）
  2. **フレームカメラ優先制御（スライド間補間の復元）**:
     - `resolveFramePitchTransformOverride(phase, fallbackPitchTransform)` を `tactical-video-adapter.ts` に追加する。
     - `hasActiveDirectorCameraTrack(phase.directorCamera)` が真、または `phase.slides.some((s) => s.pitchTransform !== undefined)` が真のときは `null` を返し、`renderTacticalPhaseFrameToCanvas` にディレクターカメラまたは `evaluated.slide.pitchTransform` のスライド間補間をそのまま評価させる。
     - 全スライドに `pitchTransform` が存在せずトップレベル `fallbackPitchTransform` のみ存在する場合に限り `fallbackPitchTransform` を返す。
  3. **エフェクト経過時間・アスペクト比の明示連携**:
     - `TacticalBoardComposition` から `effectTimeMs: timeMs` を削除し、`evaluateTimelineFrame` が算出するスライド内経過時間 `evaluated.timeInSlideMs` を使わせる。
     - `aspectRatio: meta.phase.aspectRatio` を `renderTacticalPhaseFrameToCanvas` へ明示渡しする。

- **Consumers (同期更新対象)**:
  - `video-studio/src/tactical-video-adapter.ts`
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`
  - `video-studio/src/TacticalBoardComposition.tsx`
  - `video-studio/src/Root.tsx`

## 2. Implementation Phases

### Phase 1: `tactical-video-adapter.ts` 16:9 基準統一・カメラ優先ヘルパー追加 ＆ 単体/描画パリティテスト
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-video-adapter.ts` (`resolveDimensions`, `resolveTacticalVideoMetadata`, L1-L217)
  - `[MODIFY]` `video-studio/src/__tests__/tactical-video-adapter.test.ts` (L1-L173)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/tactical-phase-frame-renderer.ts`
  - `src/lib/tactical/export/video-crop-calc.ts`
  - `src/lib/tactical/engine/director-camera.ts`
  - `src/lib/types/tactical/pitch-config.ts`
  - `video-studio/src/sample-project.json`
- **Contract**:
  ```ts
  export const CANONICAL_BASE_DIMENSIONS: Record<
    VideoExportResolution,
    { readonly width: number; readonly height: number }
  > = {
    '1080p': { width: 1920, height: 1080 },
    '2k': { width: 2560, height: 1440 },
  };

  export const MAX_RENDER_BASE_EDGE = 8192;

  export function resolveFramePitchTransformOverride(
    phase: DomainTacticalPhase,
    fallbackPitchTransform: PitchTransform | null,
  ): PitchTransform | null;

  export function resolveTacticalVideoMetadata(
    rawProps: unknown,
  ): ResolvedVideoMetadata;
  ```
  - 振る舞い仕様・境界条件:
    1. `TWO_K_BASE_DIMENSIONS` と `PITCH_BOUNDARY_CONFIGS` の import・参照を完全削除し、`resolveDimensions(resolution, boundaryBox)` を `CANONICAL_BASE_DIMENSIONS[resolution]` 基準の単一数式（Design Decisions #1）へ置換する。
    2. `resolveTacticalVideoMetadata` は Share 形式・`DomainTacticalProject` 形式のどちらでも `resolveDimensions(resolution, boundaryBox)` を呼び、`phase.aspectRatio` をキャンバス寸法の算出に使わない。
    3. `rawBox` の有効判定は従来どおり `rawBox && isBoundaryCropActive(rawBox) && rawBox.enabled !== false ? rawBox : null` とし、デフォルト 16:9（`0, 0, 100, 100`）や `enabled: false` のときは `boundaryBox: null`（16:9 全画面）とする。
    4. `resolveFramePitchTransformOverride` は Design Decisions #2 のルールどおり `null` または `fallbackPitchTransform` を返す。
- **Concrete Test Cases**:
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`（純粋関数 I/O ＋ Canvas 記録コンテキストによる描画パリティ検証・内部 `vi.mock` 禁止）:
    - 未切り抜き（デフォルト 16:9 境界線または `boundaryBox` 未指定）時、`aspectRatio` が `'4:5' | '16:9' | '9:16' | '1:1'` のいずれであっても `1080p` は `1920×1080`、`2k` は `2560×1440`、`renderBaseWidth === width`・`renderBaseHeight === height` になること。
    - `createXBoundaryBox('4:5')`, `'9:16'`, `'1:1'` および縮小 16:9（`x: 10, y: 10, width: 80, height: 80`）で、`1080p` がそれぞれ `1080×1352`, `1080×1920`, `1080×1080`, `1920×1080`、`2k` が `1440×1800`, `1440×2560`, `1440×1440`, `2560×1440` になり、かつ `renderBaseWidth / renderBaseHeight` が `16 / 9`（誤差 `< 0.02`）を維持すること。
    - 自由トリミング（`{ x: 20, y: 15, width: 60, height: 70, enabled: true }`）で `1080p` が `1648×1080`、`2k` が `2192×1440`（8px 揃え・切り抜き比率維持・`renderBase` 16:9 比率維持）になること。
    - 極小トリミング（`{ x: 45, y: 45, width: 10, height: 10, enabled: true }`）で `Math.max(renderBaseWidth, renderBaseHeight) <= 8192` にクランプされつつ `renderBaseWidth / renderBaseHeight` が `16 / 9`（誤差 `< 0.02`）を維持すること。
    - `enabled: false` のカスタム境界線（`x: 27.5, y: 0, width: 45, height: 100, enabled: false`）は未切り抜き扱い（`boundaryBox: null`, `1920×1080`）になること。
    - `sample-project.json`（`aspectRatio: '4:5'`, `boundaryBox.enabled: false`）が `1920×1080`・`60fps`・`renderBaseWidth: 1920`・`renderBaseHeight: 1080` に解決されること。
    - `resolveFramePitchTransformOverride` で ① 複数スライドのいずれかに `pitchTransform` がある場合は `null`、② `directorCamera` 有効時は `null`、③ スライド側に無くトップレベルのみある場合はトップレベルを返すこと。
    - **描画パリティ検証**: `aspectRatio: '4:5'`＋デフォルト 16:9 境界線＋左サイド配置選手（`x: 30, y: 50`）を `resolveTacticalVideoMetadata` の出力で `renderTacticalPhaseFrameToCanvas` に描画したとき、選手円描画（`arc`）の中心 X が `1920 * 0.30 = 576`（ピッチ左端 `528` の内側、中央寄せされない）で、Footics プレビュー（`baseWidth: 1920, baseHeight: 1080`）と完全一致すること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-video-adapter.ts video-studio/src/__tests__/tactical-video-adapter.test.ts && npm --prefix video-studio run typecheck`

### Phase 2: `TacticalBoardComposition.tsx` 再生パリティ修正 ＆ `Root.tsx` デフォルト寸法統一
- **Target Files**:
  - `[MODIFY]` `video-studio/src/TacticalBoardComposition.tsx` (`TacticalBoardComposition`, L1-L147)
  - `[MODIFY]` `video-studio/src/Root.tsx` (`RemotionRoot`, L1-L33)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-video-adapter.ts`
  - `src/lib/tactical/export/tactical-phase-frame-renderer.ts`
  - `src/features/tactical-unified/panels/export/use-export-preview-animation.ts`
- **Contract**:
  - `TacticalBoardComposition.tsx`:
    1. `hasActiveDirectorCameraTrack` の直接 import を削除し、`./tactical-video-adapter` から `resolveFramePitchTransformOverride` を import する。
    2. `renderTacticalPhaseFrameToCanvas` 呼び出しに `aspectRatio: meta.phase.aspectRatio` を明示的に渡す。
    3. `pitchTransform` には `resolveFramePitchTransformOverride(meta.phase, meta.pitchTransform)` を渡し、スライド間カメラ補間およびディレクターカメラを妨げない。
    4. `effectTimeMs: timeMs` を削除し、`applyEffects: true` のみ渡すことでスライド内経過時間（`evaluated.timeInSlideMs`）をプレビューと一致させる。
  - `Root.tsx`:
    1. `Composition` のフォールバック `width` / `height` を 16:9 基準の `width={1920}` / `height={1080}` に更新する（`calculateMetadata` は引き続き `meta.width / height / fps / durationInFrames` を返す）。
- **Concrete Test Cases**:
  - `npm --prefix video-studio run typecheck` がエラー 0 で通ること。
  - `cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project.json` が `TacticalBoard` コンポジションを `1920x1080`, `60fps` で解決すること。
- **Verification**:
  - `bun run ai:check video-studio/src/TacticalBoardComposition.tsx video-studio/src/Root.tsx && npm --prefix video-studio run typecheck && (cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project.json)`
