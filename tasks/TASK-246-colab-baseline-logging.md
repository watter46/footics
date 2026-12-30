# TASK-246: Colab レンダリング計測（8フェーズ）と Google Drive ログ自動保存

- **Status**: `DONE`
- **Commit**: `feat(colab): add phase timing logs and Drive log archival`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2 (sequential after Wave 1)
  - Wave 3: Phase 3 (sequential after Wave 2)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **非改変スコープの厳守**: `colab/render_video.ipynb`, `video-studio/**`, `colab/render_lib/io_and_notify.py`（既存 295 行）は一切変更しない。
  2. **レンダリング挙動の 100% 維持（最適化禁止）**: `IMAGE_FORMAT`, `CRF`, `npm ci`, `npx remotion browser ensure`, `npx remotion render` 引数・キャッシュ有無など現行処理を変えない。
  3. **ノートブック互換の維持**: `run_render.main(...)` のキーワード引数・既定値・戻り値（`remote_mp4: str`）・ブラウザ通知（`notify_browser`）・例外再送出を完全維持する。
  4. **300 行ハード上限**: `colab/run_render.py` および `colab/render_lib/*.py` の全ファイルを 300 行以下とする。
  5. **外部依存追加禁止**: Python 標準ライブラリ（および既存導入済み `requests` / オプショナル `IPython`）のみ使用する。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **シークレット二段マスク**: `io_and_notify.redact_secrets()` をそのまま再利用し、`run_logger.py` 側で ① JSON 構築前の全文字列フィールド（`error_message`, `traceback`, 出力行など）を再帰的にマスクし、② `json.dumps()` 後の JSON テキストおよび `.log` テキスト全文にも `redact_secrets()` を再適用する（JSON の `\"` エスケープによるすり抜け防止）。
  2. **`importlib.reload` 依存順序**: `colab/run_render.py` のモジュール読込時は必ず `io_and_notify` ➔ `run_logger` ➔ `render_and_verify` の順で `importlib.reload` する。
  3. **固定 8 フェーズと `rclone_setup` 境界**:
     - キー順: `('rclone_setup', 'input_fetch', 'env_node', 'env_npm', 'env_browser', 'render', 'upload', 'preview')`（未到達は `None`）。
     - `parse_remote_dir` / `decode_rclone_token` / `build_rclone_env` / `ensure_rclone` / `rclone mkdir <remote_output_dir>` を `rclone_setup` フェーズに含め、トークン不正時も `failed_phase = 'rclone_setup'` を記録する。
  4. **`config.share_id`・`title`・`logs/` の扱い**:
     - `input_source == 'share'` かつ `share_id == ''` のときは `resolve_input_payload()` が返す解決済み `sid`（`fallback_stem`）を `config.share_id` に記録する（`drive` 時は `None`）。
     - タイトル確定前のエラー時はファイル名・`run_id` の `<safe_title>` に `'unknown'`、`config.title` / `config.resolution` は `None` を使用する。
     - `<DRIVE_REMOTE_DIR>/logs` の `rclone mkdir` はログ保存直前に実行し、`rclone_setup` の既存 `output/` チェックには手を入れない。
  5. **ログ保存の非干渉と `/tmp/` フォールバック**:
     - `rclone_env` 未構築または Drive 送信失敗時は例外を握りつぶさず警告と `/tmp/<filename>` パスのみ出力し、元の成功戻り値または元の例外をそのまま維持する。
     - 失敗時の `output` は常に `None` とする。先に `_error.log` の Drive アップロードを試み、成功時のみ `error.remote_error_log` にリモートパスを入れ（失敗時は `None`）、続けて `_error.json` を保存する。
  6. **フォールバック引数禁止**: `render_and_verify.py` の更新対象関数は `logger: RunLogger` を必須引数とし、`inspect_and_preview` は ffprobe メタ情報（`VideoProbeInfo`）を返す完全置換とする。

- **Consumers (同期更新対象)**:
  - `colab/render_lib/run_logger.py`
  - `colab/render_lib/render_and_verify.py`
  - `colab/run_render.py`
  - `colab/test_run_render.py`

## 2. Implementation Phases

### Phase 1: 計測・ログ保存モジュール（`colab/render_lib/run_logger.py`）新設
- **Target Files**:
  - `[ADD]` `colab/render_lib/run_logger.py` (~240 lines, <= 300 lines)
- **Reference Files (Read-Only)**:
  - `colab/render_lib/io_and_notify.py`
