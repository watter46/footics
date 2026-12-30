# TASK-226a: 2.5D 戦術動画スキーマ最小拡張・ACL 6箇所透過・Video Adapter 拡張

- **Status**: `DONE`
- **Commit**: `feat(tactical): add 2.5D video preset schema, ACL passthrough, and video-studio adapter support`
- **Execution Waves**:
  - Wave 1: Phase 1 (schema foundation)
  - Wave 2: Phase 2 (ACL & share payload passthrough, sequential after Wave 1)
  - Wave 3: Phase 3 (ACL tests & video-studio adapter, sequential after Wave 2)
- **Negative Contracts**:
  - `rg(src/features/tactical-unified): videoPreset|overlayOverrides|autoSlideLabelCard`
  - `rg(video-studio/src): konva|react-konva|next/|dexie|@/lib/db`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **既存互換 100% 維持**: 新規追加フィールドはすべて `.optional()` とし、`videoPreset` 未指定の既存 `DomainTacticalProject` / `TacticalExportSharePayload`（`sample-project.json` 含む）は `renderMode: 'classic_2d'` かつ既存解像度・既存動作のまま無破壊で解決されること。
  2. **UI 非肥大化**: `src/features/tactical-unified/**` へオブジェクト別秒数・カメラ角度数値・グロー強度・ネオンカード詳細設定 UI を一切追加しないこと。
  3. **`.strict()` ＋ ACL ホワイトリスト完全透過**: `DomainSlideSchema` / `DomainTacticalPhaseSchema` / `DomainTacticalProjectSchema` の `.strict()` を維持し、ACL 6 箇所（`domain-entities`, `domain-hierarchy`, `zone-normalizer`, `slide-normalizer`, `legacy-project-translator`, `share-payload`）で新規フィールドがサイレント消失・Zod エラーにならないこと。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ACL ゾーン正規化の実在ファイル**: `normalizeZones()` は `src/lib/tactical/acl/zone-normalizer.ts` に存在する（`annotation-normalizers.ts` ではない）。
  2. **`videoPreset` 階層と優先順**: 仕様書 4.2 / 4.4 節に準拠し、`DomainTacticalProject.videoPreset`（既定）と `DomainTacticalPhase.videoPreset`（フェーズ別上書き）および `TacticalExportSharePayload.videoPreset`（Share 上書き）をすべて optional で保持する。Adapter の解決優先順は `payload.videoPreset ?? phase.videoPreset ?? project.videoPreset`。
  3. **2.5D 解像度解決（確定判断）**:
     - `renderMode === 'classic_2d'`: 既存 `resolveDimensions(resolution, boundaryBox)` のまま無変更。
     - `renderMode === 'tactical_25d'`: `boundaryBox` が明示有効（`isBoundaryCropActive(rawBox) && rawBox.enabled !== false`）なら既存 `resolveDimensions(resolution, boundaryBox)`（`snapTo8Px` 適用）を優先。無効または全画面なら 2.5D ネイティブ固定表を採用し `renderBaseWidth = width`, `renderBaseHeight = height` とする：
       - `'4:5'`: `1080p -> 1080×1350`, `2k -> 1440×1800`
       - `'9:16'`: `1080p -> 1080×1920`, `2k -> 1440×2560`
       - `'16:9'`: `1080p -> 1920×1080`, `2k -> 2560×1440`
       - `'1:1'`: `1080p -> 1080×1080`, `2k -> 1440×1440`
  4. **`Tactical25DOverlayOverridesSchema` 構造**: UI 非搭載の緊急上書きサイドカーとして `camera`, `lineGroups`, `calloutTimings`, `arrowTimings`, `zoneTimings` をすべて `.optional()`・`.strict()` で定義し、`TacticalExportSharePayloadSchema` へ `.optional()` で追加する。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/acl/zone-normalizer.ts`
  - `src/lib/tactical/acl/slide-normalizer.ts`
  - `src/lib/tactical/acl/legacy-project-translator.ts`
  - `src/lib/tactical/export/share-payload.ts`
  - `video-studio/src/tactical-video-adapter.ts`

## 2. Implementation Phases

### Phase 1: ドメインスキーマ最小拡張（エンティティ・階層定義）
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-entities.ts` (EllipseZoneSchema, L112-L120, L190-L212)
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (DomainSlideSchema, DomainTacticalPhaseSchema, DomainTacticalProjectSchema, L27-L98)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/index.ts`
  - `src/lib/types/tactical/branded.ts`
- **Contract**:
  ```ts
  // EllipseZoneSchema に追加: targetPlayerId: z.string().optional()
  export const DomainCalloutPhaseSchema = z.enum(['structure', 'trigger']);
  export const DomainCalloutSchema = z
    .object({
      id: z.string(),
      lines: z.array(z.string().min(1).max(60)).min(1).max(3),
      phase: DomainCalloutPhaseSchema.default('structure'),
      screenX: z.number().min(0.05).max(0.95).default(0.5),
      screenY: z.number().min(0.08).max(0.85).default(0.32),
      targetPlayerId: z.string().optional(),
      targetPitch: ScreenNormPointSchema.optional(),
      targetRing: z.boolean().default(false),
    })
    .strict();
  export type DomainCallout = Readonly<z.infer<typeof DomainCalloutSchema>>;
  ```
  ```ts
  // Video preset schemas (domain-hierarchy)
  export const VideoRenderModeSchema = z.enum(['classic_2d', 'tactical_25d']);
  export const VideoVisualThemeSchema = z.enum(['blue_charcoal_v2']);
  export const VideoCameraPresetSchema = z.enum([
    'auto_cinematic',
    'static_tilt',
    'director_track',
  ]);
  export const VideoBrandMarkSchema = z
    .object({
      prefix: z.string().max(24).default('wa'),
      rest: z.string().max(24).default('ta'),
      visible: z.boolean().default(true),
    })
    .strict();
  export const VideoRenderPresetConfigSchema = z
    .object({
      renderMode: VideoRenderModeSchema.default('classic_2d'),
      theme: VideoVisualThemeSchema.default('blue_charcoal_v2'),
      cameraPreset: VideoCameraPresetSchema.default('auto_cinematic'),
      brand: VideoBrandMarkSchema.optional(),
      autoSlideLabelCard: z.boolean().default(false),
    })
    .strict();
  export type VideoRenderPresetConfig = Readonly<
    z.infer<typeof VideoRenderPresetConfigSchema>
  >;
  ```
  ```ts
  // Sidecar overrides schemas (domain-hierarchy)
  export const Tactical25DCameraKeyframeOverrideSchema = z.object({
    timeSec: z.number().min(0), rotateX: z.number().min(0).max(75),
    rotateZ: z.number().min(-180).max(180), scale: z.number().min(0.4).max(2.5),
    tx: z.number().default(0), ty: z.number().default(0),
  }).strict();
  export type Tactical25DCameraKeyframeOverride = Readonly<
    z.infer<typeof Tactical25DCameraKeyframeOverrideSchema>
  >;
  export const Tactical25DTimingOverrideSchema = z.object({
    startSec: z.number().min(0), endSec: z.number().min(0),
    drawDurationSec: z.number().positive().optional(),
  }).strict();
  export const Tactical25DLineGroupOverrideSchema = z.object({
    id: z.string(), playerIds: z.array(z.string()).min(2),
    startSec: z.number().min(0), endSec: z.number().min(0),
  }).strict();
  export const Tactical25DOverlayOverridesSchema = z.object({
    camera: z.array(Tactical25DCameraKeyframeOverrideSchema).min(1).optional(),
    lineGroups: z.array(Tactical25DLineGroupOverrideSchema).optional(),
    calloutTimings: z.record(z.string(), Tactical25DTimingOverrideSchema).optional(),
    arrowTimings: z.record(z.string(), Tactical25DTimingOverrideSchema).optional(),
    zoneTimings: z.record(z.string(), Tactical25DTimingOverrideSchema).optional(),
  }).strict();
  export type Tactical25DOverlayOverrides = Readonly<
    z.infer<typeof Tactical25DOverlayOverridesSchema>
  >;
  ```
  - 振る舞い仕様・境界条件:
    1. `DomainSlideSchema` に `callouts: z.array(DomainCalloutSchema).optional()` を追加（`.strict()` 維持）。
    2. `DomainTacticalPhaseSchema` に `videoPreset: VideoRenderPresetConfigSchema.optional()` を追加（`.strict()` 維持）。
    3. `DomainTacticalProjectSchema` に `videoPreset: VideoRenderPresetConfigSchema.optional()` を追加（`.strict()` 維持）。
    4. バレル経由で全型が再エクスポートされることを確認。
- **Concrete Test Cases**:
  - 既存の `domain-schemas.test.ts` が無改修で全 PASS すること。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-entities.ts src/lib/types/tactical/domain-hierarchy.ts src/lib/tactical/__tests__/domain-schemas.test.ts`

