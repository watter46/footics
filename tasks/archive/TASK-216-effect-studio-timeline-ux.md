# TASK-216: Effect Studio Demo タイムライン UX 刷新

- **Status**: `DONE`
- **Commit**: `feat(effect-studio-demo): redesign timeline with full-width scene bands, in-bar labels, selection-only delete, and wheel zoom`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
  - Wave 3: Phase 4 (sequential after Wave 2)
- **Negative Contracts**:
  - `rg(src/features/effect-studio-demo): エフェクトトラック`
  - `rg(src/features/effect-studio-demo): TIMELINE_SIDEBAR_WIDTH_PX`
  - `rg(src/features/effect-studio-demo): clampEffectSpanToSlide`
  - `rg(src/features/effect-studio-demo): onResizeEnd=\{\(\) => \{\}\}`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. プレビューでのオブジェクト選択、右インスペクターからのエフェクト追加・設定変更、コピー／ペースト／リセット、再生・停止・シーク・現スライドループ再生、および `resolveActiveEffectsAtTime` による発動時間帯判定を壊さないこと。
  2. `src/features/effect-studio-demo/` 以外のドメイン・画面には一切変更を加えないこと。
  3. テストでは内部モジュールの `vi.mock` を使用せず、純粋関数 I/O テストと実 `EffectStudioDemo` 結合テストのみで構成すること。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **左サイドバー完全廃止**: `TIMELINE_SIDEBAR_WIDTH_PX`・左サイドバー列・「エフェクトトラック」見出しを完全撤去し、`sidebarWidth={0}` の全幅タイムラインとする。
  2. **シーン境界跨ぎ許可＋吸着維持**: `clampEffectSpanToSlide` を完全廃止し、タイムライン全体 `[0, totalDurationSec]` に収める `clampEffectSpanToRange` へ置換する。スライド境界・再生ヘッド・0.1秒刻みスナップは維持する。
  3. **バー内ラベル・視覚的リサイズハンドル・選択時のみ削除ボタン**: `EffectTrackRow` は `rowSidebarStyle` を廃止し、バー本体に `${effect.targetLabel} / ${EFFECT_TYPE_LABELS[effect.type]}` を表示する。左右端に視覚的リサイズつまみ（`data-resize-handle="start"` / `"end"`, `pointer-events-none`）を配置し、削除ボタンは `isSelected === true` のときのみバー内に表示する（`onPointerDown` と `onClick` で `stopPropagation()`）。
  4. **ホイール直接ズーム＆横パンと `dnd-timeline` 統合**: `TimelineContext` は `TimelineBoard` 内に統合し、`onDragEnd` / `onResizeEnd` に実ハンドラを直結してダミー `onResizeEnd={() => {}}` および `useTimelineMonitor` を廃止する。また `usePanStrategy` には no-op を渡して `dnd-timeline` 既定の `Ctrl+wheel` 動作を無効化し、タイムライン領域（`data-testid="timeline-viewport"`）に `{ passive: false }` ネイティブ `wheel` リスナーを登録して、通常ホイール＝カーソル位置基準ズーム（`zoomRangeAtPointer`）、`Shift + ホイール` または横スクロール（`|deltaX| > |deltaY|`）＝横パン（`panRangeByDelta`）を行う。「拡大」「縮小」ボタンは撤去し「全体」ボタンと現在レンジ表示のみ残す。
- **Consumers (同期更新対象)**:
  - `src/features/effect-studio-demo/effectUtils.ts`
  - `src/features/effect-studio-demo/effectUtils.test.ts`
  - `src/features/effect-studio-demo/timeline-track-row.tsx`
  - `src/features/effect-studio-demo/timeline-board.tsx`
  - `src/features/effect-studio-demo/timeline-seek-bar.tsx`
  - `src/features/effect-studio-demo/effect-studio-demo.test.tsx`

## 2. Implementation Phases

