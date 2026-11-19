# TASK-215: Effect Studio Demo への `dnd-timeline` 導入とエフェクト駆動トラック刷新

- **Status**: `DONE`
- **Commit**: `feat(effect-studio-demo): introduce dnd-timeline with effect-driven tracks`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential)
  - Wave 2: Phase 2 (sequential after Wave 1)
  - Wave 3: Phase 3, Phase 4 (parallel after Wave 2)
  - Wave 4: Phase 5 (sequential after Wave 3)
- **Negative Contracts**:
  - `rg(src/features/effect-studio-demo): window\.addEventListener\('pointermove'`
  - `rg(src/features/effect-studio-demo): Record<string,\s*EffectTiming>`
  - `rg(src/features/effect-studio-demo): interface EffectTiming`
  - `rg(src/features/effect-studio-demo): applyEffectPatch`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. 変更範囲は `package.json`（`dnd-timeline` 追加）および `src/features/effect-studio-demo/**` に閉じ、本番戦術ボード・レイアウト画面・エクスポート画面・Chrome 拡張機能へ一切影響させない。
  2. 1エフェクト = 1行のエフェクト駆動トラックとし、エフェクト未付与オブジェクトはタイムライン行に表示しない。同一オブジェクトへの複数エフェクトは別行で表示する。
  3. エフェクトはオブジェクト配下に埋め込まず独立配列 `effects: DemoEffectItem[]` で管理し、初期実装では `clampEffectSpanToSlide` で所属スライド時間範囲 `[slideStartSec, slideEndSec]` 内に収める（将来このクランプを外すだけでスライド跨ぎへ拡張可能）。
  4. プレビューは `resolveActiveEffectsAtTime(effects, currentTimeSec)` で `startSec <= currentTimeSec <= endSec` のエフェクトのみ描画する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. 新旧二重持ち・フォールバック全面禁止：`DemoObject.effect`、旧 `EffectTiming`、手製 `pointermove`/`pointerup` ドラッグ実装、`hasActiveEffect`/`applyEffectPatch` は完全削除する。
  2. `dnd-timeline` の `Range` / `Span` はミリ秒（`sec * 1000`）で渡し、`onDragEnd` / `onResizeEnd` の確定時のみ `snapTimeSec` ➔ `clampEffectSpanToSlide` を通して `effects` を更新する（ドラッグ中状態更新なし）。
  3. スナップ対象は全スライド境界秒 ＋ 現在 `currentTimeSec` とし、閾値 `0.15` 秒以内はターゲットへ吸着、閾値外は `0.1` 秒刻みへ丸める。最小区間長は `0.2` 秒。
  4. ズームは表示時間幅（`visibleDurationSec`）を `min(totalDurationSec, max(1, ...))` の範囲で拡大（0.5倍）・縮小（2倍）・全体表示リセットできるボタン操作＋横スクロール（パン）を提供する。
- **Consumers (同期更新対象)**:
  - `src/app/demo/effect-studio/page.tsx`（`EffectStudioDemo` を無引数で描画するのみ、変更不要）
  - `src/features/effect-studio-demo/effect-studio-demo.test.tsx`

## 2. Implementation Phases

### Phase 1: 依存導入と型定義・ダミーデータの刷新
- **Target Files**:
  - `[MODIFY]` `package.json`（`bun add dnd-timeline` で追加）
  - `[MODIFY]` `src/features/effect-studio-demo/types.ts`
  - `[MODIFY]` `src/features/effect-studio-demo/dummyData.ts`
- **Reference Files (Read-Only)**:
  - `src/app/demo/effect-studio/page.tsx`
