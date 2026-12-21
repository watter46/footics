# TASK-222: Remotion × Google Colab 60fps 動画書き出しパイプライン MVP

- **Status**: `DONE`
- **Commit**: `feat(video-studio): add Remotion and Colab 60fps video pipeline MVP`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2, Phase 3 (parallel after Wave 1)
  - Wave 3: Phase 4 (sequential after Phase 2)
  - Wave 4: Phase 5 (sequential after Phase 4)
- **Negative Contracts**:
  - `rg(src): video-studio`
  - `rg(package.json): "remotion":`
  - `rg(video-studio/src): konva|react-konva|next/`
  - `rg(video-studio/src): interpolatePlayers|interpolateBallState`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **既存アプリ 0 行変更**: `src/**`, `extension/**`, `next.config.ts`, `wrangler.toml` は一切変更しない。ボード画面の Space 即再生・Konva 作図・静止画 PNG/ZIP 書き出し・Chrome 拡張・旧ブラウザ動画録画を完全無傷維持する。
  2. **完全パッケージ分離**: `video-studio/` は独自の `package.json` / `package-lock.json` / `tsconfig.json` / `remotion.config.ts` を持ち、ルート `package.json` の `workspaces`・`dependencies`・`devDependencies` には一切追加しない。
  3. **車輪の再発明禁止（純粋層無改変再利用）**: `@/*` 経由で既存 `src/lib/types/tactical/*` および `src/lib/tactical/*` を直接参照し、補間・尺計算・座標変換ロジックを複製しない。
  4. **2D 平面投影正規化**: MVP の背景ピッチは 2D フラット SVG であるため、`compileSceneGraph` 呼び出し直前に評価済みフレームの `slide.pitchTransform` を `undefined` へ正規化し、3D カメラ付き JSON でも白線と選手・ボールが 1px もズレないようにする。
  5. **Colab 単独動作保証**: ルート `node_modules` が存在しない Colab 環境でも `cd video-studio && npm ci` のみで動作するよう、Webpack (`remotion.config.ts`) および `video-studio/tsconfig.json` で `@` → `../src` と `video-studio/node_modules`（`zod`, `gsap`）の解決を明示する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`.strict()` スキーマと `phaseIndex` 併存**: `DomainTacticalProjectSchema` は `.strict()` のため、`resolveTacticalVideoMetadata` は先に `phaseIndex` を分離した上で残余オブジェクトを `DomainTacticalProjectSchema.parse()` へ渡す。`phaseIndex` が未指定・非整数・負数・範囲外の場合は `0` に丸める。
  2. **ピッチ外観反映**: `generatePitchSvg(phase.aspectRatio, { onlyMarkings: true, strokeColor: pitchAppearance.lineColor, strokeWidth: pitchAppearance.lineWidth, strokeOpacity: pitchAppearance.lineOpacity })` と背景色 `pitchAppearance.overlayColor` を組み合わせ、Footics 本体のピッチ見た目と一致させる。
  3. **テストランナー方針**: Colab での `npm ci` 軽量化のため `video-studio/` に Vitest は追加せず、Node 標準 `node:test` ＋ `node:assert/strict` を用いてローカルでは `bun test` で実行し、`@types/node` により `tsc --noEmit` も完全検証する。
  4. **Remotion バージョン固定**: `remotion` と `@remotion/cli` は必ず同一 exact バージョンでインストールし、CLI バージョン不整合エラーを防ぐ。
- **Consumers (同期更新対象)**:
  - ルート設定ファイルのみ: `package.json` (`scripts`), `tsconfig.json` (`exclude`), `biome.json` (`files.includes`), `.gitignore`, `.dependency-cruiser.cjs`

## 2. Implementation Phases

### Phase 1: ルート隔離・検証基盤の整備
- **Target Files**:
  - `[MODIFY]` `package.json` (scripts セクションのみ、L9-L36)
  - `[MODIFY]` `tsconfig.json` (exclude 配列、L35)
  - `[MODIFY]` `biome.json` (files.includes 配列、L3-L15)
  - `[MODIFY]` `.gitignore` (末尾追記、L100-L106)