### Phase 2: ACL 正規化 ＆ Share Payload 透過（4 ファイル）
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/acl/zone-normalizer.ts` (normalizeZones, L115-L143)
  - `[MODIFY]` `src/lib/tactical/acl/slide-normalizer.ts` (normalizeSlide, normalizePhases, L31-L209)
  - `[MODIFY]` `src/lib/tactical/acl/legacy-project-translator.ts` (normalizeTacticalProject, L67-L160)
  - `[MODIFY]` `src/lib/tactical/export/share-payload.ts` (TacticalExportSharePayloadSchema, sharePayloadToNormalizedProject, L55-L135)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/types/tactical/branded.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `zone-normalizer.ts`: `z.shapeType === 'ellipse'` のとき `typeof z.targetPlayerId === 'string' && z.targetPlayerId.length > 0 ? z.targetPlayerId : undefined` を保持する（`rect` / `polygon` には付与しない）。
    2. `slide-normalizer.ts`:
       - ヘルパー `normalizeCallouts(rawCallouts: unknown): DomainCallout[] | undefined` を追加。配列でないか有効要素 0 件なら `undefined` を返す。各要素は `id`（欠損時 `crypto.randomUUID()`）、`lines`（非空文字列 1〜3 行へトリム、0 件ならスキップ）、`phase`（`'structure' | 'trigger'`、既定 `'structure'`）、`screenX`（`[0.05, 0.95]` クランプ、既定 `0.5`）、`screenY`（`[0.08, 0.85]` クランプ、既定 `0.32`）、`targetPlayerId`（非空文字列なら保持）、`targetPitch`（`{ x, y }` が数値なら `toScreenNormPoint(x, y)` でクランプ・Branded 化）、`targetRing`（boolean、既定 `false`）を組み立てて `DomainCalloutSchema.safeParse` で確定する。
       - `normalizeSlide` の戻り値へ `callouts` を含める。
       - ヘルパー `normalizeVideoPreset(rawPreset: unknown): VideoRenderPresetConfig | undefined` を export し、`VideoRenderPresetConfigSchema.safeParse(rawPreset)` 成功時のみ `parsed.data` を返し、未指定・不正時は `undefined` を返す。
       - `normalizePhases` で `p.videoPreset` を `normalizeVideoPreset` に通してフェーズへ保持する。
    3. `legacy-project-translator.ts`: `normalizeTacticalProject` で `root.videoPreset` を `normalizeVideoPreset` に通して `normalizedProject.videoPreset` に保持し、`DomainTacticalProjectSchema.parse(normalizedProject)` を通過させる。
    4. `share-payload.ts`:
       - `TacticalExportSharePayloadSchema` に `videoPreset: VideoRenderPresetConfigSchema.optional()` と `overlayOverrides: Tactical25DOverlayOverridesSchema.optional()` を追加する。
       - `sharePayloadToNormalizedProject()` で `payload.videoPreset` を `rawProject.videoPreset` および `rawProject.phases[0].videoPreset` へ透過する。
- **Concrete Test Cases**:
  - 既存の `acl-translators.test.ts` と `share-payload.test.ts` が無改修で全 PASS すること。
- **Verification**:
  - `bun run ai:check src/lib/tactical/acl/zone-normalizer.ts src/lib/tactical/acl/slide-normalizer.ts src/lib/tactical/acl/legacy-project-translator.ts src/lib/tactical/export/share-payload.ts src/lib/tactical/__tests__/acl-translators.test.ts src/lib/tactical/export/__tests__/share-payload.test.ts`

### Phase 3: ACL 透過ユニットテスト ＆ Video Adapter 拡張
- **Target Files**:
  - `[ADD]` `src/lib/tactical/__tests__/video-preset-acl.test.ts` (~160 lines)
  - `[MODIFY]` `video-studio/src/tactical-video-adapter.ts` (ResolvedVideoMetadata, resolveDimensions, resolveTacticalVideoMetadata, L53-L245)
  - `[MODIFY]` `video-studio/src/__tests__/tactical-video-adapter.test.ts` (L143-L465)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/export/share-payload.ts`
  - `video-studio/src/sample-project.json`