- **Contract**:
  ```ts
  export type DemoObjectKind = 'ally' | 'enemy' | 'ball' | 'arrow' | 'zone';
  export type DemoEffectType = 'ripple' | 'highlight' | 'arrow-grow' | 'zone-pulse';

  export interface EffectConfig {
    color: string;
    scale: number;
    blink: boolean;
    opacity: number;
  }

  export interface DemoObject {
    id: string;
    label: string;
    kind: DemoObjectKind;
    x: number;
    y: number;
    endX?: number;
    endY?: number;
    width?: number;
    height?: number;
  }

  export interface DemoSlide {
    id: string;
    title: string;
    durationSec: number;
    objects: DemoObject[];
  }

  export interface DemoEffectItem {
    id: string;
    targetObjectId: string;
    targetLabel: string;
    slideId: string;
    type: DemoEffectType;
    startSec: number;
    endSec: number;
    config: EffectConfig;
  }
  ```
  - `dummyData.ts` に以下をエクスポートする：
    1. `DEFAULT_EFFECT_CONFIG: EffectConfig`（`color: '#facc15', scale: 1, blink: false, opacity: 1`）
    2. `EFFECT_TYPE_LABELS: Record<DemoEffectType, string>`（`ripple: '波紋'`, `highlight: 'ハイライト'`, `arrow-grow: '伸長'`, `zone-pulse: 'パルス'`）
    3. `ALLOWED_EFFECT_TYPES_BY_KIND: Record<DemoObjectKind, readonly DemoEffectType[]>`（`ally`/`enemy`/`ball`: `['ripple', 'highlight']`、`arrow`: `['arrow-grow', 'highlight']`、`zone`: `['zone-pulse', 'highlight']`）
    4. `INITIAL_SLIDES: DemoSlide[]`（各オブジェクトから旧 `effect` プロパティを完全削除）
    5. `INITIAL_EFFECTS: DemoEffectItem[]`（初期表示用に `slide-1` の `ally-1` へ `ripple`、`arrow-1` へ `arrow-grow` の2件のみ配置。他オブジェクトは未付与状態とする）
  - 必ず `bun add dnd-timeline` を実行して `package.json` と `bun.lock` を更新し、React 19 + `@dnd-kit/core` v6 環境でインストールエラーがないことを確認する。