- **Contract**:
  ```python
  # colab/render_lib/run_logger.py
  PHASE_KEYS: tuple[str, ...] = (
      'rclone_setup', 'input_fetch', 'env_node', 'env_npm',
      'env_browser', 'render', 'upload', 'preview',
  )

  def collect_runtime_info() -> dict[str, Any]: ...
  def collect_git_commit(repo_dir: str | Path) -> str | None: ...
  def get_node_version() -> str | None: ...
  def redact_nested(value: Any, secrets: Sequence[str]) -> Any: ...

  class RunLogger:
      def __init__(self, *, input_source: str, share_id: str,
                   image_format: str, crf: int, repo_dir: str | Path) -> None: ...
      def set_secrets(self, secrets: Sequence[str]) -> None: ...
      def set_input_meta(self, *, title: str, resolution: str,
                         resolved_share_id: str | None) -> None: ...
      def set_node_version(self, version: str | None) -> None: ...
      def append_output(self, text: str) -> None: ...
      @contextmanager
      def phase(self, name: str) -> Iterator[None]: ...
      def print_summary(self, status: str) -> None: ...
      def build_payload(
          self, *, status: str, output: dict[str, Any] | None = None,
          error: dict[str, Any] | None = None,
      ) -> dict[str, Any]: ...
      def save_logs(
          self, *, status: str, remote_logs_dir: str | None,
          rclone_env: dict[str, str] | None,
          output: dict[str, Any] | None = None,
          exc: BaseException | None = None,
          tb_text: str = '',
      ) -> dict[str, str | None]: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `collect_runtime_info()` は `cpu_count`（`os.cpu_count()`）、`ram_gb`（`/proc/meminfo` の `MemTotal` を GB 換算・小数第 1 位）、`gpu_name`（`nvidia-smi --query-gpu=name --format=csv,noheader` 1 行目）、`python_version`（`platform.python_version()`）、`node_version: None` を返す。取得失敗時は個別フィールドを `None` とし絶対に例外を送出しない。
    2. `collect_git_commit()` は `git -C <repo_dir> rev-parse --short HEAD`、失敗時 `None`。`get_node_version()` は `node -v`、失敗時 `None`。
    3. `RunLogger.__init__` で JST 開始時刻（`started_dt`, `started_mono`, `run_timestamp = started_dt.strftime('%Y%m%d_%H%M%S')`）、`phases_sec = {k: None for k in PHASE_KEYS}`、`deque(maxlen=300)` の出力リングバッファ、`runtime = collect_runtime_info()`、`git_commit = collect_git_commit(repo_dir)` を初期化する。
    4. `phase(name)` は開始時に `print(f'[phase] start: {name}')`、正常終了時に `phases_sec[name] = round(elapsed, 2)` と `print(f'[phase] done : {name} ({elapsed:.1f}s)')`、例外時は `phases_sec[name] = round(elapsed, 2)`・`self.failed_phase = name`・`print(f'[phase] fail : {name} ({elapsed:.1f}s)')` を記録して例外をそのまま再送出する。
    5. `print_summary(status)` は仕様書 3.2 形式（`=== Timing Summary (status=... | total=...s | CPU=... | RAM=... | GPU=...) ===` と全 8 フェーズの秒数、未到達は `-`）を標準出力へ出す。
    6. `build_payload(...)` は `schema_version: 1` の全トップレベルキー（`schema_version`, `status`, `run_id`, `started_at`, `finished_at`, `total_sec`, `git_commit`, `runtime`, `config`, `phases_sec`, `output`, `error`）を生成し、`redact_nested(..., self._secrets)` を適用する。
    7. `save_logs(...)` は `status == 'success'` なら `<ts>_<safe_title>_ok.json` のみ、`status == 'error'` なら先に `<ts>_<safe_title>_error.log`（出力末尾最大 300 行 + `\n=== Traceback ===\n` + `tb_text` を `redact_secrets` 済み）を `/tmp/` へ書き出し Drive アップロード試行し、結果の `remote_error_log`（成功時リモートパス・失敗時 `None`）を `error` オブジェクトへ入れて `<ts>_<safe_title>_error.json` を二段マスク（`redact_nested` + `redact_secrets(json_text, secrets)`）で `/tmp/` へ書き出し Drive アップロード試行する。
    8. Drive アップロード時は `rclone mkdir <remote_logs_dir>` ➔ `rclone copyto <local> <remote>` を `run_rclone` で実行する。`rclone_env` / `remote_logs_dir` 未確定または `run_rclone` 例外時はマスク済み警告と `/tmp/<file>` 保存パスを標準出力へ表示し、例外を送出しない。
- **Concrete Test Cases**:
  - Phase 3 の `colab/test_run_render.py` にて、`RunLogger` の JSON スキーマ、8 フェーズ計測、二段シークレットマスク、rclone 失敗時 `/tmp/` フォールバックを単体検証する。
- **Verification**:
  - `bun run ai:check colab/render_lib/run_logger.py`

### Phase 2: 実行・検証モジュール（`colab/render_lib/render_and_verify.py`）の計測フックと ffprobe メタ返却対応
- **Target Files**:
  - `[MODIFY]` `colab/render_lib/render_and_verify.py` (L1-L171, <= 300 lines)
- **Reference Files (Read-Only)**:
  - `colab/render_lib/io_and_notify.py`
  - `colab/render_lib/run_logger.py`
- **Contract**:
  ```python
  # colab/render_lib/render_and_verify.py
  class VideoProbeInfo(TypedDict):
      duration_sec: float
      width: int | None
      height: int | None
      fps: str | None
      codec: str | None
      pix_fmt: str | None

  def parse_ffprobe_stream(probe_out: str) -> dict[str, Any]: ...
  def ensure_render_environment(studio_dir: Path, logger: RunLogger) -> str | None: ...
  def render_mp4(
      *, studio_dir: Path, props_path: Path, local_mp4: Path,
      image_format: str, crf: int, logger: RunLogger,
  ) -> None: ...
  def inspect_and_preview(
      local_mp4: Path, remote_mp4: str, logger: RunLogger,
  ) -> VideoProbeInfo: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `ensure_render_environment(studio_dir, logger)` は以下 3 フェーズを個別に `with logger.phase(...)` で計測する:
       - `env_node`: `_get_node_major() < 22` の場合のみ現行同一コマンド（`curl -fsSL https://deb.nodesource.com/setup_22.x | bash -`、`apt-get install -y nodejs`）を実行し、標準出力/エラーを画面表示しつつ `logger.append_output` へ記録する。完了後に `get_node_version()` を取得し `logger.set_node_version(ver)` で記録・返却する。
       - `env_npm`: `_run_logged(['npm', 'ci'], cwd=str(studio_dir), logger=logger)`（コマンド引数・挙動変更なし）。
       - `env_browser`: `_run_logged(['npx', 'remotion', 'browser', 'ensure'], cwd=str(studio_dir), logger=logger)`（コマンド引数・挙動変更なし）。
    2. `_run_logged` は `stdout`/`stderr` を現行通り `print` しつつ `logger.append_output` へ追記する。
    3. `render_mp4` は現行同一の `npx remotion render ...` 引数・`Popen` ストリーム出力を維持し、各行を `print(line, end='')` しつつ `logger.append_output(line)` へ追記する。
    4. `upload_and_verify` のシグネチャ・挙動は現行維持（戻り値 `remote_size: int` をそのまま利用）。
    5. `inspect_and_preview` は既存の `probe_out`（`ffprobe -show_entries stream=codec_name,pix_fmt,width,height,r_frame_rate,duration`）を `logger.append_output(probe_out)` し、`parse_ffprobe_stream(probe_out)` で `codec` (`codec_name`), `pix_fmt`, `width` (`int`), `height` (`int`), `fps` (`r_frame_rate`) を抽出する。`duration_sec` は現行の `format=duration` 結果を格納し、代表 3 フレーム抽出・表示後に `VideoProbeInfo` を返す（追加の `ffprobe` / `ffmpeg` 呼び出しを増やさない）。
