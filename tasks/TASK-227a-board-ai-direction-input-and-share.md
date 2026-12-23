# TASK-227a: ボード画面「AI 2.5D 演出指示」スキーマ・コマンド・エクスポート画面入力＆Share 送信

- **Status**: `DONE`
- **Commit**: `feat(tactical): add phase aiDirection schema, command, export modal input, and share payload passthrough`
- **Execution Waves**:
  - Wave 1: Phase 1 (domain schema, ACL, share payload)
  - Wave 2: Phase 2 (domain command & reducer, sequential after Wave 1)
  - Wave 3: Phase 3 (studio payload builder & export modal AI direction input, sequential after Wave 2)
- **Negative Contracts**:
  - `rg(src/features/tactical-unified): overlayOverrides|autoSlideLabelCard`
  - `rg(src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx): vi\.mock\(['"]@/`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **既存互換 100% 維持**: `aiDirection` は全層で `.optional()` とし、未指定・空文字・空白のみの場合は `undefined` として扱い、既存の `DomainTacticalProject` / `TacticalExportSharePayload` / 通常 2D 動画エクスポート挙動を一切変更しないこと。
  2. **`.strict()` ＋ ACL 完全透過**: `DomainTacticalPhaseSchema` の `.strict()` を維持し、`normalizePhases()`（`slide-normalizer.ts`）および `sharePayloadToNormalizedProject()`（`share-payload.ts`）で `aiDirection` が消失・Zod エラーにならないこと。
  3. **ボード作図領域の非侵害**: 演出指示の入力欄はエクスポート画面（`ExportModal` の `video` タブ）内のみに配置し、通常のボード画面ツールバー・サイドパネル・クイック編集 UI には一切追加しないこと。
  4. **プロジェクト自動保存との統合**: 演出指示は React ローカル state に閉じ込めず、ドメインコマンド `SET_PHASE_AI_DIRECTION` 経由で `DomainTacticalPhase.aiDirection` へ書き込むこと（ボード画面へ戻って選手マーカーを微調整しても内容が保持される）。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **文字数上限・正規化**: `aiDirection` の上限は `4000` 文字（`z.string().max(4000).optional()`）。`SET_PHASE_AI_DIRECTION` および `buildStudioExportPayload` では `value.trim().length === 0` のとき `undefined` に正規化し、未入力のキーを payload に出力しない（既存の厳密比較テストを破壊しない）。
  2. **Undo/Redo と保存状態**: `SET_PHASE_AI_DIRECTION` は `applyTacticalCommand` で対象フェーズのみをイミュータブル更新し `updatedAt` を更新する。入力欄のテキスト変更は `onChange` で即座にコマンド反映し、テストでも決定論的に検証可能とする。
  3. **Share Payload 出力条件**: `buildStudioExportPayload()` は `activePhase.aiDirection` をトリムし、非空文字列のときのみ `{ aiDirection: trimmed }` を出力オブジェクトへ含める。
