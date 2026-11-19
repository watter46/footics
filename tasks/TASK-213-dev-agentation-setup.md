# TASK-213: 開発環境限定 Agentation 導入

- **Status**: `DONE`
- **Commit**: `chore(dev): add agentation overlay for development only`
- **Execution Waves**:
  - Wave 1: Phase 1
  - Wave 2: Phase 2

## 1. Architectural Invariants & Design Decisions
- 開発環境（`process.env.NODE_ENV === 'development'`）限定で `agentation` の `<Agentation />` を描画するラッパーコンポーネントを作成し、`src/app/layout.tsx` に配置する。
- `extension/` 側および本番ビルドには一切含めない。
- **Negative Contracts**:
  - `rg: agentation extension/`
  - `absent: extension/src/components/Agentation`

## 2. Phases

### Phase 1: Agentation 開発専用ラッパー作成
- **Target Files**:
  - `[ADD]` `src/components/dev/agentation-dev-overlay.tsx`
  - `[ADD]` `src/components/dev/agentation-dev-overlay.test.tsx`
- **Contract**:
  - `'use client';` を先頭に記述する（`next/dynamic` の `ssr: false` は Client Component でのみ許可されるため）。
  - `next/dynamic` を使用し、`() => import('agentation').then((m) => m.Agentation)` を `{ ssr: false }` で定義する。
  - `export function AgentationDevOverlay()` は `process.env.NODE_ENV !== 'development'` の場合 `null` を返し、`development` 時のみ `<AgentationDynamic />` を返す。
- **Concrete Test Cases**:
  - `NODE_ENV` が `'production'` または `'test'` のとき、`AgentationDevOverlay` が `null`（空の描画）を返すこと。
  - `NODE_ENV` が `'development'` のとき、クラッシュせず描画されること。
- **Verification**:
  - Target Files に対して `bun run ai:check` を実行する。

### Phase 2: RootLayout への配置
- **Target Files**:
  - `[MODIFY]` `src/app/layout.tsx`
- **Contract**:
  - `AgentationDevOverlay`（`@/components/dev/agentation-dev-overlay`）をインポートし、`<body>` 内の `<Toaster />` の直後に `<AgentationDevOverlay />` を配置する。
- **Verification**:
  - Target Files に対して `bun run ai:check` を実行する。