- **Reference Files (Read-Only)**:
  - `AGENTS.md`
- **Contract**:
  - `package.json` の `scripts` に以下 2 件のみ追加（`dependencies`, `devDependencies`, `workspaces` は一切変更禁止）:
    - `"studio": "npm --prefix video-studio run studio"`
    - `"video:render": "npm --prefix video-studio run render --"`
  - `tsconfig.json` の `exclude` に `"video-studio"` を追加。
  - `biome.json` の `files.includes` に以下 4 件を追加（`package-lock.json`, `node_modules`, `out` は対象外）:
    - `"video-studio/src/**"`, `"video-studio/package.json"`, `"video-studio/tsconfig.json"`, `"video-studio/remotion.config.ts"`
  - `.gitignore` に `video-studio/node_modules/`, `video-studio/out/`, `video-studio/input/` を追加。
- **Concrete Test Cases**:
  - 既存 TypeScript 型チェック（`bun run typecheck:full`）がエラー 0 で通過すること。
- **Verification**:
  - `bun run ai:check package.json tsconfig.json biome.json && bun run typecheck:full`

### Phase 2: `video-studio/` 独立パッケージ基盤と依存インストール
- **Target Files**:
  - `[ADD]` `video-studio/package.json` (~35 lines)
  - `[ADD]` `video-studio/package-lock.json` (npm install で自動生成)
  - `[ADD]` `video-studio/tsconfig.json` (~30 lines)
  - `[ADD]` `video-studio/remotion.config.ts` (~25 lines)
- **Reference Files (Read-Only)**:
  - `package.json` (ルートの zod, gsap, react バージョン整合確認用)
  - `tsconfig.json`
- **Contract**:
  - `video-studio/package.json`:
    - `name: "footics-video-studio"`, `private: true`, `engines: { "node": ">=22.0.0" }`
    - `scripts`:
      - `"studio": "remotion studio src/index.ts --port 3001"`
      - `"render": "remotion render src/index.ts TacticalBoard"`
      - `"typecheck": "tsc --noEmit"`
    - `dependencies`: `remotion`, `@remotion/cli`（両者を完全同一 exact バージョンに揃える）, `react` (`^19.0.0`), `react-dom` (`^19.0.0`), `zod` (`^4.4.3`), `gsap` (`^3.15.0`)
    - `devDependencies`: `typescript` (`^5`), `@types/node` (`^22`), `@types/react` (`^19`), `@types/react-dom` (`^19`)
  - `video-studio/tsconfig.json`:
    - `strict: true`, `noEmit: true`, `jsx: "react-jsx"`, `moduleResolution: "bundler"`, `resolveJsonModule: true`, `skipLibCheck: true`
    - `paths`: `"@/*": ["../src/*"]`, `"zod": ["./node_modules/zod"]`, `"gsap": ["./node_modules/gsap"]`, `"gsap/*": ["./node_modules/gsap/*"]`
    - `include: ["src", "remotion.config.ts"]`, `exclude: ["node_modules", "out"]`
  - `video-studio/remotion.config.ts`:
    - `Config.setVideoImageFormat('jpeg')`, `Config.setOverwriteOutput(true)`
    - `Config.overrideWebpackConfig` で `resolve.alias['@'] = path.resolve(process.cwd(), '../src')` および `resolve.modules` の先頭に `path.resolve(process.cwd(), 'node_modules')` を追加する。
  - ファイル作成後、`cd video-studio && npm install` を実行し `video-studio/package-lock.json` を確定させる（`remotion` と `@remotion/cli` の解決バージョンが一致していること）。
- **Concrete Test Cases**:
  - `cd video-studio && npm install` が exit 0 で完了し、`video-studio/package-lock.json` が生成されること。
- **Verification**:
  - `bun run ai:check video-studio/package.json video-studio/tsconfig.json video-studio/remotion.config.ts`

### Phase 3: 依存境界ルールと Google Colab ノートブック
- **Target Files**:
  - `[MODIFY]` `.dependency-cruiser.cjs` (forbidden 配列へ 1 ルール追記、L3-L12)
  - `[ADD]` `colab/render_video.ipynb` (~180 lines, 有効な Jupyter Notebook v4 JSON)