- **Consumers (同期更新対象)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/acl/slide-normalizer.ts`
  - `src/lib/tactical/export/share-payload.ts`
  - `src/lib/tactical/domain/commands.ts`
  - `src/lib/tactical/domain/project-reducer.ts`
  - `src/features/tactical-unified/panels/export/build-studio-export-payload.ts`
  - `src/features/tactical-unified/panels/export/export-ai-direction-panel.tsx`
  - `src/features/tactical-unified/panels/export/export-modal-body.tsx`

## 2. Implementation Phases

### Phase 1: ドメインスキーマ・ACL 透過・Share Payload 拡張
- **Target Files**:
  - `[MODIFY]` `src/lib/types/tactical/domain-hierarchy.ts` (DomainTacticalPhaseSchema, L145-L157)
  - `[MODIFY]` `src/lib/tactical/acl/slide-normalizer.ts` (normalizePhases, L250-L295)
  - `[MODIFY]` `src/lib/tactical/export/share-payload.ts` (TacticalExportSharePayloadSchema, sharePayloadToNormalizedProject, L61-L148)
  - `[MODIFY]` `src/lib/tactical/export/__tests__/share-payload.test.ts`
- **Reference Files (Read-Only)**:
  - `src/lib/tactical/acl/legacy-project-translator.ts`
- **Contract**:
  ```ts
  // DomainTacticalPhaseSchema (domain-hierarchy.ts) に追加
  aiDirection: z.string().max(4000).optional(),

  // TacticalExportSharePayloadSchema & TacticalExportSharePayload (share-payload.ts) に追加
  aiDirection: z.string().max(4000).optional(),
  ```
  - 振る舞い仕様・境界条件:
    1. `normalizePhases()`（`slide-normalizer.ts`）は `p.aiDirection` が非空文字列（`typeof p.aiDirection === 'string' && p.aiDirection.trim().length > 0`）の場合に最大 4000 文字でスライスして保持し、それ以外は `undefined` を設定する。
    2. `sharePayloadToNormalizedProject()` は `payload.aiDirection` を生成する phase オブジェクトの `aiDirection` へ透過する。
    3. `TacticalExportSharePayloadSchema.safeParse()` は `aiDirection` が 4000 文字超なら失敗し、省略時・4000 文字以内なら成功する。
- **Concrete Test Cases**:
  - `src/lib/tactical/export/__tests__/share-payload.test.ts`（純粋関数 I/O）:
    - `case 1`: `aiDirection: 'スライド1で4-4-2ブロックを強調'` を含む payload を `TacticalExportSharePayloadSchema.parse()` ➔ `sharePayloadToNormalizedProject()` に通すと `project.phases[0].aiDirection` に同一文字列が保持される。
    - `case 2`: `aiDirection` 省略 payload は従来通り `project.phases[0].aiDirection === undefined` で正常パースされる。
    - `case 3`: 4001 文字の `aiDirection` は `TacticalExportSharePayloadSchema.safeParse().success === false`。
- **Verification**:
  - `bun run ai:check src/lib/types/tactical/domain-hierarchy.ts src/lib/tactical/acl/slide-normalizer.ts src/lib/tactical/export/share-payload.ts src/lib/tactical/export/__tests__/share-payload.test.ts`

### Phase 2: ドメインコマンド `SET_PHASE_AI_DIRECTION` ＆ リデューサー
- **Target Files**:
  - `[MODIFY]` `src/lib/tactical/domain/commands.ts` (TacticalCommand, L260-L294)
  - `[MODIFY]` `src/lib/tactical/domain/project-reducer.ts` (applyTacticalCommand, L210-L251)
  - `[ADD]` `src/lib/tactical/domain/__tests__/phase-ai-direction.test.ts` (~75 lines)
- **Reference Files (Read-Only)**:
  - `src/lib/types/tactical/domain-hierarchy.ts`
  - `src/lib/tactical/domain/project-reducer.ts`
- **Contract**:
  ```ts
  // TacticalCommand union (commands.ts) に追加
  | {
      readonly type: 'SET_PHASE_AI_DIRECTION';
      readonly phaseId: string;
      readonly aiDirection: string;
    }
  ```
  - 振る舞い仕様・境界条件:
    1. `applyTacticalCommand()` で `command.type === 'SET_PHASE_AI_DIRECTION'` を処理する。
    2. 対象 `phaseId` に一致するフェーズが存在しない場合は元の `project` 参照をそのまま返す。
    3. `const trimmed = command.aiDirection.trim();` とし、`trimmed.length === 0` なら `aiDirection: undefined`（未設定化）、非空なら `command.aiDirection.slice(0, 4000)` を保存する（入力途中の末尾改行・スペースを壊さないよう非空時は生文字列を保持し、トリムは送出時のみ行う）。
    4. 対象フェーズ以外のフェーズ・スライド・選手・ボール参照は一切改変せず、`updatedAt` を `now` で更新する。
- **Concrete Test Cases**:
  - `src/lib/tactical/domain/__tests__/phase-ai-direction.test.ts`（純粋関数 I/O）:
    - `case 1`: `SET_PHASE_AI_DIRECTION` で指定フェーズの `aiDirection` が設定され、他フェーズや選手・ボールは不変、`DomainTacticalProjectSchema.safeParse()` が通る。
    - `case 2`: 空白のみ `'   \n  '` を渡すと `aiDirection` が `undefined` にクリアされる。
    - `case 3`: 4000 文字超の文字列を渡すと 4000 文字に切り詰められる。
    - `case 4`: 存在しない `phaseId` の場合は元の `project` 参照がそのまま返る。
- **Verification**:
  - `bun run ai:check src/lib/tactical/domain/commands.ts src/lib/tactical/domain/project-reducer.ts src/lib/tactical/domain/__tests__/phase-ai-direction.test.ts`

### Phase 3: Studio Payload ビルダー透過 ＆ エクスポート画面（Video タブ）入力 UI
- **Target Files**:
  - `[MODIFY]` `src/features/tactical-unified/panels/export/build-studio-export-payload.ts` (buildStudioExportPayload, L31-L64)
  - `[ADD]` `src/features/tactical-unified/panels/export/export-ai-direction-panel.tsx` (~75 lines)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/export-modal-body.tsx` (ExportModalBody, L15-L264)
  - `[MODIFY]` `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`