- **Concrete Test Cases**:
  - Phase 1 は型・データ・依存追加のみのため、Scoped 型チェックおよび `bun pm ls` / `ai:check` で検証（単体テストは Phase 2 で実施）。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/types.ts src/features/effect-studio-demo/dummyData.ts`

### Phase 2: エフェクト時間計算・スナップ・クランプ純粋関数と単体テスト
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/effectUtils.ts`
  - `[MODIFY]` `src/features/effect-studio-demo/effectUtils.test.ts`
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/types.ts`
  - `src/features/effect-studio-demo/dummyData.ts`
- **Contract**:
  ```ts
  export interface TimeSpanSec {
    startSec: number;
    endSec: number;
  }

  export function toggleSelection(selectedIds: string[], targetId: string, multi: boolean): string[];
  export function interpolateObjects(
    slides: DemoSlide[],
    currentTimeSec: number,
  ): { slideIndex: number; slideProgress: number; objects: DemoObject[] };
  export function getSlideTimeRange(slides: DemoSlide[], slideId: string): TimeSpanSec;
  export function clampEffectSpanToSlide(
    span: TimeSpanSec,
    slideRange: TimeSpanSec,
    minDurationSec?: number,
    mode?: 'move' | 'resize-start' | 'resize-end',
  ): TimeSpanSec;
  export function snapTimeSec(
    timeSec: number,
    targets: number[],
    thresholdSec: number,
    stepSec?: number,
  ): number;
  export function resolveActiveEffectsAtTime(
    effects: DemoEffectItem[],
    currentTimeSec: number,
  ): DemoEffectItem[];
  export function createDemoEffectItem(params: {
    id: string;
    targetObject: DemoObject;
    slide: DemoSlide;
    slideRange: TimeSpanSec;
    type: DemoEffectType;
    config?: Partial<EffectConfig>;
  }): DemoEffectItem;
  ```
  - 振る舞い仕様・境界条件：
    1. 旧 `hasActiveEffect`・`applyEffectPatch` は削除し、`interpolateObjects` から旧 `effect` 参照を除去する。
    2. `getSlideTimeRange`: `slideId` が見つからない場合は `{ startSec: 0, endSec: 0 }` を返す。各スライドの累積 `durationSec` から開始・終了秒を算出する。
    3. `clampEffectSpanToSlide`: 既定 `minDurationSec = 0.2`。`mode === 'move'` 時は元の長さ（最小 `minDurationSec`、最大スライド幅）を維持したまま `[slideRange.startSec, slideRange.endSec]` に収める。リサイズ時は対象端をスライド境界と `minDurationSec` 制約内にクランプする。小数誤差を防ぐため小数第3位で丸める。
    4. `snapTimeSec`: `targets` 内で `Math.abs(t - timeSec) <= thresholdSec` を満たす最も近い値があればそれを返す。なければ `stepSec`（既定 `0.1`）刻みに `Math.round(timeSec / stepSec) * stepSec`（小数第3位丸め）で返す。
    5. `resolveActiveEffectsAtTime`: `effect.startSec <= currentTimeSec && currentTimeSec <= effect.endSec` を満たす要素のみ元の順序で返す。
    6. `createDemoEffectItem`: 初期区間は `[slideRange.startSec, slideRange.endSec]` とし、`DEFAULT_EFFECT_CONFIG` に `config` をマージして返す。
- **Concrete Test Cases**:
  - `src/features/effect-studio-demo/effectUtils.test.ts`（内部 `vi.mock` 禁止・純粋関数 I/O テスト）:
    - `getSlideTimeRange`: `INITIAL_SLIDES` の各スライド（1枚目 `0..3`、2枚目 `3..6`、3枚目 `6..9` 等）と存在しない `slideId`（`0..0`）を検証。
    - `clampEffectSpanToSlide`: スライド境界超過の移動（長さ維持で境界に収まる）、左/右リサイズの境界超過、`minDurationSec`（`0.2`秒）未満への縮小防止を検証。
    - `snapTimeSec`: 閾値以内なら最寄りのスライド境界／再生ヘッドへ吸着、閾値外なら `0.1` 秒刻みに丸めることを検証。
    - `resolveActiveEffectsAtTime`: 開始秒ちょうど・区間内・終了秒ちょうどを含み、区間外（開始前・終了後）を除外することを検証。
    - `toggleSelection` / `interpolateObjects`: 既存座標補間・選択トグルが `DemoObject.effect` なしで正常動作することを検証。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/effectUtils.ts src/features/effect-studio-demo/effectUtils.test.ts`