- **Contract**:
  ```ts
  export interface ResolvedVideoBrandMark {
    readonly prefix: string;
    readonly rest: string;
    readonly visible: boolean;
  }

  export interface ResolvedVideoMetadata {
    // 既存フィールドはすべてそのまま維持
    readonly renderMode: 'classic_2d' | 'tactical_25d';
    readonly visualTheme: 'blue_charcoal_v2';
    readonly cameraPreset: 'auto_cinematic' | 'static_tilt' | 'director_track';
    readonly brand: ResolvedVideoBrandMark;
    readonly autoSlideLabelCard: boolean;
    readonly overlayOverrides: Tactical25DOverlayOverrides | null;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `resolveVideoPreset(candidate?: VideoRenderPresetConfig)` で未指定時の既定値を解決：`renderMode: 'classic_2d'`, `visualTheme: 'blue_charcoal_v2'`, `cameraPreset: 'auto_cinematic'`, `brand: { prefix: 'wa', rest: 'ta', visible: true }`, `autoSlideLabelCard: false`。
    2. 優先順: Share 入力は `payload.videoPreset ?? phase.videoPreset ?? normalized.project.videoPreset`、Project 入力は `phase.videoPreset ?? project.videoPreset`。`overlayOverrides` は Share 入力時 `payload.overlayOverrides ?? null`、Project 入力時 `null`。
    3. `resolveDimensionsForMode(renderMode, aspectRatio, resolution, boundaryBox)`:
       - `renderMode === 'classic_2d'` または `boundaryBox !== null`: 既存 `resolveDimensions(resolution, boundaryBox)` をそのまま使用。
       - `renderMode === 'tactical_25d'` かつ `boundaryBox === null`: Design Decisions #3 の固定表（`4:5` -> `1080×1350` / `1440×1800` 等）を返し `renderBaseWidth = width`, `renderBaseHeight = height` とする。
    4. 既存 `sample-project.json` は `renderMode: 'classic_2d'`, `1920×1080`, `60fps` のまま一切変化しないこと。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/video-preset-acl.test.ts`（純粋関数 I/O・内部 `vi.mock` 禁止）:
    - `case 1`: `DomainTacticalProject` に `project.videoPreset`, `phase.videoPreset`, `slide.callouts`（`targetPlayerId` & `targetPitch` & `targetRing`）, `ellipseZone.targetPlayerId` を含めて `normalizeTacticalProject()` ➔ 全フィールドが `.strict()` パースを通過し欠損ゼロで保持される。
    - `case 2`: `TacticalExportSharePayloadSchema.parse()` + `sharePayloadToNormalizedProject()` で `videoPreset` / `overlayOverrides` / `scenes[].callouts` / `scenes[].zones[].targetPlayerId` がすべて透過保持される。
    - `case 3`: `.strict()` 検証 — `DomainCalloutSchema`, `VideoRenderPresetConfigSchema`, `Tactical25DOverlayOverridesSchema` に未知キーを渡すと `safeParse().success === false`。
    - `case 4`: 新規フィールドを一切持たない旧 JSON / SharePayload が既存どおり `videoPreset: undefined`, `callouts: undefined`, `targetPlayerId: undefined` でエラーなく変換される。
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`（既存テスト全維持 + 追加）:
    - `case 1`: `videoPreset` 未指定（Share / `sample-project.json` 双方）➔ `renderMode: 'classic_2d'`, `1920×1080`（無改修互換）。
    - `case 2`: `renderMode: 'tactical_25d'` かつ未クロップ時、`4:5` / `9:16` / `16:9` / `1:1` × `1080p` / `2k` が仕様表通り（`1080×1350`, `1440×1800`, `1080×1920`, `1440×2560`, `1920×1080`, `2560×1440`, `1080×1080`, `1440×1440`）に解決される。
    - `case 3`: `renderMode: 'tactical_25d'` でも有効なカスタム `boundaryBox`（`enabled: true` かつ非全面）指定時は既存クロップ解決が優先される。
    - `case 4`: `phase.videoPreset` が `project.videoPreset` を上書きし、Share の `overlayOverrides`・`brand`・`autoSlideLabelCard` が `ResolvedVideoMetadata` へ正確に反映される。
- **Verification**:
  - `bun run ai:check src/lib/tactical/__tests__/video-preset-acl.test.ts video-studio/src/tactical-video-adapter.ts video-studio/src/__tests__/tactical-video-adapter.test.ts && npm --prefix video-studio run typecheck`