- **Reference Files (Read-Only)**:
  - `.dependency-cruiser.cjs`
- **Contract**:
  - `.dependency-cruiser.cjs`:
    - `no-src-to-video-studio` ルール（`severity: 'error'`, `from: { path: '^src/' }`, `to: { path: '^video-studio/' }`）を追加。
  - `colab/render_video.ipynb`（4 セル最小構成、CPU / GPU 両対応、上から「すべて実行」で完結）:
    1. **Cell 1（設定 & Drive マウント）**: `drive.mount('/content/drive')`、`INPUT_FILENAME = 'sample-project.json'`、`DRIVE_BASE_DIR = '/content/drive/MyDrive/footics-render'`、`PHASE_INDEX = None`、`GITHUB_REPO = 'watter46/footics'`、`GITHUB_BRANCH = 'main'`。`input/` と `output/` ディレクトリを作成し、入力 JSON の存在確認（不在時は配置先パスを明示して停止）。
    2. **Cell 2（環境構築）**: Colab シークレット `GITHUB_PAT`（`google.colab.userdata.get('GITHUB_PAT')`）で `https://<PAT>@github.com/<GITHUB_REPO>.git` を `git clone`（既存時は `git pull`）、Node.js 22 未満なら NodeSource 22.x 導入、`cd video-studio && npm ci`、`npx remotion browser ensure`。
    3. **Cell 3（レンダリング実行）**: `PHASE_INDEX` 指定時は入力 JSON を読み込み `phaseIndex` を合成した一時 JSON（`/tmp/footics-render-props.json`）を書き出し、未指定時は入力 JSON パスをそのまま使用。`npx remotion render src/index.ts TacticalBoard "<output_mp4>" --props="<props_path>" --codec=h264 --pixel-format=yuv420p` を実行し、`footics-render/output/<stem>.mp4` へ保存。
    4. **Cell 4（簡易チェック）**: `ffprobe` で尺・解像度・FPS・コーデック・ピクセルフォーマットを表示し、`ffmpeg` で開始（0s）・中間（50%）・終端（終端直前）の 3 フレームを抽出して `IPython.display.Image` で表示。
- **Concrete Test Cases**:
  - `colab/render_video.ipynb` が有効な JSON（`nbformat === 4`, `cells.length >= 4`）としてパースでき、4 セル分のコードを含むこと。
  - `./node_modules/.bin/depcruise --config .dependency-cruiser.cjs src/lib/tactical/compiler/compile-scene-graph.ts` がエラー 0 で通過すること。
- **Verification**:
  - `bun run ai:check .dependency-cruiser.cjs && ./node_modules/.bin/depcruise --config .dependency-cruiser.cjs src/lib/tactical/compiler/compile-scene-graph.ts`

