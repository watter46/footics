# 戦術ボード ユビキタス言語・コード命名ギャップ一覧 (Tactical Glossary & Inventory)

本仕様書は、戦術ボード領域（`TASK-212a` 〜 `TASK-212o`）のリファクタリング完了時点における、**ユビキタス言語（UI・仕様書上の正式名称）**と**コード上の命名・ファイル配置に残存しているギャップ**を網羅した対照表である。
次期大規模リネームタスク群の入力（Single Source of Truth）として使用する。

---

## 1. ユビキタス言語 vs コード命名・配置ギャップ一覧

### ① 機能ディレクトリ名: `tactical-unified` (約 254 ファイル)
- **ユビキタス言語**: 戦術ボード (`tactical` / `tactical-board`)
- **現状のコード**: `src/features/tactical-unified/` 配下に約 254 ファイルが配置されており、旧統合移行期の `unified` が残存している。
- **次期タスク方針**: `src/features/tactical/` へディレクトリ名を統一し、全 `@/features/tactical-unified/` 参照を一括置換する。

### ② データモデル・UI用語: `Slide` vs `Scene` (100+ ファイル・永続化互換要)
- **ユビキタス言語**: シーン (`Scene`) — フェーズ（Phase）配下の1コマ。
- **現状のコード**: `Slide`, `slides`, `activeSlideId`, `SlideCard`, `SlideCommand`, `enforceSlideInvariants` 等、型定義・ストア・UI・テストの 100 以上のファイルで `Slide` が使用されている。
- **次期タスク方針**:
  - 型・ストア・UI・コマンドを `Scene` へ統一する。
  - **注意**: IndexedDB（Dexie `tacticalProjects`）および ZIP バックアップ（Manifest）に保存済みの既存データとの後方互換性を保つため、ACL/マイグレーション層での `slides` ➔ `scenes` 互換変換が必須となる。

### ③ 主要コンポーネント・プリセット定数名
| ユビキタス言語 | 現状のコード命名 | 配置パス | 次期タスク方針 |
|---|---|---|---|
| メインキャンバス (`MainCanvas`) | `FullTacticalCanvas` | `src/features/tactical-unified/core/FullTacticalCanvas.tsx` | `MainCanvas` (`main-canvas.tsx`) へ改名 |
| ツールバー (`Toolbar`) | `CoreDrawingToolbar` | `src/features/tactical-unified/panels/toolbar/core-drawing-toolbar.tsx` | `Toolbar` (`toolbar.tsx`) へ改名 |
| 境界線プリセット (`BoundaryPreset`) | `X_MEDIA_PRESETS` / `XMediaPresetKey` | `src/lib/types/tactical/primitives.ts` | `BOUNDARY_PRESETS` / `BoundaryPresetKey` へ改名（UI 側の `BoundaryPresetMenu` は `TASK-212o` で先行統一済み） |

### ④ `core/components/hud/` 内リーフファイル名群 (`*-hud.tsx`)
- **ユビキタス言語**: オブジェクトオプション (`ObjectOptions`)
- **現状のコード**: 親コンポーネントは `ObjectOptions` へ統一済みだが、`src/features/tactical-unified/core/components/hud/` 配下のリーフファイル群（`player-hud.tsx`, `arrow-hud.tsx`, `zone-hud.tsx`, `text-hud.tsx`, `boundary-hud.tsx` 等）およびディレクトリ名 `hud/` に旧称 `hud` が残存している。
- **次期タスク方針**: `object-options/` ディレクトリおよび `*-options.tsx` 命名へ段階的に統一する。

### ⑤ `src/lib/tactical/` 直下残存ファイル群（横断切り出し候補）
- **現状のコード**: `src/lib/tactical/` は 6 コンテキスト（`domain`, `acl`, `engine`, `compiler`, `export`, `shared`）へ集約されたが、以下のチーム・選手整形・ストレージ系ファイルが `src/lib/tactical/` 直下または旧来パスに残存している。
  - `formations.ts`（フォーメーション座標定義）
  - `chelsea-preset.ts`（初期プリセットデータ）
  - `teams-config.ts`（チーム設定）
  - `player-formatting.ts`（選手名・背番号フォーマット）
  - `tactical-storage.ts`（戦術プロジェクトストレージ）
- **次期タスク方針**: 戦術ボード純粋ドメインから独立した「チーム・選手マスター / ストレージ」横断モジュール（`src/lib/data/` または `src/lib/tactical/presets/` 等）への切り出し・整理を実施する。

---

## 2. 関連仕様書
- [戦術ボード仕様書 (tactical-board.md)](./tactical-board.md)
- [データモデル仕様書 (data-model.md)](../data-model.md)
- [技術スタック・ディレクトリ規約 (tech-stack.md)](../tech-stack.md)
