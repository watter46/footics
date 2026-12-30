# TASK-239b: 旧 2D 動画削除・既存型/テスト全修復・Vitest/TSC 検証ゲート開通

- **Status**: `DONE`
- **Commit**: `fix(video-studio): drop legacy 2d composition, repair type/test drift, and enable vitest/tsc gates`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4 (sequential after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `absent: video-studio/src/TacticalBoardComposition.tsx`
  - `absent: video-studio/src/sample-project.json`
  - `rg(video-studio/src): TacticalBoardComposition`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **`syntax` 外部契約パスの維持**: `video-studio/` フォルダ名、`video-studio/src/tactical-25d/projection.ts`、`video-studio/src/tactical-25d/ai-director/*-cli.ts` 4 本、および Remotion Composition ID (`TacticalBoard`, `TacticalBoard25DPreview`) を維持する。
  2. **Web エクスポート画面の無影響**: `src/lib/tactical/export/share-payload.ts` および `src/features/tactical-unified/panels/export/**` を変更しない。
  3. **内部モック禁止**: テスト修復時に内部モジュールへの `vi.mock` を追加せず、実データ構造・純粋関数 I/O で修復する。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **旧 2D 動画の完全削除**: `video-studio/src/TacticalBoardComposition.tsx` と `video-studio/src/sample-project.json` を削除し、`Root.tsx` は `TacticalBoard` / `TacticalBoard25DPreview` の両 Composition で `TacticalBoard25DComposition` と `sampleProject25d` を使用する。`as unknown as TacticalVideoProps` キャストは型安全な変数定義へ置換して解消する。
  2. **プロダクション実バグ 3 件の確定修正**:
     - `ProjectedOverlay25D.tsx`: `areaZoneCenters` が `ResolvedAreaZone25D` に存在しない `zone.x/y/width/height` を参照しているバグを、`zone.cx`, `zone.cy`, `zone.rx`, `zone.ry`（中心 `{ x: zone.cx, y: zone.cy }`、X 端 `{ x: zone.cx + zone.rx, y: zone.cy }`、Y 端 `{ x: zone.cx, y: zone.cy + zone.ry }`）へ修正する。
     - `timeline-25d.ts`: `evaluateBallPitchPointAt` の引数 `aspectRatio: number` を `aspectRatio: AspectRatio` へ修正する。
     - `apply-and-validate.ts`: `sourceScene?.ball` の `trajectory` 参照に安全なランタイム型ガードを追加し、`labeledPlayerIds` 代入時は `[...entry.labeledPlayerIds]` でミュータブル配列へ変換する。
  3. **検証ゲート全面開通**: `vitest.config.ts` で `video-studio/**/*.{test,spec}.{ts,tsx}` を編入し、`remotion` / `@remotion/*` を `video-studio/node_modules/` へ alias 解決する。`type-check-scoped.ts`・`check-worker.ts`・`preflight.ts` へ `video-studio/` を編入する。

- **Consumers (同期更新対象)**:
  - `video-studio/src/Root.tsx`
  - `video-studio/src/tactical-video-adapter.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `vitest.config.ts`
  - `scripts/verify/type-check-scoped.ts`
  - `.agents/scripts/check-worker.ts`
  - `.agents/scripts/preflight.ts`
  - `.agents/guardrails-baseline.json`

## 2. Implementation Phases

### Phase 1: 旧 2D コンポジション削除・アダプタ 2.5D 統一・ベースライン掃除
- **Target Files**:
  - `[DELETE]` `video-studio/src/TacticalBoardComposition.tsx`
  - `[DELETE]` `video-studio/src/sample-project.json`
  - `[MODIFY]` `video-studio/src/Root.tsx` (RemotionRoot L1-L62)
  - `[MODIFY]` `video-studio/src/tactical-video-adapter.ts` (resolveVideoPreset, resolveDimensionsForMode)
  - `[MODIFY]` `video-studio/src/__tests__/tactical-video-adapter.test.ts` (resolveTacticalVideoMetadata)
  - `[MODIFY]` `.agents/guardrails-baseline.json` (explicitAny, pascalCaseComponents)
- **Reference Files (Read-Only)**:
  - `video-studio/src/sample-project-25d.json`
- **Contract**:
  - `Root.tsx`: `TacticalBoardComposition` と `sample-project.json` の import を削除。`TacticalBoard` / `TacticalBoard25DPreview` ともに `TacticalBoard25DComposition` と `sampleProject25d` を使用し、`as unknown as` を使わず `TacticalExportSharePayloadSchema.parse(sampleProject25d)` または型互換オブジェクトで `defaultProps` を渡す。
  - `tactical-video-adapter.ts`: `resolveVideoPreset` の既定 `renderMode` を `'tactical_25d'` とし、2.5D ネイティブ寸法解決（`TACTICAL_25D_NATIVE_DIMENSIONS`）とカスタム `boundaryBox` クロップの両方を維持する。
  - `tactical-video-adapter.test.ts`: 削除された `sample-project.json` / 旧 2D 既定値テストを現行 2.5D 仕様（`showCornerLogo`, `showPitchWatermark`, ネイティブ寸法、カスタムクロップ、8px スナップ）へ更新する。
  - `.agents/guardrails-baseline.json`: `video-studio/src/Root.tsx` を `explicitAny` から削除し、`video-studio/src/TacticalBoardComposition.tsx` を `pascalCaseComponents` から削除する。
- **Concrete Test Cases**:
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`:
    - Share Payload 未指定時の既定 `renderMode` が `'tactical_25d'`、`brand` が `showCornerLogo: true, showPitchWatermark: false` であること。
    - 全アスペクト比・解像度でネイティブ 2.5D 寸法およびカスタム `boundaryBox` クロップ寸法が一致すること。
- **Verification**:
  - `bun run ai:check video-studio/src/Root.tsx video-studio/src/tactical-video-adapter.ts video-studio/src/__tests__/tactical-video-adapter.test.ts .agents/guardrails-baseline.json`
  - `bun test video-studio/src/__tests__/tactical-video-adapter.test.ts`

### Phase 2: プロダクション実バグ 3 ファイルの型・座標修正
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx` (areaZoneCenters L185-L210)
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (evaluateBallPitchPointAt L253-L275)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (convertArrowPatch L250-L265, applyAndValidateAi25DPatch L995-L1020)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  - `ProjectedOverlay25D.tsx`: `areaZoneCenters` 内で `zone.x/y/width/height` を廃止し、`ResolvedAreaZone25D` の実プロパティ `zone.cx`, `zone.cy`, `zone.rx`, `zone.ry` で中心と半径端点を投影する。
  - `timeline-25d.ts`: `evaluateBallPitchPointAt` の第 4 引数型を `aspectRatio: AspectRatio`（`DomainTacticalPhase['aspectRatio']`）へ修正する。
  - `apply-and-validate.ts`:
    1. `sourceScene?.ball` の `trajectory.lofted` 参照は `typeof ball === 'object' && ball !== null && 'trajectory' in ball` 等の安全ガードで `unknown` からナローイングする。
    2. `mergedEntry` 構築時の `labeledPlayerIds` は `[...entry.labeledPlayerIds]` で配列コピーして `Tactical25DBeatDisplayOverride` と型一致させる。
- **Concrete Test Cases**:
  - `./video-studio/node_modules/.bin/tsc --noEmit --pretty false -p video-studio/tsconfig.json` でプロダクションファイル（`__tests__` 除く）の型エラーが 0 件であること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ProjectedOverlay25D.tsx video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`

### Phase 3: テストフィクスチャ・型ドリフト修復 A（4 テストファイル）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projection.test.ts` (case 8 L275-L295)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx` (ResolvedCallout25D fixture)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx` (DomainSlide fixture)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx` (DomainSlide and Evaluate25DFrameParams fixtures)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
- **Contract**:
  - 4 ファイルのテストフィクスチャを現行の `DomainSlide`（必須配列 `arrows: []`, `zones: []`, `texts: []` 等）・`Evaluate25DFrameParams`・`ResolvedCallout25D`・`ResolvedVideoBrandMark` に完全整合させる（`as any` / `@ts-ignore` 禁止）。
  - `projection.test.ts` case 8 の浮動小数点比較（`1350 * 0.70`）は `toBeCloseTo(945, 5)` を使用する。
- **Concrete Test Cases**:
  - 4 ファイルすべてが TypeScript 型エラー 0 件かつ全テストケース PASS すること。
- **Verification**:
  - `bun test video-studio/src/tactical-25d/__tests__/projection.test.ts video-studio/src/tactical-25d/__tests__/callout-and-progress-25d.test.tsx video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx video-studio/src/tactical-25d/__tests__/pitch-surface-25d.test.tsx`

### Phase 4: テストフィクスチャ・型ドリフト修復 B（大型テスト 2 ファイル）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
- **Contract**:
  - `timeline-25d.test.ts`: テストフィクスチャの `DomainSlide`・`PitchPlayer`（`focus` 必須項目等）・`DomainTextAnnotation`（`content`）・`Tactical25DBeatDisplayOverride`（ミュータブル `labeledPlayerIds`）を現行スキーマへ整合させ、全ケースの型エラー 0 件・全件 PASS を達成する。
  - `projected-overlay-25d.test.tsx`: `Evaluated25DFrame`・`PitchLayout25D` フィクスチャと現行 `ProjectedOverlay25D` の SVG 描画・楕円境界リーダー端点仕様へ整合させ、全件 PASS を達成する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts` および `projected-overlay-25d.test.tsx` の全テストが PASS し、`./video-studio/node_modules/.bin/tsc --noEmit --pretty false -p video-studio/tsconfig.json` が exit code 0 で通過すること。
- **Verification**:
  - `bun test video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts video-studio/src/tactical-25d/__tests__/projected-overlay-25d.test.tsx`

### Phase 5: Vitest・Scoped TSC・Worker/Preflight 検証ゲートの全面開通
- **Target Files**:
  - `[MODIFY]` `vitest.config.ts` (test.include, test.alias)
  - `[MODIFY]` `scripts/verify/type-check-scoped.ts` (runScopedTypeCheck, checkVideoStudio)
  - `[MODIFY]` `.agents/scripts/check-worker.ts` (tsCheckTargets, vitestFiles)
  - `[MODIFY]` `.agents/scripts/preflight.ts` (TSC_ROOT_RE, VITEST_ROOT_RE)
- **Reference Files (Read-Only)**:
  - `video-studio/tsconfig.json`
- **Contract**:
  - `vitest.config.ts`:
    1. `test.include` に `'video-studio/**/*.{test,spec}.{ts,tsx}'` を追加する。
    2. `test.alias` に `remotion` と `@remotion`（正規表現またはパス解決）を `path.resolve(__dirname, './video-studio/node_modules/remotion')` / `./video-studio/node_modules/@remotion` へマッピングし、ルート `vitest run` から `video-studio` 全テストが実行できる状態にする。
  - `scripts/verify/type-check-scoped.ts`:
    1. `videoStudioFiles = targetFiles.filter((f) => f.startsWith('video-studio/'))` を抽出し、`checkVideoStudio(videoStudioFiles)` で `./video-studio/node_modules/.bin/tsc --noEmit --pretty false -p video-studio/tsconfig.json` を実行する。
    2. `rootFiles` の旧残骸 `!f.startsWith('video-canvas/')` を削除し、`!f.startsWith('video-studio/')` で明示分離する。
  - `.agents/scripts/check-worker.ts`: `tsCheckTargets` と `vitestFiles` のプレフィックス正規表現を `/^(src|tests|extension|video-studio)\//` へ拡張する。
  - `.agents/scripts/preflight.ts`: `TSC_ROOT_RE` に `video-studio` を含め（`/^(src|tests|video-studio)\//`）、`VITEST_ROOT_RE` を `/^(src|tests|extension|video-studio)\//` へ拡張する。
- **Concrete Test Cases**:
  - `./node_modules/.bin/vitest run video-studio/` で全 15 テストファイルが全件 PASS すること。
  - `bun scripts/verify/type-check-scoped.ts --scoped-only video-studio/src/Root.tsx` が exit code 0 で通過すること。
  - `bun test ./.agents/scripts/__tests__/preflight.test.ts` が全件 PASS すること。
- **Verification**:
  - `bun run ai:check vitest.config.ts scripts/verify/type-check-scoped.ts .agents/scripts/check-worker.ts .agents/scripts/preflight.ts`
  - `./node_modules/.bin/vitest run video-studio/ --reporter=default --no-color`
