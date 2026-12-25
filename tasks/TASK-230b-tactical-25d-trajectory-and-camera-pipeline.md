# TASK-230b: 2.5D 軌道・試合メタ抽出 ＆ 曲線矢印継承 ＆ ビート単位カメラ展開 (P1-前半)

- **Status**: `DONE`
- **Commit**: `feat(tactical-25d): preserve trajectories and matchMeta, smooth arc arrows, and add beat camera overrides`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3 (parallel)
  - Wave 2: Phase 4, Phase 5 (parallel after Wave 1)
- **Negative Contracts**:
  - `rg(video-studio/src/tactical-25d/geometry.ts): CALLOUT_CARD_PADDING_Y`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. ブラウザから渡された `base.json` の軌道（`ball.trajectory` / `players[].trajectory`）・`pitchTransform`・`matchMeta` を `extract-motion.ts` で一切欠落させず `motion.json` へ引き継ぐこと。
  2. `curveType: 'arc' | 'curved'` の矢印は 2 点指定・3 点指定・`controlPoint` 指定のいずれでも折れ線（くの字）にせず、滑らかな二次ベジェ曲線として生成すること。
  3. ビート単位カメラ指定を持たない既存パッチ（`slides` / `beats`）および既存 `overlayOverrides.camera` との後方互換を維持すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **`lofted` フラグ配置**: `DomainPlayerTrajectorySchema` に `lofted: z.boolean().optional()` を追加し、選手・ボール両方の軌道スキーマで共通利用する。
  2. **`TacticalMatchMetaSchema`**: `src/lib/types/tactical/domain-hierarchy.ts` と `src/lib/tactical/export/share-payload.ts` で循環依存なく共有できるよう、`src/lib/tactical/export/share-payload.ts`（または `domain-hierarchy.ts` から再エクスポート）に `TacticalMatchMetaSchema` を定義し、`TacticalExportSharePayloadSchema` へ `matchMeta: TacticalMatchMetaSchema.optional()` として組み込む。
  3. **軌道継承ルール (`apply-and-validate.ts`)**: `Ai25DArrowPatch` に `inheritTrajectory?: boolean` と `controlPoint?: PitchLocalPoint` を追加。`inheritTrajectory === true`、または（`points` 省略かつ `controlPoint` 未指定で元スライドのボール/対象選手に `trajectory` が存在する場合）に、元スライドの `trajectory.controlPoint`（または `curveOffset` から計算した制御点）を矢印へ継承し `curveType: 'arc'` を適用する。
  4. **ビート単位カメラ展開**: `Ai25DBeatPatchSchema.camera` が 1 つ以上のビートで指定され、かつ `patch.overlayOverrides?.camera` が明示されていない場合、各ビートの単一タイムライン区間 `[startSec, endSec]`（`resolveEffectiveSlideSegments` 由来）から `Tactical25DCameraKeyframeOverride[]` を自動生成する（ビート開始・移動完了・静止終了の各点をキーフレーム化し、指定のないビートは既定カメラ `zoom=1.0, focusPitch=(50,50), tilt=43, yaw=0` を補間基準とする）。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-entities.ts`
  - `src/lib/tactical/export/share-payload.ts`
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/geometry.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `video-studio/src/tactical-25d/ai-director/extract-motion.ts`
  - `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts`

## 2. Implementation Phases

### Phase 1: 共有スキーマ拡張（`lofted`, `matchMeta`, `Ai25D` パッチ）
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-entities.ts` (DomainPlayerTrajectorySchema, L34-L45)
  - `[MODIFY]` `src/lib/tactical/export/share-payload.ts` (TacticalMatchMetaSchema / TacticalExportSharePayloadSchema, L60-L115)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/patch-schema.ts` (Ai25DArrowPatchSchema / Ai25DBeatPatchSchema, L45-L132)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  // domain-entities.ts: DomainPlayerTrajectorySchema に追加
  //   lofted: z.boolean().optional()

  // share-payload.ts
  export const AttackingDirectionSchema = z.enum(['up', 'down', 'left', 'right']);
  export const TacticalMatchTeamMetaSchema = z.object({
    id: z.string().optional(),
    name: z.string().min(1),
    color: z.string().min(1),
    attackingDirection: AttackingDirectionSchema,
  }).strict();
  export const TacticalMatchMetaSchema = z.object({
    matchId: z.string().optional(),
    competition: z.string().optional(),
    matchDate: z.string().optional(),
    minute: z.number().finite().min(0).optional(),
    score: z.string().optional(),
    teams: z.object({
      home: TacticalMatchTeamMetaSchema,
      away: TacticalMatchTeamMetaSchema,
    }).strict(),
  }).strict();
  export type TacticalMatchMeta = Readonly<z.infer<typeof TacticalMatchMetaSchema>>;

  // patch-schema.ts
  export const Ai25DBeatCameraSchema = z.object({
    zoom: z.number().finite().min(0.6).max(2.0).optional(),
    focusPitch: PitchLocalPointSchema.optional(),
    tilt: z.number().finite().min(15).max(65).optional(),
    yaw: z.number().finite().min(-35).max(35).optional(),
  }).strict();
  export type Ai25DBeatCamera = Readonly<z.infer<typeof Ai25DBeatCameraSchema>>;
  // Ai25DArrowPatchSchema に controlPoint?: PitchLocalPoint, inheritTrajectory?: boolean を追加
  // Ai25DBeatPatchSchema に camera?: Ai25DBeatCamera, showFocusBadge?: boolean を追加
  ```
  - 振る舞い仕様・境界条件:
    1. `TacticalExportSharePayloadSchema` に `matchMeta: TacticalMatchMetaSchema.optional()` を追加し、型 `TacticalExportSharePayload` に反映する。
    2. 既存テストや旧 JSON（`lofted` / `matchMeta` / `camera` 未指定）が引き続きパース成功すること。