- **Reference Files (Read-Only)**:
  - `src/features/tactical-unified/panels/export/export-video-controls.tsx`
  - `src/features/tactical-unified/panels/export/use-export-share.ts`
  - `src/features/tactical-unified/stores/domain-selectors.ts`
- **Contract**:
  ```tsx
  // export-ai-direction-panel.tsx
  export interface ExportAiDirectionPanelProps {
    readonly value: string;
    readonly disabled: boolean;
    readonly onChange: (nextValue: string) => void;
  }
  export function ExportAiDirectionPanel(
    props: ExportAiDirectionPanelProps,
  ): React.JSX.Element;
  ```
  - 振る舞い仕様・境界条件:
    1. `buildStudioExportPayload()`: `selectDomainActivePhase(input.project, input.activePhaseId)` から `aiDirection` を取得し、`trimmed = activePhase?.aiDirection?.trim()` が非空のときのみ `aiDirection: trimmed` を返却オブジェクトに含める（空欄時はプロパティを付与しない）。
    2. `ExportAiDirectionPanel`:
       - ラベル「AI 2.5D 演出指示（空欄なら通常 2D）」＋文字数カウンタ（`{value.length} / 4000`）＋クリアボタン（非空時のみ表示）＋ `<textarea>`（`rows={2}`, `maxLength={4000}`, `placeholder="例: スライド1で4-4-2ブロックを強調、スライド2でハーフスペース侵入とパス矢印を追加"`, `aria-label="AI 2.5D 演出指示"`）を描画する。
       - ユーザー入力時は選択やドラッグを邪魔しないよう `select-text` を適用し、キーボードショートカット競合防止のため `onKeyDown={(e) => e.stopPropagation()}` を付与する。
    3. `ExportModalBody`:
       - `activeTab === 'video'` のときのみ、`ExportPreviewPlayer` の下（または上部のコンパクト領域）に `ExportAiDirectionPanel` を表示する（`image` / `json` タブでは非表示）。
       - `value={activePhase?.aiDirection ?? ''}`、`disabled={isBusy}`、`onChange` で `useDocumentStore((s) => s.dispatch)` を通じて `{ type: 'SET_PHASE_AI_DIRECTION', phaseId: activePhaseId, aiDirection: nextValue }` を発行する。
- **Concrete Test Cases**:
  - `src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`（実 `TacticalStoreProvider` 接続・内部 `vi.mock` 禁止）:
    - `case 1`: `video` タブ表示時に `aria-label="AI 2.5D 演出指示"` の入力欄が表示され、文字列入力で実 `documentStore` の対象フェーズ `aiDirection` が更新される。
    - `case 2`: `image` タブまたは `json` タブ表示時には `AI 2.5D 演出指示` の入力欄が表示されない。
    - `case 3`: `buildStudioExportPayload()` 純粋関数テストで、非空 `aiDirection` はトリムして出力に含め、空欄時は `aiDirection` キーが付与されないことを確認する。
- **Verification**:
  - `bun run ai:check src/features/tactical-unified/panels/export/build-studio-export-payload.ts src/features/tactical-unified/panels/export/export-ai-direction-panel.tsx src/features/tactical-unified/panels/export/export-modal-body.tsx src/features/tactical-unified/panels/export/__tests__/export-modal-body.test.tsx`