### Phase 3: `dnd-timeline` ベースのタイムライン UI 刷新
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/timeline-seek-bar.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/types.ts`
  - `src/features/effect-studio-demo/dummyData.ts`
  - `src/features/effect-studio-demo/effectUtils.ts`
- **Contract**:
  ```ts
  export interface TimelineSeekBarProps {
    slides: DemoSlide[];
    effects: DemoEffectItem[];
    selectedEffectId: string | null;
    currentSlideIndex: number;
    currentTimeSec: number;
    totalDurationSec: number;
    isPlaying: boolean;
    isLoopCurrentSlide: boolean;
    onSeek: (timeSec: number) => void;
    onSelectEffect: (effectId: string) => void;
    onUpdateEffectSpan: (effectId: string, startSec: number, endSec: number) => void;
    onDeleteEffect: (effectId: string) => void;
    onTogglePlay: () => void;
    onPrevSlide: () => void;
    onNextSlide: () => void;
    onToggleLoopCurrentSlide: () => void;
  }

  export function TimelineSeekBar(props: TimelineSeekBarProps): JSX.Element;
  ```
  - 振る舞い仕様・境界条件：
    1. `dnd-timeline` の `TimelineContext`, `useTimelineContext`, `useRow`, `useItem` を使用してトラック行とエフェクト区間バーを構築する。手製 `pointermove`/`pointerup`、`DragState`、`DragMode`、`EffectTiming` は完全削除する。
    2. 1エフェクト = 1行で表示し、左サイドバーに `${effect.targetLabel} / ${EFFECT_TYPE_LABELS[effect.type]}` と削除ボタンを表示する。`effects` が空のときは「中央プレビューでオブジェクトを選択し、右パネルからエフェクトを追加してください」の空状態メッセージを表示する。
    3. ズーム操作コントロール（「拡大」「縮小」「全体」ボタンおよび現在の表示時間幅テキスト、`data-testid="timeline-visible-range"` に `startSec..endSec` 表示）を提供し、`TimelineContext` の `range`（ミリ秒：`0 ~ totalDurationSec * 1000` の範囲内）を拡大・縮小・リセットおよび左右パンできること。
    4. 全体通し時間軸上にスライド境界線・スライド見出し・再生ヘッド（赤線）を表示し、ルーラーのクリックまたは `range` インプットで `onSeek` を発火できること。
    5. `onDragEnd` / `onResizeEnd` 確定時のみ、ミリ秒を秒へ変換し、全スライド境界 ＋ `currentTimeSec` をスナップ対象として `snapTimeSec(..., 0.15, 0.1)` を適用し、所属 `slideId` の範囲へ `clampEffectSpanToSlide` した結果を `onUpdateEffectSpan` へ通知する。
    6. 行または区間バーをクリックすると `onSelectEffect(effect.id)` を呼び、選択中の行をハイライトする。
- **Concrete Test Cases**:
  - Phase 5 の結合テスト（`effect-studio-demo.test.tsx`）で、空表示・行追加・複数行表示・削除・ズーム操作・シーク操作を実コンポーネント接続で検証する。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/timeline-seek-bar.tsx`

### Phase 4: 右インスペクターと中央プレビューの独立エフェクト対応
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/effect-inspector-panel.tsx`
  - `[MODIFY]` `src/features/effect-studio-demo/effect-preview-canvas.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/types.ts`
  - `src/features/effect-studio-demo/dummyData.ts`
- **Contract**:
  ```ts
  export interface EffectInspectorPanelProps {
    selectedObjects: DemoObject[];
    currentSlide: DemoSlide | undefined;
    effectsForSelection: DemoEffectItem[];
    selectedEffect: DemoEffectItem | null;
    copiedConfig: EffectConfig | null;
    onAddEffect: (type: DemoEffectType) => void;
    onSelectEffect: (effectId: string) => void;
    onDeleteEffect: (effectId: string) => void;
    onChangeEffectConfig: (effectId: string, patch: Partial<EffectConfig>) => void;
    onCopyConfig: () => void;
    onPasteConfig: () => void;
    onResetConfig: () => void;
  }

  export interface EffectPreviewCanvasProps {
    objects: DemoObject[];
    activeEffects: DemoEffectItem[];
    currentTimeSec: number;
    selectedIds: string[];
    onSelect: (id: string, multi: boolean) => void;
  }
  ```
  - 振る舞い仕様・境界条件：
    1. `EffectInspectorPanel`: 選択中オブジェクトの `kind` に応じて `ALLOWED_EFFECT_TYPES_BY_KIND[kind]` の追加ボタン（例：「+ 波紋」「+ ハイライト」「+ 伸長」「+ パルス」）を表示し、クリックで `onAddEffect(type)` を呼ぶ。
    2. 選択オブジェクトに紐づくエフェクト一覧を表示し、クリックで `onSelectEffect`、削除ボタンで `onDeleteEffect` を呼ぶ。
    3. `selectedEffect` がある場合のみ、色・スケール・点滅・不透明度の編集コントロールとコピー／ペースト／リセットボタンを有効化し、`onChangeEffectConfig(selectedEffect.id, patch)` を呼ぶ。
    4. `EffectPreviewCanvas`: `objects` を基本描画した上で、`activeEffects` を対象オブジェクトごとに適用する。各エフェクトには `data-effect-type={effect.type}` および `data-effect-target={effect.targetObjectId}` を付与する。
    5. 描画表現：`ripple` は対象周囲の波紋リング、`highlight` は強調リング＋カラー/スケール/点滅/不透明度、`arrow-grow` は進行度 `(currentTimeSec - startSec) / max(0.01, endSec - startSec)` に応じた矢印長（SVG `strokeDasharray` 等）、`zone-pulse` はゾーン枠の脈動ハイライトとして描画する。
- **Concrete Test Cases**:
  - Phase 5 の結合テスト（`effect-studio-demo.test.tsx`）で、オブジェクト選択 ➔ エフェクト追加 ➔ 設定変更・コピー/ペースト/リセット・削除 ➔ プレビュー `data-effect-type` の区間内/区間外切り替えを検証する。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/effect-inspector-panel.tsx src/features/effect-studio-demo/effect-preview-canvas.tsx`

