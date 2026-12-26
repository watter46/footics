# TASK-231b: 2.5D 動画 v2.1 P1 — 非フォーカスディミング強化・`wata` 二重透かし分離・ビートカメラ (`tilt: 0` / `introFrom` / `drift`)

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): enhance dimming with away floor, split brand watermarks, and add beat camera intro/drift/2d tilt`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3, Phase 4 (parallel after Wave 1)
  - Wave 3: Phase 5 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/timeline-25d.ts): baseOpacity \* 0\.8`
  - `rg(video-studio/src/tactical-25d/PitchSurface25D.tsx): \{brand\.visible \?`

## 1. Architectural Invariants & Design Decisions
- **Dependencies**: `TASK-231a` 完了後に実行（`Tactical25DBeatDisplayOverrideSchema` および `slideOverrides` 基盤を利用）。
- **Invariants (壊してはいけない前提条件)**:
  1. **アウェイ選手の二重ディミング下限保証**: アウェイ選手は描画時に `palette.awayOpacity` (`0.45`) が掛かるため、非フォーカス時の実効不透明度（`player.opacity * palette.awayOpacity`）が `baseOpacity * 0.22` 未満に落ちないこと（`baseOpacity = 1` で実効 `>= 0.22`）。
  2. **`brand.visible: false` 後方互換**: 従来の `{ visible: false }` 指定時は `showCornerLogo: false` かつ `showPitchWatermark: false` に解決され両方非表示になること。また `VideoBrandMarkSchema` へ追加する 2 フィールドは `.optional()` とし既存 ACL `toEqual` テストを破壊しないこと。
  3. **`overlayOverrides.camera` 優先順位**: `patch.overlayOverrides?.camera` が明示指定されている場合、`beats[].camera`（`introFrom` / `drift` / `tilt: 0` 含む）からの自動キーフレーム展開はスキップし、明示指定を優先すること。
  4. **単一タイムライン規約の非破壊**: `src/lib/tactical/engine/slide-timing.ts` の `firstSegment.playerMoveMs = 0` は変更しない（Web ボード再生と共有される不変条件）。`beat 0` の導入カメラ遷移（`introFrom`）は `buildBeatCameraKeyframes` が `[0, min(endSec, introDurationSec)]` のキーフレームを展開して完結させる。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **ディミング適用ルール**: `explicitDim = slideOverride?.dimOthersOpacity ?? overlayOverrides?.dimOthersOpacity`。`focusCount >= 1 && (explicitDim !== undefined || focusCount <= 3)` のとき非フォーカス選手へ `dimFactor = explicitDim ?? palette.nonFocusDimOpacity` (`0.38`) を適用。`focusCount === 0` のときは全員 `baseOpacity`（ディミングなし）。
  2. **アウェイ下限計算式**: 非フォーカスかつ `p.team === 'away'` のとき、`awayMinPinOpacity = palette.awayDimMinOpacity / palette.awayOpacity`（`0.22 / 0.45 ≈ 0.4889`）とし、`opacity = Math.min(baseOpacity, Math.max(baseOpacity * dimFactor, baseOpacity * awayMinPinOpacity))`。これにより `dimFactor = 0.38` なら実効 `0.22`、`dimFactor = 0.6` なら実効 `0.27`、`baseOpacity = 0`（フェードアウト済）なら `0` を厳密保証。
  3. **カメラ `drift` 決定論的仕様**: 保持区間 `endSec > holdStartSec + 1e-6` において、`'subtle_orbit'` は `yaw` を `clamp(baseYaw + (beatIndex % 2 === 0 ? 2.5 : -2.5), -35, 35)` へ、`'slow_push'` は `zoom` を `Math.min(2.0, baseZoom + 0.03)` へ変化させた終了キーフレームを `endSec` に配置。`'none'` / 未指定は `beat.camera` と同一姿勢。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-video-adapter.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`
  - `video-studio/src/tactical-25d/timeline-25d.ts`
  - `video-studio/src/TacticalBoard25DComposition.tsx`
  - `video-studio/src/tactical-25d/PitchSurface25D.tsx`

## 2. Implementation Phases

### Phase 1: P1 スキーマ（ブランド分離・ディミング・カメラ拡張）＆ パレット定数
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (VideoBrandMarkSchema / Tactical25DBeatDisplayOverrideSchema / Tactical25DOverlayOverridesSchema, L41-L125)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DBeatCameraSchema / Ai25DSlidePatchSchema / Ai25DBeatPatchSchema / Ai25DPatchSchema, L50-L150)
  - `[MODIFY]` `video-studio/src/tactical-25d/palette.ts` (Tactical25DPalette / BLUE_CHARCOAL_V2_PALETTE, L6-L91)
  - `[MODIFY]` `src/lib/tactical/__tests__/video-preset-acl.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/projection.ts`
- **Contract**:
  ```ts
  // src/lib/types/tactical/domain-hierarchy.ts
  // VideoBrandMarkSchema に追加 (.optional()):
  //   showCornerLogo: z.boolean().optional(),
  //   showPitchWatermark: z.boolean().optional(),
  // Tactical25DBeatDisplayOverrideSchema & Tactical25DOverlayOverridesSchema に追加:
  //   dimOthersOpacity: z.number().finite().min(0.15).max(1.0).optional(),

  // video-studio/src/tactical-25d/ai-director/patch-schema.ts
  export const Ai25DBeatCameraDriftSchema = z.enum(['none', 'subtle_orbit', 'slow_push']);
  export const Ai25DBeatCameraIntroFromSchema = z.object({
    zoom: z.number().finite().min(0.6).max(2.0).optional(),
    focusPitch: PitchLocalPointSchema.optional(),
    tilt: z.number().finite().min(0).max(65).optional(),
    yaw: z.number().finite().min(-35).max(35).optional(),
  }).strict();
  export const Ai25DBeatCameraSchema = z.object({
    zoom: z.number().finite().min(0.6).max(2.0).optional(),
    focusPitch: PitchLocalPointSchema.optional(),
    tilt: z.number().finite().min(0).max(65).optional(),
    yaw: z.number().finite().min(-35).max(35).optional(),
    drift: Ai25DBeatCameraDriftSchema.optional(),
    introFrom: Ai25DBeatCameraIntroFromSchema.optional(),
    introDurationMs: z.number().finite().min(100).max(5000).optional(),
  }).strict();

  // video-studio/src/tactical-25d/palette.ts
  // Tactical25DPalette に追加:
  //   readonly nonFocusDimOpacity: number; // 0.38
  //   readonly awayDimMinOpacity: number;  // 0.22
  ```
  - 振る舞い仕様・境界条件:
    1. `Ai25DPatchSchema` / `Ai25DBeatPatchSchema` / `Ai25DSlidePatchSchema` すべてに `dimOthersOpacity: z.number().finite().min(0.15).max(1.0).optional()` を追加。
    2. `Ai25DBeatCameraSchema.tilt` 下限を `15` から `0` へ変更。
    3. `VideoBrandMarkSchema` で `{ prefix: 'wa', rest: 'ta', visible: true }` を parse したとき `showCornerLogo` / `showPitchWatermark` キーが勝手に注入されないこと。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/video-preset-acl.test.ts`（純粋関数 I/O）:
    - `VideoBrandMarkSchema` が `showCornerLogo: true, showPitchWatermark: false` を受理し、未指定時は既存オブジェクトと完全一致すること。
    - `dimOthersOpacity` が `0.15` と `1.0` を受理し、`0.14` や `1.1` を拒否すること。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts video-studio/src/tactical-25d/palette.ts src/lib/tactical/__tests__/video-preset-acl.test.ts`

### Phase 2: アダプタの `brand` 分離解決（`showCornerLogo` / `showPitchWatermark`）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-video-adapter.ts` (ResolvedVideoBrandMark / DEFAULT_VIDEO_BRAND / resolveVideoPreset, L71-L105)
  - `[MODIFY]` `video-studio/src/__tests__/tactical-video-adapter.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  export interface ResolvedVideoBrandMark {
    readonly prefix: string;
    readonly rest: string;
    readonly visible: boolean;
    readonly showCornerLogo: boolean;
    readonly showPitchWatermark: boolean;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `DEFAULT_VIDEO_BRAND` は `{ prefix: 'wa', rest: 'ta', visible: true, showCornerLogo: true, showPitchWatermark: false }`。
    2. `candidate.brand.visible === false` の場合、`showCornerLogo` / `showPitchWatermark` の明示値に関わらず両方 `false`（後方互換厳守）。
    3. `candidate.brand.visible !== false` の場合、`showCornerLogo = candidate.brand.showCornerLogo ?? true`、`showPitchWatermark = candidate.brand.showPitchWatermark ?? false`。
- **Concrete Test Cases**:
  - `video-studio/src/__tests__/tactical-video-adapter.test.ts`（純粋関数 I/O）:
    - `brand` 未指定 ➔ `showCornerLogo: true, showPitchWatermark: false`。
    - `brand: { visible: false, showCornerLogo: true, showPitchWatermark: true }` ➔ `showCornerLogo: false, showPitchWatermark: false`。
    - `brand: { visible: true, showCornerLogo: false, showPitchWatermark: true }` ➔ `showCornerLogo: false, showPitchWatermark: true`。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-video-adapter.ts video-studio/src/__tests__/tactical-video-adapter.test.ts`

