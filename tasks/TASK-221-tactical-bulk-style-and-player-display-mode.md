# TASK-221: 戦術ボード一括スタイル（Color無し/枠線カラー）および個別DisplayMode設定

- **Status**: `DONE`
- **Commit**: `feat(tactical): default border off, bulk border/transparent color, and per-player display mode`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2, Phase 3, Phase 4 (parallel)
  - Wave 2: Phase 5 (sequential after Wave 1)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. `MarkerStyle.strokeWidth` は `0..5` の数値、`strokeColor` は `#RRGGBB` 形式を維持する（新規スキーマ破壊やDBマイグレーションは不要）。枠線OFFは `strokeWidth === 0`、枠線ONの標準太さは `strokeWidth === 2` とする。
  2. `MarkerStyle.transparentBackground` は `boolean | undefined` を維持する（背景塗りなし = `true`、塗りあり = `false`）。
  3. 4層コンポーネント境界（`src/features/tactical-unified/` 内にホスト固有API混入禁止）および内部モジュール `vi.mock` 禁止（実 `TacticalStoreProvider` 接続テスト）を厳守する。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **枠線デフォルトOFF**: すべての選手マーカー生成経路および `MarkerStyleSchema` のデフォルト `strokeWidth` を `0` に統一する。
  2. **Photo時枠線表示**: `PlayerMarkerCircle`（Konva）および `scene-graph-billboard-rasterizer`（Canvas2D Export）において、`insideContent === 'photo'` を理由とした枠線強制非表示を撤廃し、`isSelected` または `strokeWidth > 0` なら写真表示時でも枠線を描画する。
  3. **右パネル一括 `Color` / `Border`**: `FormationTeamToggle` の `Color` ボタンと同じ仕組み（ボタン＋インラインアコーディオン）で `Border` ボタンを追加する。アコーディオンは排他切替（`'none' | 'color' | 'border'`）。`Color` アコーディオンには「カラー無し（透明）」切替、`Border` アコーディオンには「枠線なし（OFF）」切替を各チームセクションに設ける。
  4. **`SET_TEAM_COLOR` との整合**: チームカラーを通常色へ変更した際は `transparentBackground: false` に戻す。
  5. **`Apply to All Slides in Phase`**: `activeTeam === 'both'` 時に Home / Away それぞれの代表選手スタイル（`insideContent`, `bottomLabel`, `sizeScale`, `strokeColor`, `strokeWidth`, `transparentBackground`）をチーム別に全スライドへ反映する。
  6. **個別マーカーHUD**: `PlayerInfoPopover`（`!isRing` 時）に Display Mode（`Num` / `Photo` / `Empty`）切替を追加。`PlayerHud` の枠線カラー `MiniColorPicker` で枠線OFF（`strokeWidth: 0`）切替と色選択時の自動ON（`strokeWidth: 2`）に対応する。
- **Consumers (同期更新対象)**:
  - `src/features/tactical-unified/panels/right-panel/formation-panel.tsx`
  - `src/features/tactical-unified/panels/right-panel/formation-team-toggle.tsx`
  - `src/features/tactical-unified/panels/right-panel/formation-team-color-picker.tsx`
  - `src/features/tactical-unified/core/components/hud/player-hud.tsx`
  - `src/features/tactical-unified/core/components/hud/player-info-popover.tsx`
  - `src/features/tactical-unified/core/components/hud/mini-color-picker.tsx`
  - `src/features/tactical-unified/objects/player/components/player-marker-circle.tsx`
  - `src/lib/tactical/export/scene-graph-billboard-rasterizer.ts`

## 2. Implementation Phases

### Phase 1: ドメイン型・デフォルト選手生成の枠線デフォルトOFF化
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/effect-config.ts` (MarkerStyleSchema, L59-L80)
  - `[MODIFY]` `src/lib/types/tactical/factory.ts` (DEFAULT_PLAYER_STYLE, L260-L272)
  - `[MODIFY]` `src/lib/tactical/domain/default-players.ts` (buildTeamPlayers, L30-L46)
  - `[MODIFY]` `src/lib/tactical/domain/formation-placement.ts` (DEFAULT_DOMAIN_MARKER_STYLE, L23-L33)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/__tests__/formation-placement.test.ts`