### Phase 5: メイン画面の統合と UI 結合テスト刷新
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/effect-studio-demo.tsx`
  - `[MODIFY]` `src/features/effect-studio-demo/effect-studio-demo.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/types.ts`
  - `src/features/effect-studio-demo/dummyData.ts`
  - `src/features/effect-studio-demo/effectUtils.ts`
  - `src/features/effect-studio-demo/timeline-seek-bar.tsx`
  - `src/features/effect-studio-demo/effect-inspector-panel.tsx`
  - `src/features/effect-studio-demo/effect-preview-canvas.tsx`
- **Contract**:
  ```ts
  export function EffectStudioDemo(): JSX.Element;
  ```
  - 振る舞い仕様・境界条件：
    1. 旧 `timings: Record<string, EffectTiming>` を削除し、`effects: DemoEffectItem[]`（初期値 `INITIAL_EFFECTS`）と `selectedEffectId: string | null`、`selectedIds: string[]`、`copiedConfig: EffectConfig | null` で状態管理する。
    2. エフェクト追加時：`selectedIds` の各選択オブジェクトに対して、現在スライドの `slideRange = getSlideTimeRange(slides, currentSlide.id)` を使い `createDemoEffectItem` で新規エフェクトを作成・追加し、最後の追加エフェクトを `selectedEffectId` に選択する。
    3. タイムライン行選択時：`selectedEffectId` を更新し、同時にそのエフェクトの `targetObjectId` を `selectedIds` へ同期する。
    4. エフェクト削除時：`effects` から除外し、削除対象が `selectedEffectId` だった場合は `null` に戻す。
    5. プレビューへは `resolveActiveEffectsAtTime(effects, currentTimeSec)` の結果のみを `activeEffects` として渡す。
    6. 再生・一時停止・前後スライド移動・ループ再生・キーボードショートカット（Space / ArrowLeft / ArrowRight）は既存どおり維持する。
- **Concrete Test Cases**:
  - `src/features/effect-studio-demo/effect-studio-demo.test.tsx`（内部 `vi.mock` 禁止・実コンポーネント結合テスト）:
    1. 初期表示でエフェクト未付与オブジェクト（例：`敵 #4 (CB)`、`ボール`）はタイムライン行に表示されないこと。
    2. 中央プレビューでオブジェクト（例：`敵 #4 (CB)`）を選択し、右インスペクターから「波紋」を追加すると、タイムラインに `敵 #4 (CB) / 波紋` の行が追加されること。
    3. 同一オブジェクトに複数エフェクト（例：「波紋」＋「ハイライト」）を追加すると別行として並び、片方を削除すると該当行のみ消えること。
    4. タイムラインのズーム操作（「拡大」「縮小」「全体」）で `timeline-visible-range` の表示時間幅が切り替わること。
    5. シーク位置がエフェクト区間内のときのみプレビューに `data-effect-type` 要素が描画され、区間外（例：スライド2以降）へシークすると非適用になること。
    6. コピー／ペースト／リセット操作および再生・シーク操作が正常に機能すること。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/effect-studio-demo.tsx src/features/effect-studio-demo/effect-studio-demo.test.tsx`