### Phase 1: タイムライン純粋関数群の刷新（全体クランプ・ポインタ基準ズーム・横パン）
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/effectUtils.ts` (`clampEffectSpanToSlide`, L123-L173)
  - `[MODIFY]` `src/features/effect-studio-demo/effectUtils.test.ts` (`clampEffectSpanToSlide` テスト群, L79-L139)
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/types.ts`
- **Contract**:
  ```ts
  export interface TimelineRangeMs {
    start: number;
    end: number;
  }

  export function clampEffectSpanToRange(
    span: TimeSpanSec,
    totalDurationSec: number,
    minDurationSec?: number,
    mode?: 'move' | 'resize-start' | 'resize-end',
  ): TimeSpanSec;

  export function clampRangeToTotal(
    range: TimelineRangeMs,
    totalMs: number,
  ): TimelineRangeMs;

  export function zoomRangeAtPointer(
    range: TimelineRangeMs,
    totalMs: number,
    minVisibleMs: number,
    anchorRatio: number,
    zoomFactor: number,
  ): TimelineRangeMs;

  export function panRangeByDelta(
    range: TimelineRangeMs,
    totalMs: number,
    deltaMs: number,
  ): TimelineRangeMs;
  ```
  - 振る舞い仕様・境界条件:
    1. `clampEffectSpanToSlide` を削除し、`clampEffectSpanToRange` へ完全置換する（デフォルト `minDurationSec = 0.2`, `mode = 'move'`）。
    2. `clampEffectSpanToRange`: `[0, totalDurationSec]` 内に収める（シーン境界は跨げる）。`totalDurationSec <= 0` なら `{ startSec: 0, endSec: 0 }`。`effectiveMin = Math.min(minDurationSec, totalDurationSec)`。`mode === 'move'` は元の長さを維持して `[0, totalDurationSec]` 内にシフト、`resize-start` は `endSec` 基準で `startSec` を `[0, endSec - effectiveMin]` に制限、`resize-end` は `startSec` 基準で `endSec` を `[startSec + effectiveMin, totalDurationSec]` に制限。結果は `roundToMillis` で丸める。
    3. `clampRangeToTotal`: `totalMs <= 0` なら `{ start: 0, end: 0 }`。`start = Math.max(0, Math.min(range.start, totalMs))`, `end = Math.max(start, Math.min(range.end, totalMs))`、もし `end <= start` なら `{ start: 0, end: totalMs }`。
    4. `zoomRangeAtPointer`: `anchorRatio` を `[0, 1]` にクランプ。`currentSpan = range.end - range.start`、`anchorTime = range.start + currentSpan * clampedRatio`、`nextSpan = Math.min(totalMs, Math.max(Math.min(totalMs, minVisibleMs), currentSpan * zoomFactor))`。`nextStart = anchorTime - nextSpan * clampedRatio`、`nextEnd = nextStart + nextSpan` とし、`nextStart < 0` なら `0` 寄せ、`nextEnd > totalMs` なら `totalMs` 寄せで幅を維持して `[0, totalMs]` に収める。
    5. `panRangeByDelta`: `span = Math.min(totalMs, Math.max(0, range.end - range.start))` を維持しつつ、`nextStart = Math.max(0, Math.min(totalMs - span, range.start + deltaMs))`、`nextEnd = nextStart + span` を返す。
