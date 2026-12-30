---
description: "Footics 動画生成（video-studio）および Colab レンダリング（colab）の設計規約（層分離・決定論的描画・一方向依存・サイズ上限・外部契約維持）"
globs:
  - "video-studio/**"
  - "colab/**"
---
# 動画生成領域アーキテクチャ規約 (Video Render Architecture)

`video-studio/**` および `colab/**` を編集・作成する際は、本規約の6原則に従ってください。

---

## 1. 層分離（Pure Calculation / Shell / CLI）

- **禁止事項**: timeline / geometry / projection / layout / ai-director の純粋計算ロジックに `remotion`・DOM API・Node I/O（`fs`, `path`, `child_process` 等）を混入させること。
- **推奨構成**:
  - 純粋計算層（`timeline/`, `geometry/`, `projection.ts`, `layout/`, `ai-director/` 純粋ロジック）は入力を受け取り出力を返す純粋関数に徹する。
  - Remotion コンポーネント層は薄い描画シェルに徹する。
  - CLI エントリ（`*-cli.ts`）は引数解析と入出力のみを担う薄いシェルに徹する。

---

## 2. 決定論的レンダリング

- **禁止事項**: `Math.random()`、`Date.now()`、非決定的な `useEffect`、CSS アニメーション（`transition` / `@keyframes` 等）を動画描画に使用すること。
- **推奨構成**: 現在のフレーム番号と入力 props のみから、何度実行しても同一ピクセルを再現できる決定論的な描画を行う。

---

## 3. 一方向依存と `@/` エイリアス

- **禁止事項**:
  - `src/**` から `video-studio/**` への逆方向依存（`.dependency-cruiser.cjs` で機械遮断）。
  - `../../` 以上の深い相対インポート。
- **推奨構成**: `video-studio/src/**` から `src/lib/tactical/**`・`src/lib/types/tactical/**` への一方向参照のみ許可し、`@/` エイリアスを使用する。

---

## 4. ファイルサイズ上限と命名

- **禁止事項**:
  - テストファイルを除くソースファイルの 300 行超過。
  - 新規・分割ファイルでの PascalCase 命名。
  - 通常ファイル（`.ts` / `.tsx`）での `console.log`。
- **推奨構成**:
  - 新規・分割ファイルは Footics 本体と同じ `kebab-case` に統一する。
  - 標準出力が必要な CLI エントリ（`video-studio/src/**/*-cli.ts`）のみ `console.log` を許可する。

---

## 5. 外部契約・Colab 互換の維持

- **禁止事項**: 以下の外部契約パス・公開 IF を破壊的に変更すること。
  - `video-studio/` ディレクトリ名。
  - `video-studio/src/tactical-25d/projection.ts` の `pitchLocalToScreenNorm` export。
  - `video-studio/src/tactical-25d/ai-director/{extract-motion,apply-patch,render-stills,push-share}-cli.ts` のパス・CLI 引数・出力スキーマ。
  - `colab/render_video.ipynb` から呼ばれる `run_render.main(...)` の公開エントリと引数。

---

## 6. ディレクトリ構造の指針

`video-studio/src/tactical-25d/` 配下は以下の責務ディレクトリへ分離する。

- `components/` — Remotion 描画コンポーネント
- `timeline/` — フレーム・タイムライン計算
- `geometry/` — 座標・幾何計算
- `layout/` — バッジ・カード等の配置計算
- `theme/` — 色・タイポグラフィ・描画トークン
- `ai-director/` — モーション抽出・パッチ適用・静止画書き出し・Share 送信