- **Contract**:
  ```ts
  // MarkerStyleSchema.shape.strokeWidth: z.number().min(0).max(5).default(0)
  // DEFAULT_PLAYER_STYLE.strokeWidth = 0
  // DEFAULT_DOMAIN_MARKER_STYLE.strokeWidth = 0
  // buildTeamPlayers().style.strokeWidth = 0
  ```
  - 振る舞い仕様・境界条件:
    1. 上記4箇所の `strokeWidth` デフォルト値を `2` から `0` に変更する（`strokeColor: '#ffffff'` は維持）。
    2. 他のプロパティ（`markerType`, `insideContent`, `bottomLabel`, `sizeScale` 等）は変更しない。
- **Concrete Test Cases**:
  - 既存テスト（`src/lib/tactical/__tests__/formation-placement.test.ts`）が `strokeWidth: 0` で通過すること。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/effect-config.ts src/lib/types/tactical/factory.ts src/lib/tactical/domain/default-players.ts src/lib/tactical/domain/formation-placement.ts src/lib/tactical/__tests__/formation-placement.test.ts`

### Phase 2: ACL・キャンバス生成の枠線デフォルトOFF化 & SET_TEAM_COLOR透明解除
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/acl/player-normalizer.ts` (normalizeMarkerStyle, L10-L62)
  - `[MODIFY]` `src/lib/tactical/acl/match-project-translator.ts` (buildTeamDomainPlayers, L74-L86)
  - `[MODIFY]` `src/features/tactical-unified/core/utils/canvas-drawing-factory.ts` (createPlayerMarkerEntity, L82-L108)
  - `[MODIFY]` `src/lib/tactical/domain/project-reducer.ts` (SET_TEAM_COLOR, L205-L229)
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/__tests__/domain-reducers.test.ts`
  - `src/lib/tactical/__tests__/acl-translators.test.ts`
- **Contract**:
  ```ts
  // normalizeMarkerStyle: strokeWidth 欠落時フォールバックを 0 に変更
  // buildTeamDomainPlayers: baseStyle.strokeWidth = 0
  // createPlayerMarkerEntity: style.strokeWidth = 0
  // SET_TEAM_COLOR: 対象チーム選手の style に { color: command.primary, transparentBackground: false } を設定
  ```
  - 振る舞い仕様・境界条件:
    1. `normalizeMarkerStyle` で `rawStyle` が未定義または `s.strokeWidth` が数値でない場合のデフォルトを `0` にする。明示的に `strokeWidth` が数値で渡された場合は `Math.max(0, Math.min(5, s.strokeWidth))` でそのまま維持する。
    2. `SET_TEAM_COLOR` 実行時、対象チーム（`pl.team === command.team`）の選手の `style` を `{ ...pl.style, color: command.primary, transparentBackground: false }` に更新する。
- **Concrete Test Cases**:
  - `src/lib/tactical/__tests__/domain-reducers.test.ts` / `src/lib/tactical/__tests__/acl-translators.test.ts` を実行し整合を確認する。
- **Verification**:
  - `bun run ai:check src/lib/tactical/acl/player-normalizer.ts src/lib/tactical/acl/match-project-translator.ts src/features/tactical-unified/core/utils/canvas-drawing-factory.ts src/lib/tactical/domain/project-reducer.ts src/lib/tactical/__tests__/domain-reducers.test.ts src/lib/tactical/__tests__/acl-translators.test.ts`

### Phase 3: Konva・Exportラスタライザの枠線描画（Photo時ON対応）
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/objects/player/components/player-marker-circle.tsx` (PlayerMarkerCircle, L14-L92)
  - `[MODIFY]` `src/features/tactical-unified/objects/player/components/__tests__/player-marker-circle.test.tsx` (L30-L105)
  - `[MODIFY]` `src/lib/tactical/export/scene-graph-billboard-rasterizer.ts` (L145-L170)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/effect-config.ts`
- **Contract**:
  ```ts
  // PlayerMarkerCircle:
  // const customStrokeWidth = player.style.strokeWidth ?? 0;
  // const strokeWidth = isSelected ? 3 : customStrokeWidth;
  // const stroke = isSelected ? '#60a5fa' : customStrokeWidth > 0 ? (player.style.strokeColor ?? '#ffffff') : 'transparent';
  // 写真クリップ半径: Math.max(0, radius - strokeWidth / 2)
  //
  // scene-graph-billboard-rasterizer:
  // const customStrokeWidth = player.style?.strokeWidth ?? 0;
  // if (isSelected || customStrokeWidth > 0) { ... stroke描画 ... }
  ```
  - 振る舞い仕様・境界条件:
    1. `PlayerMarkerCircle` で `insideContent === 'photo'` による枠線強制非表示を削除する。`strokeWidth === 0`（デフォルト）かつ非選択なら `stroke="transparent"`, `strokeWidth={0}` となる。
    2. `insideContent === 'photo'` でも `strokeWidth > 0` の場合は指定色・太さで枠線を描画する。写真クリップ半径を `Math.max(0, radius - strokeWidth / 2)` とし、写真で枠線が欠けないようにする。
    3. `scene-graph-billboard-rasterizer.ts` でも `!photoRendered && (!isPhotoMarker || isSelected)` の制約を外し、`isSelected || (player.style?.strokeWidth ?? 0) > 0` のとき枠線を描画する（Canvas2D は写真描画後に `ctx.stroke()` するためそのまま前面に描かれる）。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/objects/player/components/__tests__/player-marker-circle.test.tsx`:
    - `case 1`: `insideContent: 'photo'`, デフォルト `strokeWidth: 0`, 非選択 ➔ `strokeWidth === 0`, `stroke === 'transparent'`
    - `case 2`: `insideContent: 'photo'`, `strokeWidth: 2`, `strokeColor: '#eab308'`, 非選択 ➔ `strokeWidth === 2`, `stroke === '#eab308'`
    - `case 3`: `insideContent: 'photo'`, `isSelected: true` ➔ `strokeWidth === 3`, `stroke === '#60a5fa'`
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/objects/player/components/player-marker-circle.tsx src/features/tactical-unified/objects/player/components/__tests__/player-marker-circle.test.tsx src/lib/tactical/export/scene-graph-billboard-rasterizer.ts`

### Phase 4: 個別マーカーHUD（選手情報DisplayMode切替 & 枠線ON/OFF）
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/core/components/hud/mini-color-picker.tsx` (MiniColorPickerProps, MiniColorPicker, L26-L180)
  - `[MODIFY]` `src/features/tactical-unified/core/components/hud/player-info-popover.tsx` (PlayerInfoPopover, L45-L189)
  - `[MODIFY]` `src/features/tactical-unified/core/components/hud/player-hud.tsx` (PlayerHud, L45-L85)
  - `[MODIFY]` `src/features/tactical-unified/core/components/hud/__tests__/player-hud.test.tsx` (L85-L162)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/effect-config.ts`
- **Contract**:
  ```ts
  export interface MiniColorPickerProps {
    value: string;
    onChange: (color: string) => void;
    title: string;
    isRing?: boolean;
    allowNone?: boolean;
    isNone?: boolean;
    onSelectNone?: () => void;
    noneLabel?: string;
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `MiniColorPicker`: `allowNone` が `true` のとき、ポップオーバー上部に「なし (OFF)」ボタン（`noneLabel ?? '枠線なし (OFF)'`）を表示し、クリックで `onSelectNone?.()` とポップオーバー閉じを実行。トリガーボタンは `isNone` が `true` のとき斜線付き半透明リング表示にしてOFF状態が判別できるようにする。
    2. `PlayerHud`: 枠線カラーの `MiniColorPicker` に `allowNone`, `isNone={(player.style?.strokeWidth ?? 0) === 0}`, `onSelectNone`（`strokeWidth: 0` 更新）を渡す。色選択時の `onChange` では `strokeColor` に加えて `strokeWidth: (player.style?.strokeWidth ?? 0) > 0 ? player.style.strokeWidth : 2` を設定し自動で枠線ONにする。
    3. `PlayerInfoPopover`: `!isRing` のとき、`ラベル表示` の上に `表示モード`（`Num` / `Photo` / `Empty`、各 `aria-label="表示モード Num"` / `"表示モード Photo"` / `"表示モード Empty"`）の3択ボタンを追加し、クリックで `updateMarker(player.id, { style: { ...player.style, insideContent: mode } })` を実行する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/core/components/hud/__tests__/player-hud.test.tsx`（実 `TacticalStoreProvider` 接続）:
    - `case 1`: 選手情報ポップオーバーを開き `表示モード Photo` / `表示モード Empty` / `表示モード Num` をクリック ➔ 該当選手の `style.insideContent` が `'photo'` / `'none'` / `'number'` に更新されること
    - `case 2`: 枠線カラー `MiniColorPicker` で色を選択 ➔ `style.strokeColor` が更新され `style.strokeWidth` が `2`（ON）になること。その後「枠線なし (OFF)」をクリック ➔ `style.strokeWidth` が `0` になること
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/core/components/hud/mini-color-picker.tsx src/features/tactical-unified/core/components/hud/player-info-popover.tsx src/features/tactical-unified/core/components/hud/player-hud.tsx src/features/tactical-unified/core/components/hud/__tests__/player-hud.test.tsx`

### Phase 5: 右パネル一括設定（Color「カラー無し」& Border枠線カラー一括設定）
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/right-panel/formation-team-color-picker.tsx` (FormationTeamColorPickerProps, FormationTeamColorPicker, L1-L62)
  - `[MODIFY]` `src/features/tactical-unified/panels/right-panel/formation-team-toggle.tsx` (FormationTeamToggleProps, FormationTeamToggle, L8-L285)
  - `[MODIFY]` `src/features/tactical-unified/panels/right-panel/formation-panel.tsx` (FormationPanel, L70-L200)
  - `[ADD]` `src/features/tactical-unified/panels/right-panel/__tests__/formation-panel-bulk-style.test.tsx` (~160 lines)
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/right-panel/color-input.tsx`
- **Contract**:
  ```ts
  export interface FormationTeamColorPickerProps {
    activeTeam: 'home' | 'away' | 'both';
    homeColor: string;
    awayColor: string;
    onColorChange: (team: 'home' | 'away', color: string) => void;
    labelPrefix?: string; // default: 'Team Color' (Border時は 'Border Color')
    homeIsNone?: boolean;
    awayIsNone?: boolean;
    onSelectNone?: (team: 'home' | 'away') => void;
    noneLabel?: string; // e.g. 'カラー無し (透明)' / '枠線なし (OFF)'
  }
  ```
  - 振る舞い仕様・境界条件:
    1. `FormationTeamColorPicker`: `onSelectNone` が渡された場合、Home / Away それぞれのセクション内に `noneLabel` ボタンを表示し、選択中（`homeIsNone` / `awayIsNone`）はアクティブスタイルで強調する。右上の HEX 表示も `isNone` 時は `'NONE'` 表示にする。
    2. `FormationTeamToggle`: 2段目に `Color` ボタンと並べて同じ仕組みの `Border` ボタン（`aria-label="Border Color"`）を配置する。アコーディオン状態は `activePicker: 'none' | 'color' | 'border'` で排他制御する。`Border` ボタンのドットは枠線OFF時（`strokeWidth === 0`）は破線/斜線の空ドット、ON時は枠線色を表示する。`Color` ボタンのドットもカラー無し（`transparentBackground === true`）時は空ドット表示にする。
    3. `FormationPanel`:
       - Home / Away それぞれの代表選手から `homeIsTransparent`, `awayIsTransparent`, `homeStrokeColor`, `awayStrokeColor`, `homeStrokeOff`, `awayStrokeOff` を算出する。
       - `Color` で「カラー無し」選択時: 対象チーム（`home` または `away`）の全選手に `transparentBackground: true` を適用する。
       - `Color` で色選択時: `SET_TEAM_COLOR` をディスパッチする（Phase 2 により `transparentBackground: false` へ自動復帰）。
       - `Border` で色選択時: 対象チームの全選手に `{ strokeColor: color, strokeWidth: 2 }` を適用する。
       - `Border` で「枠線なし」選択時: 対象チームの全選手に `{ strokeWidth: 0 }` を適用する。
       - `Apply to All Slides in Phase`: `activeTeam === 'both'` のときは Home と Away それぞれで `APPLY_PLAYER_STYLE_TO_PHASE_SLIDES` をディスパッチし、`insideContent`, `bottomLabel`, `sizeScale`, `strokeColor`, `strokeWidth`, `transparentBackground` を全スライドへ反映する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/right-panel/__tests__/formation-panel-bulk-style.test.tsx`（実 `TacticalStoreProvider` 接続）:
    - `case 1`: `Color` アコーディオンで Home の「カラー無し」をクリック ➔ Home 選手の `transparentBackground` が `true` になり、Away 選手は変化しないこと。再度色を選択すると `transparentBackground: false` かつ `color` が更新されること
    - `case 2`: `Border` アコーディオンを開き、Home / Away / Both 各モードで枠線カラーを変更 ➔ 対象チーム選手の `strokeColor` が指定色・`strokeWidth` が `2` になること
    - `case 3`: `Border` アコーディオンで「枠線なし」をクリック ➔ 対象チーム選手の `strokeWidth` が `0` に戻ること
    - `case 4`: `Apply to All Slides in Phase` をクリック ➔ フェーズ内他スライドの選手にも枠線カラー・枠線ON/OFF・背景透明状態が反映されること
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/right-panel/formation-team-color-picker.tsx src/features/tactical-unified/panels/right-panel/formation-team-toggle.tsx src/features/tactical-unified/panels/right-panel/formation-panel.tsx src/features/tactical-unified/panels/right-panel/__tests__/formation-panel-bulk-style.test.tsx`
