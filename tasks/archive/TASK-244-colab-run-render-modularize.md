# TASK-244: `colab/run_render.py`（542 行）の責務別モジュール分割と単体テスト整備

- **Status**: `DONE`
- **Commit**: `refactor(colab): modularize run_render.py into focused render_lib modules`
- **Execution Waves**:
  - Wave 1: Phase 1, Phase 2 (parallel)
  - Wave 2: Phase 3 (sequential after Wave 1)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **Colab ノートブック呼び出し互換の完全維持**: `colab/render_video.ipynb` を一切変更せず、以下の既存呼び出しがそのまま動作すること:
     - `sys.path.insert(0, str(repo_dir / 'colab'))`
     - `import run_render; importlib.reload(run_render)`
     - `run_render.main(input_source=..., footics_base_url=..., share_id=..., drive_remote_dir=..., rclone_token_b64=..., image_format=..., crf=..., repo_dir=...)`
  2. **シークレット保護の不変条件**: `rclone_token_b64` や OAuth トークンをログ・エラーメッセージ・通知本文へ絶対に平文出力しない（現行のマスク処理を維持）。
  3. **300 行ハード上限**: 分割後の `colab/run_render.py` および `colab/render_lib/*.py` をすべて 300 行以下にする。
  4. **外部 Python パッケージ追加禁止**: Python 標準ライブラリ（および Colab 上で既に導入済みの `IPython` オプショナル import）のみを使用する。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **同一 Colab ランタイム再実行時の `importlib.reload` 安全性**: `render_video.ipynb` は `importlib.reload(run_render)` のみ実行するため、`colab/run_render.py` モジュールロード時に既に `sys.modules` に存在する `render_lib.io_and_notify` / `render_lib.render_and_verify` を `importlib.reload` して最新コードを反映させる。
  2. **2 モジュール + 薄いエントリ構成**:
     - `colab/render_lib/io_and_notify.py`: シークレットマスク・rclone 認証/実行・Share API / Google Drive からの入力取得（`resolve_input_payload`）・Colab 通知/ログ出力
     - `colab/render_lib/render_and_verify.py`: サブプロセス実行・Node/Remotion 環境セットアップ・MP4 レンダリング（`render_mp4`）・ffprobe/ffmpeg 出力検証・アップロード検証（`upload_and_verify`）
     - `colab/run_render.py`: 公開エントリ `main(...)` のオーケストレーションおよび既存公開ヘルパーの再公開（<=150 行）

- **Consumers (同期更新対象)**:
  - `colab/run_render.py`
  - `colab/render_video.ipynb`（参照のみ・変更不要）

## 2. Implementation Phases

### Phase 1: 認証・入力取得・通知モジュール（`render_lib/io_and_notify.py`）分離
- **Target Files**:
  - `[ADD]` `colab/render_lib/__init__.py` (~10 lines)
  - `[ADD]` `colab/render_lib/io_and_notify.py` (~260 lines)
- **Reference Files (Read-Only)**:
  - `colab/run_render.py`