- **Concrete Test Cases**:
  - Phase 3 の `colab/test_run_render.py` にて `parse_ffprobe_stream` のパース精度（正常値・欠損値）と `render_and_verify.py` の 300 行以下制約を検証する。
- **Verification**:
  - `bun run ai:check colab/render_lib/render_and_verify.py`

### Phase 3: エントリポイント統合（`colab/run_render.py`）と単体テスト拡充（`colab/test_run_render.py`）
- **Target Files**:
  - `[MODIFY]` `colab/run_render.py` (L1-L121, <= 300 lines)
  - `[MODIFY]` `colab/test_run_render.py` (L1-L60)
- **Reference Files (Read-Only)**:
  - `colab/render_video.ipynb`
  - `colab/render_lib/io_and_notify.py`
  - `colab/render_lib/run_logger.py`
  - `colab/render_lib/render_and_verify.py`
- **Contract**:
  ```python
  # colab/run_render.py (既存シグネチャ・戻り値完全維持)
  def main(
      *,
      input_source: str = 'share',
      footics_base_url: str = 'https://footics.watool.workers.dev/',
      share_id: str = '',
      drive_remote_dir: str = 'gdrive:footics-render',
      rclone_token_b64: str = '',
      image_format: str = 'png',
      crf: int = 18,
      repo_dir: str = '/content/footics',
  ) -> str: ...
  ```
  - 振る舞い仕様・境界条件:
    1. モジュールロード時の `importlib.reload` 順序を `render_lib.io_and_notify` ➔ `render_lib.run_logger` ➔ `render_lib.render_and_verify` とする。
    2. `main(...)` 開始時に `RunLogger(...)` を生成し、初期 `secrets`（`rclone_token_b64`）を登録する。
    3. 8 フェーズを計測する:
       - `rclone_setup`: `parse_remote_dir` ➔ `decode_rclone_token`（確定 `secrets` を `logger.set_secrets`）➔ `build_rclone_env` ➔ `ensure_rclone` ➔ `run_rclone(['mkdir', remote_output_dir], ...)`。
       - `input_fetch`: `resolve_input_payload(...)` 実行後、`safe_title`, `safe_res`, `resolved_share_id`（`input_source == 'share'` なら `fallback_stem`、`drive` なら `None`）を `logger.set_input_meta(...)` に反映する。
       - `env_node` / `env_npm` / `env_browser`: `ensure_render_environment(studio_dir, logger)` 内で計測。
       - `render`: `with logger.phase('render'): render_mp4(..., logger=logger)`。
       - `upload`: `with logger.phase('upload'): file_size_bytes = upload_and_verify(...)`。
       - `preview`: `with logger.phase('preview'): probe = inspect_and_preview(local_mp4, remote_mp4, logger)`。
    4. 成功時: `logger.print_summary('success')` ➔ `logger.save_logs(status='success', remote_logs_dir=f'{remote_dir}/logs', rclone_env=rclone_env, output={'remote_mp4': remote_mp4, 'file_size_bytes': file_size_bytes, **probe})` ➔ 現行同一の `notify_browser(...)` ➔ `return remote_mp4`。
    5. 例外時: `tb_text = traceback.format_exc()` を取得し、`logger.print_summary('error')` ➔ `logger.save_logs(status='error', remote_logs_dir=remote_logs_dir, rclone_env=rclone_env, output=None, exc=exc, tb_text=tb_text)` ➔ 現行同一の `notify_browser(..., is_error=True)` ➔ シークレット置換チェックの上で例外再送出。
