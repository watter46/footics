# TASK-214: エフェクト専用スタジオ（軽量UXデモページ）

- **Status**: `DONE`
- **Commit**: `feat(demo): add effect-studio lightweight UX prototype page`
- **Execution Waves**:
  - Wave 1: Phase 1
  - Wave 2: Phase 2
  - Wave 3: Phase 3
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions
- 27インチモニター前提の4エリア構成（左：オブジェクト一覧、中央：インタラクティブ・プレビュー、右：エフェクト・インスペクター、下：タイムライン＆シークバー）を `/demo/effect-studio` に軽量プロトタイプとして構築する。
- 本番の `DocumentStore` / `PlaybackStore` / `Konva` には一切接続せず、React の `useState` とダミーデータのみで構築し、再生中・シーク中の選択維持や双方向連動・コピペ・複数選択のUXを検証できるようにする。

---

### Phase 1: 型定義・ダミーデータ・純粋ユーティリティ

### Target Files
- `src/features/effect-studio-demo/types.ts` [ADD]
- `src/features/effect-studio-demo/dummyData.ts` [ADD]
- `src/features/effect-studio-demo/effectUtils.ts` [ADD]
- `src/features/effect-studio-demo/effectUtils.test.ts` [ADD]

### Contract
1. `types.ts`:
   - `DemoObjectKind`: `'ally' | 'enemy' | 'ball' | 'arrow' | 'zone'`
   - `EffectConfig`: `{ highlight: boolean; color: string; scale: number; blink: boolean; opacity: number }`
   - `DemoObject`: `{ id: string; label: string; kind: DemoObjectKind; x: number; y: number; endX?: number; endY?: number; width?: number; height?: number; effect: EffectConfig }` (座標は 0〜100 のパーセント)
   - `DemoSlide`: `{ id: string; title: string; durationSec: number; objects: DemoObject[] }`
2. `dummyData.ts`:
   - `DEFAULT_EFFECT: EffectConfig` (`highlight: false, color: '#facc15', scale: 1, blink: false, opacity: 1`)
   - `INITIAL_SLIDES: DemoSlide[]` (3スライド構成。各スライドに味方選手3名・敵選手2名・ボール1個・矢印1本・ゾーン1個を配置し、スライド間で位置が変化する)
3. `effectUtils.ts`:
   - `hasActiveEffect(effect: EffectConfig): boolean` — `highlight` または `blink` が true、あるいは `scale !== 1` または `opacity !== 1` の場合に `true`
   - `toggleSelection(selectedIds: string[], targetId: string, multi: boolean): string[]` — `multi` が `false` なら `[targetId]`、既に含まれていれば除外、含まれていなければ追加
   - `applyEffectPatch(objects: DemoObject[], targetIds: string[], patch: Partial<EffectConfig>): DemoObject[]` — 指定 ID 群の `effect` を部分更新
   - `interpolateObjects(slides: DemoSlide[], currentTimeSec: number): { slideIndex: number; slideProgress: number; objects: DemoObject[] }` — 現在時刻から該当スライドと補間済みオブジェクト配列を返す純粋関数

### Concrete Test Cases (`effectUtils.test.ts`)
- `hasActiveEffect`: デフォルト設定では `false`、`highlight: true` や `scale: 1.5` で `true`
- `toggleSelection`: 単一選択時は置き換わり、複数選択時はトグルされる
- `applyEffectPatch`: 複数 ID を指定して `color` や `blink` を一括更新できる
- `interpolateObjects`: スライド境界を跨ぐ時刻で正しい `slideIndex` と補間座標が返る

---

### Phase 2: 4エリア UI コンポーネント群

### Target Files
- `src/features/effect-studio-demo/object-list-panel.tsx` [ADD]
- `src/features/effect-studio-demo/effect-preview-canvas.tsx` [ADD]
- `src/features/effect-studio-demo/effect-inspector-panel.tsx` [ADD]
- `src/features/effect-studio-demo/timeline-seek-bar.tsx` [ADD]

### Contract
1. `object-list-panel.tsx`:
   - 幅約 `260px` 固定の左パネル。現スライドの全オブジェクトを一覧表示。
   - `hasActiveEffect` が `true` のオブジェクトに「Effect」バッジを表示。
   - クリック時に `onSelect(id, e.ctrlKey || e.metaKey || e.shiftKey)` を呼び出す。
2. `effect-preview-canvas.tsx`:
   - ピッチ比率（16:9 / 緑系ピッチ背景）を維持した中央プレビュー。
   - `objects` を SVG/HTML 要素で描画し、各要素のクリックで `onSelect(id, multi)` を発火（再生中も選択枠を維持）。
   - `effect`（`highlight` の発光リング、`color`、`scale`、`blink` のアニメーション、`opacity`）をリアルタイムに見た目へ反映する。
3. `effect-inspector-panel.tsx`:
   - 幅約 `380px` 固定の右パネル。折りたたみなしで全パラメータ（強調トグル、カラー選択、サイズ倍率スライダー、点滅トグル、不透明度スライダー）を表示。
   - 上部に「コピー」「ペースト」「リセット」ボタンを常駐。未選択時は案内メッセージを表示。
   - 複数選択時は「N件選択中（一括適用）」を表示し、変更を全選択オブジェクトへ適用。
4. `timeline-seek-bar.tsx`:
   - 下部横幅いっぱいのタイムライン＆シークバー。
   - スライド区切りマーカー付きのレンジスライダー（ドラッグでリアルタイムに `onSeek`）。
   - 再生/停止ボタン（`Space`）、前シーン/次シーンボタン（`d` / `f`）、「現スライドループ再生」トグルを配置。

---

### Phase 3: 統合コンポーネント・ページルート・結合テスト

### Target Files
- `src/features/effect-studio-demo/effect-studio-demo.tsx` [ADD]
- `src/app/demo/effect-studio/page.tsx` [ADD]
- `src/features/effect-studio-demo/effect-studio-demo.test.tsx` [ADD]

### Contract
1. `effect-studio-demo.tsx` (`'use client'`):
   - `slides`, `currentTimeSec`, `isPlaying`, `isLoopCurrentSlide`, `selectedIds`, `copiedEffect` を `useState` で管理。
   - `requestAnimationFrame` で再生ループを回し、`isLoopCurrentSlide` が `true` の場合は現スライド末尾で先頭へループする。
   - `window` の `keydown` で `Space`（再生/停止）、`d`（前スライド）、`f`（次スライド）を処理（`input` / `textarea` フォーカス時は除外）。
   - 再生・停止・シークバー操作を行っても `selectedIds` と左右パネルは一切閉じない。
2. `src/app/demo/effect-studio/page.tsx`:
   - `EffectStudioDemo` をレンダリングする Next.js App Router ページ。
3. `EffectStudioDemo.test.tsx`:
   - 実コンポーネントをレンダリングし、以下を検証する（内部 `vi.mock` 禁止）：
     - 左リスト・中央プレビューのクリックで選択状態が同期し、右インスペクターに反映されること。
     - 右インスペクターの値変更が即座に反映され、左リストにエフェクトバッジが付くこと。
     - 「コピー」「ペースト」「リセット」が機能すること。
     - 再生ボタン押下やシーク操作後も選択状態と左右パネルが維持されること。