- **Concrete Test Cases**:
  - `src/features/effect-studio-demo/effectUtils.test.ts`（純粋関数 I/O テスト）:
    - `clampEffectSpanToRange`: シーン境界を跨ぐ区間 `{ startSec: 1.5, endSec: 4.5 }` (`totalDurationSec = 9`) がクランプされずそのまま返ること。
    - `clampEffectSpanToRange`: 負値・`totalDurationSec` 超過時は `mode='move'` で長さを維持して補正され、`resize-start` / `resize-end` で `minDurationSec` 未満が補正されること。
    - `zoomRangeAtPointer`: `range={start:0,end:9000}`, `anchorRatio=0.25`, `zoomFactor=0.5` のとき、ズーム後の `next.start + (next.end - next.start) * 0.25` がズーム前の `2250` と一致すること。最小幅 `minVisibleMs` および全体幅 `totalMs` 境界を超えないこと。
    - `panRangeByDelta`: 左端 `0` 未満・右端 `totalMs` 超過時に表示幅 `end - start` を保ったまま境界に収まること。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/effectUtils.ts src/features/effect-studio-demo/effectUtils.test.ts`

### Phase 2: エフェクトトラック行の全幅化・バー内ラベル・リサイズハンドル・選択時削除ボタン
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/timeline-track-row.tsx` (`EffectTrackItem`, `EffectTrackRow`, L8-L159)
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/dummyData.ts`
  - `src/features/effect-studio-demo/types.ts`
- **Contract**:
  ```ts
  export interface EffectTrackRowProps {
    effect: DemoEffectItem;
    isSelected: boolean;
    slideMarkersMs: number[];
    currentTimeMs: number;
    onSelect: (effectId: string) => void;
    onDelete: (effectId: string) => void;
  }

  export function EffectTrackRow(props: EffectTrackRowProps): JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `useRow` の `rowSidebarStyle` および左サイドバー DOM（常時表示ラベルボタン・常時表示削除ボタン）を完全削除し、行全体がトラック幅 100% となるようにする。
    2. `EffectTrackItem` は `useItem({ id: effect.id, span, resizeHandleWidth: 12 })` を使用し、ルート要素に `data-testid={`effect-bar-${effect.id}`}` と `data-selected={isSelected ? 'true' : 'false'}` を付与する。
    3. バー本体に `label = `${effect.targetLabel} / ${EFFECT_TYPE_LABELS[effect.type]}`` を表示し、`title={`${label} (${effect.startSec.toFixed(1)}s–${effect.endSec.toFixed(1)}s)`}` を設定する。
    4. バーの左右端に視覚的なリサイズハンドル（`data-resize-handle="start"` / `data-resize-handle="end"`, `pointer-events-none`, 縦線つまみ＋ホバー時強調表示）を配置し、バー本体にはホバー時の横伸縮認識を助ける `group` スタイルを適用する。
    5. 削除ボタン（`type="button"`, `aria-label={`${label} を削除`}`）は **`isSelected === true` のときのみ**バー内に描画する。押下時のドラッグ競合を防ぐため、`onPointerDown={(e) => e.stopPropagation()}` および `onClick={(e) => { e.stopPropagation(); onDelete(effect.id); }}` を必ず設定する。
    6. 行背景は透過ベースとし、選択時のみ薄いハイライト（`bg-sky-500/10`）、ホバー時は `hover:bg-slate-900/40` とする（背後のシーン交互配色帯が見えるようにする）。