- **Contract**:
  ```python
  # colab/render_lib/io_and_notify.py
  JST: timezone
  def redact_secrets(text: str, secrets: Sequence[str]) -> str: ...
  def run_rclone(args: Sequence[str], rclone_env: dict[str, str], secrets: Sequence[str], ...) -> subprocess.CompletedProcess[str]: ...
  def resolve_input_payload(...) -> tuple[Path, str, str]: ...
  def notify_colab(title: str, body: str, is_error: bool = False) -> None: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `colab/run_render.py` L1-L294 相当（タイムゾーン `JST`、シークレットマスク、rclone トークン復号・設定、Colab ブラウザ通知、`run_rclone`、Share API / Drive 入力取得 `resolve_input_payload`）を振る舞い無改変で `io_and_notify.py` へ移設する。
    2. 関数シグネチャ・エラー時のシークレットマスク・HTTP タイムアウト・リトライ動作をそのまま維持し、300 行以下に収める。
- **Concrete Test Cases**:
  - Phase 3 の `colab/test_run_render.py` から直接 import して単体検証する。
- **Verification**:
  - `python3 -m py_compile colab/render_lib/__init__.py colab/render_lib/io_and_notify.py`

### Phase 2: Remotion 構築・MP4 描画・検証モジュール（`render_lib/render_and_verify.py`）分離
- **Target Files**:
  - `[ADD]` `colab/render_lib/render_and_verify.py` (~260 lines)
- **Reference Files (Read-Only)**:
  - `colab/run_render.py`
- **Contract**:
  ```python
  # colab/render_lib/render_and_verify.py
  def ensure_studio_environment(studio_dir: Path) -> None: ...
  def render_mp4(studio_dir: Path, props_path: Path, output_mp4: Path, image_format: str, crf: int) -> None: ...
  def upload_and_verify(...) -> float: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `colab/run_render.py` L295-L458 相当（シェルコマンド実行ヘルパー、Node/npm/Remotion 環境構築、`render_mp4`、ffprobe/ffmpeg 動画整合検証、`upload_and_verify`）を振る舞い無改変で `render_and_verify.py` へ移設する。
    2. 依存が必要な `run_rclone` / `redact_secrets` 等は `render_lib.io_and_notify` から明示 import し、300 行以下に収める。
- **Concrete Test Cases**:
  - Phase 3 の `colab/test_run_render.py` から直接 import して単体検証する。
- **Verification**:
  - `python3 -m py_compile colab/render_lib/render_and_verify.py`

### Phase 3: `colab/run_render.py` ファサード縮約と Python 単体テスト追加
- **Target Files**:
  - `[MODIFY]` `colab/run_render.py` (<=150 lines)
  - `[ADD]` `colab/test_run_render.py` (~100 lines)
- **Reference Files (Read-Only)**:
  - `colab/render_video.ipynb`
  - `colab/render_lib/io_and_notify.py`
  - `colab/render_lib/render_and_verify.py`
- **Contract**:
  ```python
  # colab/run_render.py
  def main(
      input_source: str = 'share',
      footics_base_url: str = 'https://footics.watool.workers.dev/',
      share_id: str = '',
      drive_remote_dir: str = 'gdrive:footics-render',
      rclone_token_b64: str = '',
      image_format: str = 'png',
      crf: int = 18,
      repo_dir: str = '/content/footics',
  ) -> Path: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `colab/run_render.py` は `render_lib.io_and_notify` と `render_lib.render_and_verify` を import し、`importlib.reload(run_render)` 実行時にサブモジュールも最新化されるようリロード対応する。
    2. `main(...)` のキーワード引数名・既定値・処理順序（rclone 準備→入力取得→studio 環境構築→`render_mp4`→`upload_and_verify`→成功/失敗通知）を既存と 100% 一致させる。
    3. `colab/run_render.py` および `colab/render_lib/*.py` の全ファイルが 300 行以下であること。
- **Concrete Test Cases**:
  - `colab/test_run_render.py`（標準ライブラリ `unittest`、外部ネットワーク/rclone 実行なし）:
    - `inspect.signature(run_render.main)` が `render_video.ipynb` から渡される全 8 キーワード引数（`input_source`, `footics_base_url`, `share_id`, `drive_remote_dir`, `rclone_token_b64`, `image_format`, `crf`, `repo_dir`）を受け付けること。
    - `importlib.reload(run_render)` がエラーなく完了すること。
    - シークレットマスク関数がトークン文字列を `[REDACTED]` へ置換し、空文字シークレットでは本文を壊さないこと。
    - `colab/run_render.py`, `colab/render_lib/io_and_notify.py`, `colab/render_lib/render_and_verify.py` がそれぞれ 300 行以下であること。
- **Verification**:
  - `python3 -m py_compile colab/run_render.py colab/test_run_render.py`
  - `python3 -m unittest -v colab/test_run_render.py`