- **Concrete Test Cases**:
  - `colab/test_run_render.py`（標準ライブラリ `unittest`、外部ネットワーク/rclone 実行なし）:
    - 既存 4 テストを維持し、`test_module_line_counts_under_300` に `colab/render_lib/run_logger.py` を追加（全 4 モジュールが 300 行以下）。
    - `test_run_logger_success_payload_schema`: 8 フェーズ計測・`set_input_meta`・`set_node_version` 後の `build_payload(status='success', output=...)` が `schema_version == 1`, 全 8 キー（未到達は `None`）, `runtime`, `config`, `output`, `error is None` を満たすこと。
    - `test_run_logger_two_stage_secret_redaction`: 例外メッセージと出力バッファに `rclone_token_b64` および JSON 形式の `decoded_token_json`（`{"access_token":"tok_abc","refresh_token":"ref_xyz"}`）が混入した場合でも、書き出された `_error.json`（再パース可能）および `_error.log` に生シークレット・エスケープ済みトークンが一切含まれないこと。
    - `test_run_logger_fallback_to_tmp_when_rclone_fails`: `rclone_env=None`（認証前失敗）および `run_rclone` が `RuntimeError` を送出する異常系の双方で、`save_logs` が例外を送出せず `/tmp/<file>` へファイルを作成し、`remote_error_log` が `None` になること。
    - `test_parse_ffprobe_stream_extracts_metadata`: 典型的な `ffprobe` 出力（`codec_name=h264`, `pix_fmt=yuv420p`, `width=1080`, `height=1350`, `r_frame_rate=60/1`）と欠損出力を正しくパースすること。
- **Verification**:
  - `bun run ai:check colab/run_render.py colab/test_run_render.py`