### Phase 4: 純粋動画アダプタ・サンプル JSON・単体テスト
- **Target Files**:
  - `[ADD]` `video-studio/src/tactical-video-adapter.ts` (~110 lines)
  - `[ADD]` `video-studio/src/sample-project.json` (~140 lines)
  - `[ADD]` `video-studio/src/__tests__/tactical-video-adapter.test.ts` (~160 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/types/tactical/branded.ts`
  - `src/lib/types/tactical/pitch-config.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
  - `src/lib/tactical/engine/timeline-evaluator.ts`
  - `src/lib/tactical/compiler/compile-scene-graph.ts`
  - `src/lib/tactical/compiler/scene-graph-dto.ts`
  - `src/lib/tactical/shared/pitch-geometry.ts`
  - `src/lib/tactical/shared/pitch-svg.ts`
  - `src/lib/tactical/export/video-crop-calc.ts`
- **Contract**:
  ```ts
  export type TacticalVideoProps = DomainTacticalProject & {
    readonly phaseIndex?: number;
  };
  export const VIDEO_FPS = 60 as const;

  export interface ResolvedVideoMetadata {
    readonly width: number;
    readonly height: number;
    readonly fps: typeof VIDEO_FPS;
    readonly durationInFrames: number;
    readonly phase: DomainTacticalPhase;
    readonly pitchAppearance: PitchAppearanceConfig;
  }

  export interface ResolvedVideoFrame {
    readonly sceneGraph: ResolvedSceneGraphDTO;
    readonly viewBox: string;
    readonly pitchSvg: string;
    readonly pitchBackgroundColor: string;
    readonly width: number;
    readonly height: number;
  }

  export function resolveTacticalVideoMetadata(rawProps: unknown): ResolvedVideoMetadata;
  export function resolveTacticalVideoFrame(
    phase: DomainTacticalPhase,
    frame: number,
    width: number,
    height: number,
    fps?: number,
    pitchAppearance?: PitchAppearanceConfig,
  ): ResolvedVideoFrame;
  ```
  - `resolveTacticalVideoMetadata(rawProps)`:
    1. 非オブジェクト入力は `DomainTacticalProjectSchema.parse(rawProps)` に委ねて ZodError を送出する。
    2. オブジェクトから `phaseIndex` のみ分離し、残余を `DomainTacticalProjectSchema.parse()` で検証する。
    3. `resolvedIdx`: 整数かつ `0 <= phaseIndex < project.phases.length` なら採用、それ以外は `0`。
    4. `PITCH_BOUNDARY_CONFIGS[phase.aspectRatio]` から `widthPx`, `heightPx` を解決。
    5. `durationMs = resolvePlaybackDurationMs(phase.slides)` ➔ `durationInFrames = Math.max(1, Math.ceil((durationMs / 1000) * VIDEO_FPS))`。
  - `resolveTacticalVideoFrame(phase, frame, width, height, fps = VIDEO_FPS, pitchAppearance = DEFAULT_PITCH_APPEARANCE)`:
    1. `timeMs = toMilliseconds((Math.max(0, frame) / fps) * 1000)` で `evaluateTimelineFrame(phase, timeMs)` を呼び出す。
    2. 評価結果の `slide.pitchTransform` を `undefined` に上書きした `normalizedFrame` を `compileSceneGraph(normalizedFrame, null, { width, height })` に渡す（2D 正規化不変条件）。
    3. `viewBox`: `isBoundaryCropActive(phase.boundaryBox)` が `true` なら `${(box.x/100)*width} ${(box.y/100)*height} ${(box.width/100)*width} ${(box.height/100)*height}`、`false` なら `0 0 ${width} ${height}`。
    4. `pitchSvg`: `generatePitchSvg(phase.aspectRatio, { onlyMarkings: true, strokeColor: pitchAppearance.lineColor, strokeWidth: pitchAppearance.lineWidth, strokeOpacity: pitchAppearance.lineOpacity })`。
  - `video-studio/src/sample-project.json`:
    - `DomainTacticalProjectSchema.safeParse()` で `success: true` になる実データ。`4:5` アスペクト比・2 スライド以上（ホーム/アウェイ選手複数名＋ボール移動あり、`transitionDurationMs: 1000`, `pauseMs: 500`）。
- **Concrete Test Cases**:
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`（`node:test` ＋ `node:assert/strict`、内部 `vi.mock` 禁止・純粋関数 I/O テスト）:
    - `aspectRatio` 4 種 (`4:5`→`1080×1350`, `16:9`→`1920×1080`, `9:16`→`1080×1920`, `1:1`→`1080×1080`) すべて `fps: 60` で解決されること。
    - 2 スライド（`transitionDurationMs: 1000`, `pauseMs: 500`）で `resolvePlaybackDurationMs` に一致する `durationInFrames` が返ること。
    - `phaseIndex` 未指定・負数 (`-1`)・範囲外 (`99`) でクラッシュせず `phases[0]` にフォールバックし、有効値 (`1`) で `phases[1]` を選ぶこと。
    - `frame = 0` で Slide 0、中間フレームで補間中間座標、終端フレームで Slide 1 の選手・ボール座標になること。
    - `pitchTransform: { tilt: 45, zoom: 1.5, panX: 10, panY: 10 }` 付きスライドでも、未設定時とピクセル座標が完全一致すること（2D 正規化検証）。
    - `boundaryBox: { x: 10, y: 20, width: 80, height: 60, enabled: true }` 指定時、`viewBox` がクロップ後のピクセル矩形になること。
    - `area: 'bench'` の選手が `sceneGraph.billboardItems` に含まれないこと。
    - `sample-project.json` が `DomainTacticalProjectSchema.safeParse()` で `success: true` かつ 2 スライド以上持つこと。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-video-adapter.ts video-studio/src/sample-project.json video-studio/src/__tests__/tactical-video-adapter.test.ts && bun test video-studio/src/__tests__/tactical-video-adapter.test.ts && npm --prefix video-studio run typecheck`

### Phase 5: Remotion 描画コンポーネントと最小疎通検証
- **Target Files**:
  - `[ADD]` `video-studio/src/TacticalBoardComposition.tsx` (~130 lines)
  - `[ADD]` `video-studio/src/Root.tsx` (~40 lines)
  - `[ADD]` `video-studio/src/index.ts` (~10 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-video-adapter.ts`
  - `video-studio/src/sample-project.json`
  - `src/lib/tactical/shared/soccer-ball-svg.ts`
  - `src/lib/tactical/compiler/scene-graph-dto.ts`
- **Contract**:
  ```ts
  // video-studio/src/TacticalBoardComposition.tsx
  export function TacticalBoardComposition(props: TacticalVideoProps): React.JSX.Element;
  // video-studio/src/Root.tsx
  export function RemotionRoot(): React.JSX.Element;
  ```
  - `TacticalBoardComposition`:
    1. `useCurrentFrame()`, `useVideoConfig()`, `AbsoluteFill`（from `'remotion'`）を使用。
    2. `resolveTacticalVideoMetadata(props)` と `resolveTacticalVideoFrame(phase, frame, width, height, fps, pitchAppearance)` を呼び出して描画データを取得。
    3. ルート `<AbsoluteFill style={{ backgroundColor: resolved.pitchBackgroundColor }}>` 内に `<svg width={width} height={height} viewBox={resolved.viewBox} preserveAspectRatio="xMidYMid meet">`。
    4. ピッチ白線: `resolved.pitchSvg` を `data:image/svg+xml;utf8,${encodeURIComponent(...)}` の `<image x={0} y={0} width={width} height={height} />` として描画（`dangerouslySetInnerHTML` 禁止）。
    5. `resolved.sceneGraph.billboardItems` を描画（`!item.visible` はスキップ、`item.kind === 'text'` は MVP スコープ外のためスキップ）:
       - `player`: `translate(positionPx.x, positionPx.y)`・`opacity={item.opacity}` の `<g>` 内に、チームカラー円（`style.color`, `style.transparentBackground`, `style.strokeColor`, `style.strokeWidth`）、背番号（`insideContent === 'number' && shirtNo`）、下ラベル（`bottomLabel !== 'none'` 時に `name` または `shirtNo`）。
       - `ball`: `SOCCER_BALL_SVG` の data URI を `<image>` として中心 `(positionPx.x, positionPx.y)`・半径 `radiusPx`・`opacity` で描画。
  - `Root.tsx`:
    - `<Composition id="TacticalBoard" component={TacticalBoardComposition} calculateMetadata={...} defaultProps={sampleProject as unknown as TacticalVideoProps} width={1080} height={1350} fps={VIDEO_FPS} durationInFrames={90} />`
    - `calculateMetadata` は `resolveTacticalVideoMetadata(props)` の `{ width, height, fps, durationInFrames }` を返す。
  - `index.ts`:
    - `registerRoot(RemotionRoot)` を登録。
- **Concrete Test Cases**:
  - `npm --prefix video-studio run typecheck` がエラー 0 で通過すること。
  - `bun test video-studio/src/__tests__/tactical-video-adapter.test.ts` が全 PASS すること。
  - `cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project.json` で `TacticalBoard` コンポジションが Webpack バンドル含めエラーなく解決されること。
- **Verification**:
  - `bun run ai:check video-studio/src/TacticalBoardComposition.tsx video-studio/src/Root.tsx video-studio/src/index.ts && npm --prefix video-studio run typecheck && bun test video-studio/src/__tests__/tactical-video-adapter.test.ts && (cd video-studio && npx remotion compositions src/index.ts --props=src/sample-project.json)`