### Phase 3: ビートカメラ展開（`tilt: 0` / `introFrom` / `drift`）＆ `dimOthersOpacity` 結線
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (buildBeatCameraKeyframes / applyAndValidateAi25DPatch, L267-L308, L570-L870)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/projection.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `buildBeatCameraKeyframes` の各ビート `i`（`startSec`, `moveEndSec`, `endSec`）について：
       - `beat.camera?.introFrom` がある場合（特に `beat 0` または `moveEndSec <= startSec + 1e-6`）：
         - 開始姿勢 `introPose = { ...beat.camera, ...beat.camera.introFrom }` を `startSec` に配置（`keyframes.length === 0` 時または `startSec > prev.timeSec + 1e-6`）。
         - `introDurationSec = (beat.camera.introDurationMs ?? 700) / 1000`、`introEndSec = Math.min(endSec, startSec + introDurationSec)` に目標姿勢 `beat.camera` を配置。
         - 保持開始時刻 `holdStartSec = introEndSec`。
       - `introFrom` が無い場合：
         - `keyframes.length === 0` なら `startSec` に `beat.camera` を配置。
         - `moveEndSec > startSec + 1e-6` なら `moveEndSec` に `beat.camera` を配置。
         - 保持開始時刻 `holdStartSec = moveEndSec`。
       - 保持終了（`endSec > holdStartSec + 1e-6`）:
         - `drift === 'subtle_orbit'`: `yaw: clamp((beat.camera?.yaw ?? 0) + (i % 2 === 0 ? 2.5 : -2.5), -35, 35)` の姿勢を `endSec` に配置。
         - `drift === 'slow_push'`: `zoom: Math.min(2.0, (beat.camera?.zoom ?? 1.0) + 0.03)` の姿勢を `endSec` に配置。
         - `'none'` / 未指定: `beat.camera` と同一姿勢を `endSec` に配置。
    2. `tilt: 0` は `resolveBeatCameraKeyframe` により `rotateX: 0` キーフレームへそのまま変換される。
    3. `patch.overlayOverrides?.camera` が明示指定されている場合は自動展開を行わず、`overlayOverrides.camera` を保持する。
    4. `patch.dimOthersOpacity` および各ビート/スライドの `dimOthersOpacity` を `nextOverlayOverrides.dimOthersOpacity` / `slideOverrides[sceneId].dimOthersOpacity` へ格納する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O）:
    - `beats[0]` (`pauseMs: 1800`, `camera: { zoom: 1.0, tilt: 43, yaw: 0, introFrom: { zoom: 1.15, tilt: 54, yaw: -12 }, introDurationMs: 700, drift: 'subtle_orbit' }`) ➔ `t=0` が `tilt=54, yaw=-12`、`t=0.7` が `tilt=43, yaw=0`、`t=1.8` が `tilt=43, yaw=2.5`。
    - `beats[0]` で `pauseMs: 500, introDurationMs: 700` ➔ `introEndSec` が `0.5` にクランプされ単調増加を維持。
    - `beats[1].camera: { tilt: 0, drift: 'slow_push', zoom: 1.0 }` ➔ `rotateX === 0`、保持終端の `scale === 0.98 * 1.03`。
    - `overlayOverrides.camera` 明示指定あり＋`beats[0].camera.introFrom` あり ➔ `overlayOverrides.camera` がそのまま優先維持されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`

### Phase 4: 非フォーカス選手ディミング強化 ＆ アウェイ二重ディミング下限保証
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/timeline-25d.ts` (players opacity computation, L690-L730)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/palette.ts`
  - `video-studio/src/tactical-25d/ProjectedOverlay25D.tsx`
- **Contract**:
  ```ts
  // BLUE_CHARCOAL_V2_PALETTE から nonFocusDimOpacity (0.38), awayDimMinOpacity (0.22), awayOpacity (0.45) を参照
  // explicitDim = slideOverride?.dimOthersOpacity ?? overlayOverrides?.dimOthersOpacity
  // shouldDimNonFocus = focusCount >= 1 && (explicitDim !== undefined || focusCount <= 3)
  // dimFactor = explicitDim ?? BLUE_CHARCOAL_V2_PALETTE.nonFocusDimOpacity
  // 非フォーカス選手:
  //   away: Math.min(baseOpacity, Math.max(baseOpacity * dimFactor, baseOpacity * (awayDimMinOpacity / awayOpacity)))
  //   home/neutral: baseOpacity * dimFactor
  ```
  - 振る舞い仕様・境界条件:
    1. フォーカス選手（`highlightRing === true`）は常に `baseOpacity`（減光なし）。
    2. `focusCount === 0` のときは `dimOthersOpacity` が指定されていても全員 `baseOpacity`（ディミングなし）。
    3. 4 名以上フォーカスでも `dimOthersOpacity` が明示指定されていれば非フォーカスへ適用する。
    4. 既存テスト `timeline-25d.test.ts` の `0.8` 期待値を新仕様（ホーム非フォーカス `0.38`、アウェイ非フォーカス `0.22 / 0.45`）に合わせて更新する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`（純粋関数 I/O）:
    - 1 名フォーカス時: フォーカス選手 `opacity === 1`、非フォーカスホーム選手 `opacity ≈ 0.38`、非フォーカスアウェイ選手 `opacity ≈ 0.22 / 0.45`（`opacity * 0.45 ≈ 0.22`）。
    - `slideOverrides[slide.id].dimOthersOpacity = 0.6` ➔ 非フォーカスホーム `0.6`、非フォーカスアウェイ `0.6`（`0.6 * 0.45 = 0.27 >= 0.22` のためそのまま）。
    - `dimOthersOpacity = 0.2` ➔ 非フォーカスホーム `0.2`、非フォーカスアウェイ `0.22 / 0.45`（実効下限 `0.22` で保護）。
    - フォーカス 0 名＋`dimOthersOpacity = 0.3` ➔ 全員 `1`。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/timeline-25d.ts video-studio/src/tactical-25d/__tests__/timeline-25d.test.ts`

### Phase 5: 右上ロゴ ＆ ピッチ中央透かしの分離描画
- **Target Files**:
  - `[MODIFY]` `video-studio/src/TacticalBoard25DComposition.tsx` (top-right brand mark, L80-L108)
  - `[MODIFY]` `video-studio/src/tactical-25d/PitchSurface25D.tsx` (pitch watermark, L290-L315)
  - `[ADD]` `video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx` (~90 lines)
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-video-adapter.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. `TacticalBoard25DComposition.tsx`: 右上ロゴの条件を `meta.brand.visible` から `meta.brand.showCornerLogo` へ変更する。
    2. `PitchSurface25D.tsx`: ピッチ中央透かしの条件を `brand.visible` から `brand.showPitchWatermark` へ変更し、`data-pitch-watermark="true"` を付与する。
    3. テストでは `evaluate25DFrame(...)` の実出力を使って `PitchSurface25D` を `renderToStaticMarkup` で検証し、手書き `Evaluated25DFrame` モックを作らない。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx`（内部 `vi.mock` 禁止・実 `evaluate25DFrame` 接続）:
    - `showPitchWatermark: false`（既定）➔ `PitchSurface25D` に `data-pitch-watermark` が出力されないこと。
    - `showPitchWatermark: true` ➔ `PitchSurface25D` に `data-pitch-watermark="true"` とブランド文字列が出力されること。
- **Verification**:
  - `bun run ai:check video-studio/src/TacticalBoard25DComposition.tsx video-studio/src/tactical-25d/PitchSurface25D.tsx video-studio/src/tactical-25d/__tests__/brand-watermark-25d.test.tsx`

## 3. End-to-End Verification (P1 Acceptance: P1-1, P1-2, P1-3)
- 全 Phase 完了後、Planner が以下を実行確認する：
  1. `cd video-studio && npm run typecheck`
  2. `bun run ai:preflight`
  3. 実パッチ（`focusPlayerIds` 指定、既定 `brand`、および `beats[0].camera.introFrom` + `drift: 'subtle_orbit'` + 次ビート `tilt: 0`）で `apply-patch` → `render:stills`（および冒頭数秒の `remotion render`）を実行し、**P1-1（ディミング＆アウェイ視認性）/ P1-2（右上ロゴのみ 1 箇所）/ P1-3（冒頭導入・微ドリフト・真上 2D）** を目視確認する。