- **Concrete Test Cases**:
  - Phase 4 / Phase 5 のユニットテストおよび `tsc` で厳密検証（`bun run ai:check` でスキーマ型整合確認）。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-entities.ts src/lib/tactical/export/share-payload.ts video-studio/src/tactical-25d/ai-director/patch-schema.ts`

### Phase 2: 曲線矢印の完全ベジェ曲線化 ＆ 旧コールアウト定数整理
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/geometry.ts` (buildArrowPath25D & remove old CALLOUT_CARD_* constants, L30-L50, L325-L422)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/callout-metrics.ts`
- **Contract**:
  ```ts
  // geometry.ts: buildArrowPath25D の曲線解決ルール
  // curveType === 'arc' | 'curved' のとき:
  //   1. params.controlPoint あり ➔ P0=points[0], P1=controlPoint, P2=points[last] の二次ベジェ
  //   2. controlPoint なし & points.length === 3 ➔ 中間点 M=points[1] を通る二次ベジェ制御点
  //      C = 2*M - 0.5*(P0 + P2) を算出し滑らかな曲線でサンプリング（くの字折れ線を禁止）
  //   3. controlPoint なし & points.length === 2 ➔ P0->P2 の中点から垂直方向へ距離の 18% オフセットした自動制御点
  ```
  - 振る舞い仕様・境界条件:
    1. `geometry.ts` 内に残っていた旧 `CALLOUT_CARD_PADDING_Y` / `CALLOUT_CARD_LINE_HEIGHT` / `CALLOUT_CARD_BORDER_WIDTH` / `computeCalloutCardHalfHeight` を削除し、`callout-metrics.ts` に単一化する。
    2. `buildArrowPath25D` は `curveType: 'arc' | 'curved'` で 3 点指定または 2 点指定された場合、48 セグメント以上の滑らかな二次ベジェ曲線（`d` 文字列および先端角度 `headAngleDeg`）を出力する。
    3. `curveType: 'straight'` は従来通り直線ポリラインを維持する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`（純粋関数 I/O）:
    - `curveType: 'arc'` + 3 点 `[(20,80), (50,40), (80,80)]`（`controlPoint` なし）➔ 出力パスが `M` + 48 分割以上の滑らかな曲線となり、中間点 `(50,40)` 近傍を通過し、折れ線（頂点数 3）にならないこと。
    - `curveType: 'arc'` + 2 点 `[(20,50), (80,50)]`（`controlPoint` なし）➔ 直線から外れた弓なり弧になること。
    - `curveType: 'arc'` + `controlPoint` 明示 ➔ 指定制御点に沿った二次ベジェとなること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/geometry.ts video-studio/src/tactical-25d/__tests__/geometry-and-validator.test.ts`

### Phase 3: ビート単位カメラ座標変換ヘルパー（`projection.ts`）
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/projection.ts` (resolveBeatCameraKeyframe, L250-L326)
  - `[MODIFY]` `video-studio/src/tactical-25d/__tests__/projection.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
- **Contract**:
  ```ts
  export interface BeatCameraSpec25D {
    readonly zoom?: number;
    readonly focusPitch?: PitchLocalPoint;
    readonly tilt?: number;
    readonly yaw?: number;
  }

  export function resolveBeatCameraKeyframe(params: {
    readonly timeSec: number;
    readonly camera?: BeatCameraSpec25D;
    readonly layout: PitchLayout25D;
  }): Tactical25DCameraKeyframeOverride;
  ```
  - 振る舞い仕様・境界条件:
    1. 既定値: `zoom = 1.0`, `focusPitch = { x: 50, y: 50 }`, `tilt = 43`, `yaw = 0`（`scale = 0.98 * zoom`）。
    2. `focusPitch` を画面中央付近へパンするため、`projectPitchToScreen` の回転行列（`rotateZ = yaw`, `rotateX = tilt`）で変換した `(x2, y2)` に対して `tx = -(x2 * scale) / uiScale`, `ty = (16 * uiScale - y2 * scale) / uiScale` を算出する（`interpolateKeyframes` が `uiScale` を乗算するため非スケール値で返すこと）。
    3. `focusPitch = (50, 50), zoom = 1.0, tilt = 43, yaw = 0` のとき `tx === 0, ty === 16, scale === 0.98` と既定静止カメラに一致すること。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/__tests__/projection.test.ts`（純粋関数 I/O）:
    - `focusPitch = { x: 20, y: 30 }, zoom = 1.35` で生成したキーフレームを `sampleCamera25D` 経由で `projectPitchToScreen({ x: 20, y: 30 }, cam, layout)` へ通したとき、`sx` が `layout.width / 2` 近傍（誤差 `< 15px`）、`sy` が `layout.height / 2 + 16 * uiScale` 近傍に来ること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/projection.ts video-studio/src/tactical-25d/__tests__/projection.test.ts`

### Phase 4: `extract-motion.ts` 軌道・角度・試合メタ完全抽出
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/extract-motion.ts` (L1-L288)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/export/share-payload.ts`
  - `src/lib/types/tactical/domain-entities.ts`
- **Contract**:
  ```ts
  export interface MotionTrajectorySummary {
    readonly type: 'straight' | 'arc_left' | 'arc_right' | 'custom';
    readonly controlPoint?: { readonly x: number; readonly y: number }; // pitch-local (0..100)
    readonly curveOffset?: number;
    readonly lofted?: boolean;
  }
  // MotionPlayerPoint: trajectory?: MotionTrajectorySummary 追加
  // MotionSlideSummary: ball.trajectory?: MotionTrajectorySummary, pitchTransform?: PitchTransform 追加
  // PlayerMovementDelta / SlideTransitionMotion.ballMotion: trajectory?: MotionTrajectorySummary 追加（toSlide 由来）
  // MotionSummary: matchMeta?: TacticalMatchMeta 追加（payload.matchMeta をそのまま引き継ぎ）
  ```
  - 振る舞い仕様・境界条件:
    1. `scene.ball.trajectory` および `scene.players[].trajectory` の `controlPoint`（ScreenNorm 座標）を `screenNormToPitchLocal(..., aspectRatio)` でピッチ座標（小数第 1 位丸め）へ変換し、`type`, `curveOffset`, `lofted` とともに欠落なく出力する。
    2. `scene.pitchTransform` が存在するスライドはそのまま `MotionSlideSummary.pitchTransform` へ出力する。
    3. `payload.matchMeta` が存在する場合は `MotionSummary.matchMeta` へそのまま出力する。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`（純粋関数 I/O）:
    - Scene 1 の `ball.trajectory = { type: 'custom', controlPoint: { x: 45, y: 30 }, lofted: true }`、選手の `trajectory`、スライドの `pitchTransform`、トップレベル `matchMeta` を渡したとき、`extractMotionSummary` の出力 `slides[]`・`transitions[].ballMotion`・`transitions[].movedPlayers[]`・`matchMeta` のすべてに値が保持されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/extract-motion.ts video-studio/src/tactical-25d/ai-director/__tests__/extract-motion.test.ts`

### Phase 5: `apply-and-validate.ts` 軌道継承 ＆ ビート単位カメラ自動展開
- **Target Files**:
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/apply-and-validate.ts` (convertArrowPatch & beat camera expansion, L85-L180, L540-L803)
  - `[MODIFY]` `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
- **Reference Files (Read-Only)**:
  - `video-studio/src/tactical-25d/ai-director/patch-schema.ts`
  - `video-studio/src/tactical-25d/projection.ts`
  - `src/lib/tactical/engine/slide-timing.ts`
- **Contract**:
  - 振る舞い仕様・境界条件:
    1. **軌道継承**: `arrow.controlPoint` 指定時はそれを `ScreenNorm` へ変換して `DomainArrowAnnotation.controlPoint` に設定。`arrow.inheritTrajectory === true`、または（`arrow.points` 省略かつ `arrow.controlPoint` 未指定で元スライドにボール/対象選手の `trajectory` があるとき）は、`kind === 'pass'` なら `scene.ball.trajectory`、それ以外は `sourcePlayerId` 選手の `trajectory` から `controlPoint`（または `curveOffset` からの算出制御点）を自動継承し、`curveType` 未指定時は `'arc'` を設定する。
    2. **ビート単位カメラ展開**: `beats` モードでいずれかの `beat.camera` が指定され、かつ `patch.overlayOverrides?.camera` が未指定のとき、展開後スライド列の `resolveEffectiveSlideSegments(provisionalPhase.slides)` から各ビートの区間 `[startSec, moveEndSec, endSec]` を取得し、`resolveBeatCameraKeyframe` で各ビートの到達点・保持終点キーフレーム列を構築して `nextOverlayOverrides.camera` へ設定する（同一時刻の重複キーフレームは単調増加になるよう整理）。
    3. 展開された `nextOverlayOverrides.camera` は `resolveCalloutScreenPosition` へもそのまま渡し、カメラズーム後の投影座標でコールアウト配置を計算すること。
- **Concrete Test Cases**:
  - `video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`（純粋関数 I/O）:
    - `ball.trajectory = { type: 'custom', controlPoint: { x: 55, y: 35 }, lofted: true }` を持つ元スライドへ `kind: 'pass', inheritTrajectory: true` の矢印パッチを適用 ➔ 変換後の矢印に `curveType === 'arc'` と対応する `controlPoint` が設定されること。
    - 3 ビートパッチで Beat 0（引き `zoom: 0.95`）➔ Beat 1（左ズーム `zoom: 1.35, focusPitch: { x: 22, y: 40 }`）➔ Beat 2（右パン `zoom: 1.25, focusPitch: { x: 80, y: 35 }`）を指定 ➔ `result.payload.overlayOverrides.camera` が時間昇順の複数キーフレームとして自動生成され、各ビートの `scale` / `tx` / `ty` が正しく反映されること。
- **Verification**:
  - `bun run ai:check video-studio/src/tactical-25d/ai-director/apply-and-validate.ts video-studio/src/tactical-25d/ai-director/__tests__/apply-and-validate.test.ts`