- **Concrete Test Cases**:
  - Phase 4 の `effect-studio-demo.test.tsx` にてバー内ラベル・リサイズハンドル・選択時のみ削除ボタン表示＆削除動作を統合検証する。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/timeline-track-row.tsx`

### Phase 3: 全幅タイムラインボード・シーン交互背景・ホイールズーム＆横パン
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/timeline-board.tsx` (`TimelineBoard`, L17-L216)
  - `[MODIFY]` `src/features/effect-studio-demo/timeline-seek-bar.tsx` (`TimelineSeekBar`, L8-L225)
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/effectUtils.ts`
  - `src/features/effect-studio-demo/timeline-track-row.tsx`
- **Contract**:
  ```ts
  export interface SlideBand {
    id: string;
    label: string;
    startMs: number;
    endMs: number;
    index: number;
  }

  export interface TimelineBoardProps {
    slides: DemoSlide[];
    effects: DemoEffectItem[];
    selectedEffectId: string | null;
    currentTimeSec: number;
    totalDurationSec: number;
    range: TimelineRangeMs;
    snapTargetsSec: number[];
    slideBands: SlideBand[];
    onRangeChanged: (updateFn: (prev: TimelineRangeMs) => TimelineRangeMs) => void;
    onSeek: (timeSec: number) => void;
    onSelectEffect: (effectId: string) => void;
    onUpdateEffectSpan: (effectId: string, startSec: number, endSec: number) => void;
    onDeleteEffect: (effectId: string) => void;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. **`timeline-board.tsx`**:
       - `TIMELINE_SIDEBAR_WIDTH_PX` および「エフェクトトラック」見出しを完全削除する。
       - `TimelineContext` を `TimelineBoard` 内に統合し、`sidebarWidth={0}`, `resizeHandleWidth={12}`, `usePanStrategy={NOOP_PAN_STRATEGY}`（空関数定数）を指定し、`onDragEnd` と `onResizeEnd` へ `event.active.data.current?.getSpanFromDragEvent?.(event)` / `getSpanFromResizeEvent?.(event)` を使う実ハンドラを直結する（ダミー `onResizeEnd={() => {}}` と `useTimelineMonitor` を完全撤去）。
       - `commitSpan` では `getSlideTimeRange` / `clampEffectSpanToSlide` の呼び出しを撤去し、`clampEffectSpanToRange(span, totalDurationSec, MIN_EFFECT_DURATION_SEC, mode)` で全体 `[0, totalDurationSec]` 内にクランプする（`snapTimeSec` による吸着は維持）。
       - ヘッダーおよびトラック行エリアの背後に `slideBands` に基づくシーン交互配色帯（偶数／奇数シーンで薄い交互背景色 `bg-slate-900/40` / `bg-slate-800/30` 等＋境界縦線＋ヘッダー上部シーン名ラベル）を全幅描画する。
    2. **`timeline-seek-bar.tsx`**:
       - 「拡大」「縮小」ボタンとローカル `zoomBy` / `clampRangeToTotal` を削除し、`effectUtils.ts` の `clampRangeToTotal` / `zoomRangeAtPointer` / `panRangeByDelta` を使用する。上部には「全体」リセットボタンと `data-testid="timeline-visible-range"` 表示のみ残す。
       - タイムラインラッパー要素（`data-testid="timeline-viewport"`）へ `useEffect` で `{ passive: false }` のネイティブ `wheel` リスナーを登録する：
         - `event.preventDefault()` でページスクロールを防止する。
         - `event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)` のときは横パン：`rawDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY`、`deltaMs = (rawDelta / Math.max(1, width)) * visibleSpan` を `panRangeByDelta` に渡す。
         - それ以外の通常ホイール回転はカーソル位置基準ズーム：`anchorRatio = width > 0 ? (event.clientX - rect.left) / width : 0.5`、`zoomFactor = event.deltaY < 0 ? 0.8 : 1.25` を `zoomRangeAtPointer(current, totalMs, MIN_VISIBLE_DURATION_MS, anchorRatio, zoomFactor)` に渡す。
- **Concrete Test Cases**:
  - Phase 4 の `effect-studio-demo.test.tsx` にてホイールズーム・見出し非表示・シーン帯描画・削除操作を統合検証する。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/timeline-board.tsx src/features/effect-studio-demo/timeline-seek-bar.tsx`

### Phase 4: Effect Studio Demo 結合テストの更新
- **Target Files**:
  - `[MODIFY]` `src/features/effect-studio-demo/effect-studio-demo.test.tsx` (`EffectStudioDemo` 結合テスト群, L6-L169)
- **Reference Files (Read-Only)**:
  - `src/features/effect-studio-demo/timeline-seek-bar.tsx`
  - `src/features/effect-studio-demo/timeline-track-row.tsx`
- **Contract**:
  - 既存の「拡大」「縮小」ボタン前提・常時表示削除ボタン前提のテストを新 UX 契約へ更新し、内部 `vi.mock` なしで実 `EffectStudioDemo` コンポーネントを検証する。
- **Concrete Test Cases**:
  - `src/features/effect-studio-demo/effect-studio-demo.test.tsx`（実 `EffectStudioDemo` 結合テスト、内部 `vi.mock` 禁止）:
    - `case 1`: 「エフェクトトラック」文字列が画面に表示されないこと。
    - `case 2`: エフェクトバー本体に `シュートコース / 伸長` 等のラベルが表示され、左右のリサイズハンドル（`[data-resize-handle="start"]` / `[data-resize-handle="end"]`）が描画されていること。
    - `case 3`: 未選択時は該当バーの削除ボタンが存在せず、バーをクリック選択すると削除ボタンが出現し、クリックで該当エフェクトのみ削除されること。
    - `case 4`: `timeline-viewport` 上で `fireEvent.wheel(viewport, { deltaY: -120 })` を発火すると `timeline-visible-range` が縮小（ズームイン）し、`deltaY: 120` で拡大（ズームアウト）、さらに「全体」ボタンで初期レンジへ戻ること。
    - `case 5`: 既存回帰（エフェクト未付与オブジェクト非表示、オブジェクト選択＋波紋追加、シークによる `data-effect-type` 適用/非適用、コピー／ペースト／リセット／再生）がすべて PASS すること。
- **Verification**:
  - `bun run ai:check src/features/effect-studio-demo/effect-studio-demo.test.tsx`
