# TASK-247a: Colab レンダリング総合最適化（Track A: 速度・キャッシュ・運用改善）

- **Status**: `DONE`
- **Commit**: `perf(colab): optimize render args, runtime cache, rclone setup, and batch run`
- **Execution Waves**:
  - Wave 1: Phase 1 (sequential foundation)
  - Wave 2: Phase 2, Phase 3 (parallel after Wave 1)
  - Wave 3: Phase 4 (sequential after Wave 2)
- **Negative Contracts**:
  - `none`

## 1. Architectural Invariants & Design Decisions

- **Invariants (壊してはいけない前提条件)**:
  1. **全 `.py` モジュール 300 行以下**: `colab/run_render.py` および `colab/render_lib/*.py` の全ファイルを 300 行以下に収める（`test_run_render.py` で動的走査し機械検証する）。
  2. **旧ノートブック後方互換**: `run_render.main(...)` の新規引数はすべてデフォルト値付きとし、旧 `render_video.ipynb` の引数セット（新規引数なし）でもエラーなく動作する。
  3. **シークレット非露出**: `GITHUB_PAT`, `RCLONE_GDRIVE_TOKEN_B64`, デコード済み OAuth トークン JSON, `access_token`, `refresh_token` を標準出力・例外メッセージ・ログファイルへ一切出力しない。
  4. **外部依存追加禁止**: Python 標準ライブラリ（`hashlib`, `io`, `zipfile`, `fractions`, `shutil` 等）および既存導入済み `requests` / オプショナル `IPython` / オプショナル `google.colab` のみ使用する。
  5. **例外時 `AUTO_DISCONNECT` 禁止**: 失敗時は原因調査のため絶対に `runtime.unassign()` を呼ばない。

- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **モジュール分割と `importlib.reload` 依存順**:
     - `colab/render_lib/runtime_info.py`（RAM/GPU/Git/Node 収集）と `colab/render_lib/cache_and_opt.py`（並列度・キャッシュ・rclone バイナリ導入・AUTO_DISCONNECT・SHARE_ID パース・render_fps 算出）を新設する。
     - `colab/run_render.py` の再読込順序は必ず `io_and_notify` ➔ `runtime_info` ➔ `cache_and_opt` ➔ `run_logger` ➔ `render_and_verify` とする。
  2. **複数 `SHARE_ID` 連続実行のロガー分離と Fail-Fast**:
     - 共有セットアップ（`rclone_setup`, `env_node`, `env_npm`, `env_browser`, `bundle`）は 1 回のみ実行する。
     - `input_source == 'share'` かつ複数 ID 指定時は ID ごとに `input_fetch ➔ render ➔ upload ➔ preview ➔ /tmp/*.mp4 削除 ➔ save_logs` を実行する。1 件目は共有セットアップの `RunLogger` を継承し、2 件目以降は新規 `RunLogger`（共有フェーズ `None`・全 `cache_hits=True` 扱い）を生成する。
     - 途中失敗時は即座に該当 ID のエラーログを保存して例外を再送出する（Fail-Fast、`AUTO_DISCONNECT` 未実行）。
  3. **`rclone` 公式バイナリ直配置と障害時フォールバック**:
     - `shutil.which('rclone')` が存在すればスキップ（`True` 返却）。未導入時は `https://downloads.rclone.org/rclone-current-linux-amd64.zip`（`timeout=30`）を取得し zip 内からファイル名 `'rclone'` の実体を `/usr/local/bin/rclone`（`0o755`）へ展開する。失敗時のみ従来の `apt-get update -qq && apt-get install -y -qq rclone` へフォールバックする。
  4. **`ffprobe` 1 回統合と `render_fps` 分数パース**:
     - `ffprobe` は `-show_entries stream=codec_name,pix_fmt,width,height,r_frame_rate:format=duration` の 1 回呼び出しに統合し、`parse_ffprobe_stream()` が `duration_sec: float` を含む `VideoProbeInfo` を返す。
     - `render_fps` は `fractions.Fraction` で分数 `fps`（例 `'60/1'`）をパースして `round((duration_sec * fps_float) / render_sec, 2)` を算出する（欠損・不正・`render_sec <= 0` 時は `None`）。

- **Consumers (同期更新対象)**:
  - `colab/render_lib/runtime_info.py`
  - `colab/render_lib/cache_and_opt.py`
  - `colab/render_lib/io_and_notify.py`
  - `colab/render_lib/run_logger.py`
  - `colab/render_lib/render_and_verify.py`
  - `colab/run_render.py`
  - `colab/render_video.ipynb`
  - `colab/test_run_render.py`

## 2. Implementation Phases

### Phase 1: ランタイム情報分離・最適化/キャッシュ基盤モジュール新設
- **Target Files**:
  - `[ADD]` `colab/render_lib/runtime_info.py` (~85 lines, <= 300 lines)
  - `[ADD]` `colab/render_lib/cache_and_opt.py` (~185 lines, <= 300 lines)
  - `[MODIFY]` `colab/render_lib/io_and_notify.py` (L185-L197, <= 300 lines)
- **Reference Files (Read-Only)**:
  - `colab/render_lib/run_logger.py` (L23-L90)
- **Contract**:
  ```python
  # colab/render_lib/runtime_info.py
  def read_ram_gb() -> float | None: ...
  def read_gpu_name() -> str | None: ...
  def collect_runtime_info() -> dict[str, Any]: ...
  def collect_git_commit(repo_dir: str | Path) -> str | None: ...
  def collect_git_head_sha(repo_dir: str | Path) -> str | None: ...
  def get_node_version() -> str | None: ...

  # colab/render_lib/cache_and_opt.py
  def resolve_concurrency(
      concurrency: int | None,
      *, cpu_count: int | None = None, ram_gb: float | None = None,
  ) -> int: ...
  def parse_share_ids(share_id: str) -> list[str]: ...
  def compute_render_fps(
      duration_sec: float | None, fps: str | None, render_sec: float | None,
  ) -> float | None: ...
  def ensure_rclone(
      *, bin_path: Path = Path('/usr/local/bin/rclone'),
  ) -> bool: ...
  def ensure_npm_cached(
      studio_dir: Path, run_cmd: Callable[[Sequence[str], str], None],
      *, marker_path: Path = Path('/tmp/.footics-npm-lock.sha256'),
  ) -> bool: ...
  def ensure_browser_cached(
      studio_dir: Path, run_cmd: Callable[[Sequence[str], str], None],
      *, marker_path: Path = Path('/tmp/.footics-remotion-browser.ver'),
  ) -> bool: ...
  def ensure_bundle_cached(
      repo_dir: Path, studio_dir: Path,
      run_cmd: Callable[[Sequence[str], str], None],
      *, bundle_root: Path = Path('/tmp'),
  ) -> tuple[Path, bool]: ...
  def maybe_auto_disconnect(
      enabled: bool, *, sleep_sec: float = 3.0,
  ) -> bool: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `runtime_info.py` へ `run_logger.py` の RAM/GPU/Git(short)/Node 収集関数を移設し、`collect_git_head_sha()`（`git -C <repo_dir> rev-parse HEAD`、失敗時 `None`）を追加する。全関数とも例外送出せず失敗時 `None`。
    2. `resolve_concurrency`: 明示指定時は `max(1, int(concurrency))`。`None` 時は `cpus = cpu_count or os.cpu_count() or 2`, `ram = ram_gb if ram_gb is not None else (read_ram_gb() or 12.0)` として `max(1, min(cpus, int(ram // 2.5), 12))` を返す。
    3. `parse_share_ids`: カンマ分割→前後空白除去→空要素除外。空リストなら `['']` を返す。
    4. `compute_render_fps`: `fractions.Fraction(fps)` で浮動小数化し `round((duration_sec * fps_float) / render_sec, 2)`。いずれかが欠損・不正・`<= 0` なら `None`。
    5. `ensure_rclone`: `shutil.which('rclone')` 存在で `True`（スキップ）。不在時は `https://downloads.rclone.org/rclone-current-linux-amd64.zip`（`timeout=30`）を取得し zip 内から `not info.is_dir() and Path(info.filename).name == 'rclone'` を `bin_path` へ書き出し `0o755` 付与。失敗時のみ警告出力して `apt-get update -qq` + `apt-get install -y -qq rclone` へフォールバック。導入成功時は `False` を返す。
    6. `ensure_npm_cached`: `package-lock.json` SHA-256 を算出し、`(studio_dir / 'node_modules').is_dir()` かつ `marker_path` 内容一致で `True`。不一致時は `['npm', 'ci', '--no-audit', '--no-fund', '--prefer-offline']` を実行しハッシュ保存して `False`。
    7. `ensure_browser_cached`: `package.json` の `dependencies.remotion`（なければ `devDependencies.remotion`、取得不可時は `package-lock.json` SHA-256）をキーとし、`marker_path` 内容一致で `True`。不一致時は `['npx', 'remotion', 'browser', 'ensure']` 実行後にキー保存して `False`。
    8. `ensure_bundle_cached`: `sha = collect_git_head_sha(repo_dir)`。`sha` ありかつ `(bundle_root / f'footics-bundle-{sha}' / 'index.html').is_file()` なら `(out_dir, True)`。ミス時は `bundle_root.glob('footics-bundle-*')` を `shutil.rmtree(..., ignore_errors=True)` で掃除し、`out_dir = bundle_root / (f'footics-bundle-{sha}' if sha else 'footics-bundle-nocache')` へ `['npx', 'remotion', 'bundle', 'src/index.ts', '--out-dir', str(out_dir)]` を実行して `(out_dir, False)` を返す。
    9. `maybe_auto_disconnect`: `enabled` が `False` なら即 `False`。`True` なら `time.sleep(sleep_sec)` 後に `from google.colab import runtime; runtime.unassign()` を呼び `True` を返す（`ImportError` 等 Colab 外例外は無視して `False`）。
    10. `io_and_notify.py` から旧 `ensure_rclone()` 定義を削除する（二重持ち禁止）。
- **Concrete Test Cases**:
  - Phase 4 の `colab/test_run_render.py` で全関数を単体検証する。
- **Verification**:
  - `python3 -m py_compile colab/render_lib/runtime_info.py colab/render_lib/cache_and_opt.py colab/render_lib/io_and_notify.py`

### Phase 2: ログ基盤拡張（`colab/render_lib/run_logger.py`）
- **Target Files**:
  - `[MODIFY]` `colab/render_lib/run_logger.py` (L1-L285, <= 300 lines)
- **Reference Files (Read-Only)**:
  - `colab/render_lib/runtime_info.py`
  - `colab/render_lib/io_and_notify.py`
- **Contract**:
  ```python
  # colab/render_lib/run_logger.py
  PHASE_KEYS: tuple[str, ...] = (
      'rclone_setup', 'input_fetch', 'env_node', 'env_npm',
      'env_browser', 'bundle', 'render', 'upload', 'preview',
  )
  CACHE_HIT_KEYS: tuple[str, ...] = (
      'rclone_skipped', 'env_npm_skipped',
      'env_browser_skipped', 'bundle_cache_hit',
  )

  class RunLogger:
      def __init__(
          self, *, input_source: str, share_id: str,
          image_format: str, crf: int, repo_dir: str | Path,
          jpeg_quality: int = 92, x264_preset: str = 'fast',
          concurrency: int | None = None, auto_disconnect: bool = False,
      ) -> None: ...
      def set_cache_hit(self, key: str, value: bool) -> None: ...
      def set_all_cache_hits_true(self) -> None: ...
      def print_summary(
          self, status: str, *, render_fps: float | None = None,
      ) -> None: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `collect_runtime_info`, `collect_git_commit`, `get_node_version` を `render_lib.runtime_info` から import（重複実装を削除し行数削減）。
    2. `build_payload(...)` の `config` に `jpeg_quality`, `x264_preset`, `concurrency`, `auto_disconnect` を追加し、トップレベルに `'cache_hits': dict(self.cache_hits)`（初期値すべて `False`）を追加する。
    3. `print_summary(status, render_fps=None)` は全 9 フェーズを表示し、`render_fps is not None` の場合は `render_fps` 行（例: `  render_fps   : 4.58 fps`）も出力する。
    4. 既存の二段シークレットマスクおよび `/tmp/` フォールバック挙動を維持する。
- **Concrete Test Cases**:
  - Phase 4 の `colab/test_run_render.py` にて新スキーマ（`phases_sec.bundle`, `config` 4 新キー, `cache_hits`, `output.render_fps`）を検証する。
- **Verification**:
  - `python3 -m py_compile colab/render_lib/run_logger.py`

### Phase 3: 実行・検証モジュール最適化（`colab/render_lib/render_and_verify.py`）
- **Target Files**:
  - `[MODIFY]` `colab/render_lib/render_and_verify.py` (L1-L255, <= 300 lines)
- **Reference Files (Read-Only)**:
  - `colab/render_lib/cache_and_opt.py`
  - `colab/render_lib/runtime_info.py`
  - `colab/render_lib/run_logger.py`
- **Contract**:
  ```python
  # colab/render_lib/render_and_verify.py
  def parse_ffprobe_stream(probe_out: str) -> VideoProbeInfo: ...
  def ensure_render_environment(
      repo_dir: Path, studio_dir: Path, logger: RunLogger,
  ) -> tuple[str | None, Path]: ...
  def render_mp4(
      *, studio_dir: Path, entry_point: Path, props_path: Path,
      local_mp4: Path, image_format: str, jpeg_quality: int,
      crf: int, x264_preset: str, concurrency: int, logger: RunLogger,
  ) -> None: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `ensure_render_environment(repo_dir, studio_dir, logger)`:
       - `env_node`: 現行通り Node 22 確保＋`logger.set_node_version(node_ver)`。
       - `env_npm`: `ensure_npm_cached(...)` を呼び結果を `logger.set_cache_hit('env_npm_skipped', skipped)` へ記録。
       - `env_browser`: `ensure_browser_cached(...)` を呼び結果を `logger.set_cache_hit('env_browser_skipped', skipped)` へ記録。
       - `bundle`: `with logger.phase('bundle'):` で `bundle_dir, hit = ensure_bundle_cached(...)` を実行し `logger.set_cache_hit('bundle_cache_hit', hit)` を記録。`(node_ver, bundle_dir)` を返す。
    2. `render_mp4(...)`: `['npx', 'remotion', 'render', str(entry_point), 'TacticalBoard', str(local_mp4), f'--props={props_path}', '--codec=h264', '--pixel-format=yuv420p', f'--image-format={image_format}', f'--crf={crf}', f'--x264-preset={x264_preset}', f'--concurrency={concurrency}']` に加え、`image_format == 'jpeg'` のときのみ `f'--jpeg-quality={jpeg_quality}'` を追加する。
    3. `inspect_and_preview(...)`: `ffprobe` 呼び出しを 1 回（`-select_streams v:0 -show_entries stream=codec_name,pix_fmt,width,height,r_frame_rate:format=duration -of default=noprint_wrappers=1`）に統合し、`parse_ffprobe_stream(probe_out)` から `VideoProbeInfo`（`duration_sec` 含む）を取得する。
- **Concrete Test Cases**:
  - Phase 4 の `colab/test_run_render.py` にて `parse_ffprobe_stream` の `duration_sec` 抽出と `render_mp4` の CLI 引数生成（`jpeg` 時 `--jpeg-quality` 付与、`png` 時未付与、`--x264-preset`, `--concurrency`, バンドル先パス）を検証する。
- **Verification**:
  - `python3 -m py_compile colab/render_lib/render_and_verify.py`

### Phase 4: オーケストレーター・ノートブック・単体テスト統合
- **Target Files**:
  - `[MODIFY]` `colab/run_render.py` (L1-L179, <= 300 lines)
  - `[MODIFY]` `colab/render_video.ipynb` (L40-L103)
  - `[MODIFY]` `colab/test_run_render.py` (L1-L210)
- **Reference Files (Read-Only)**:
  - `colab/render_lib/cache_and_opt.py`
  - `colab/render_lib/run_logger.py`
  - `colab/render_lib/render_and_verify.py`
- **Contract**:
  ```python
  # colab/run_render.py
  def main(
      *,
      input_source: str = 'share',
      footics_base_url: str = 'https://footics.watool.workers.dev/',
      share_id: str = '',
      drive_remote_dir: str = 'gdrive:footics-render',
      rclone_token_b64: str = '',
      image_format: str = 'jpeg',
      jpeg_quality: int = 92,
      crf: int = 18,
      x264_preset: str = 'fast',
      concurrency: int | None = None,
      auto_disconnect: bool = False,
      repo_dir: str = '/content/footics',
  ) -> str: ...
  ```
  - 振る舞い仕様・境界条件:
    1. `run_render.py` 冒頭で `io_and_notify` ➔ `runtime_info` ➔ `cache_and_opt` ➔ `run_logger` ➔ `render_and_verify` の順に `importlib.reload()` し、`ensure_rclone` を `_cache_and_opt.ensure_rclone` から再エクスポートする。
    2. `resolved_concurrency = resolve_concurrency(concurrency)` を算出して標準出力・`RunLogger` へ渡す。
    3. 共有セットアップ（`rclone_setup` ➔ `ensure_render_environment`）を 1 回だけ実行し、`rclone_skipped` を `setup_logger.set_cache_hit('rclone_skipped', ...)` へ記録。
    4. `target_ids = parse_share_ids(share_id) if input_source == 'share' else ['']` を順に処理。`idx == 0` は `setup_logger`、`idx > 0` は新規 `RunLogger`（`set_secrets`, `set_node_version`, `set_all_cache_hits_true` 済み）を使用。各件で `input_fetch ➔ render ➔ upload ➔ preview` 完了後に `local_mp4.unlink(missing_ok=True)` を実行し、`render_fps = compute_render_fps(probe['duration_sec'], probe['fps'], item_logger.phases_sec['render'])` を `output` に加えて `print_summary`・`save_logs` する。
    5. 全件成功後に `notify_browser(..., is_error=False)` を呼び、`maybe_auto_disconnect(auto_disconnect)` を実行して最後の `remote_mp4` を返す。例外発生時は該当 `active_logger` でエラーログ保存・通知・マスク済み再送出を行い、`maybe_auto_disconnect` は絶対に呼ばない。
    6. `colab/render_video.ipynb` に新パラメータ（`IMAGE_FORMAT='jpeg'`, `JPEG_QUALITY=92`, `CRF=18`, `X264_PRESET='fast'`, `CONCURRENCY=None`, `AUTO_DISCONNECT=False`）を反映して `run_render.main(...)` へ渡す（極薄 1 セル維持・シークレット非露出）。
- **Concrete Test Cases**:
  - `colab/test_run_render.py`:
    - `test_module_line_counts_under_300`: `colab/run_render.py` および `sorted((COLAB_DIR / 'render_lib').glob('*.py'))` 全ファイルが 300 行以下
    - `test_main_signature_backward_compatible`: 旧 8 引数＋新 4 引数存在、新規引数がすべてデフォルト値付き
    - `test_resolve_concurrency_auto_and_clamp`: `(None, 2, 12.7) -> 2`、`(None, 8, 51.0) -> 8`、`(None, 16, 100.0) -> 12`、`(None, 8, 4.0) -> 1`、`(4, 2, 12.7) -> 4`
    - `test_parse_share_ids`: `'' -> ['']`、`'id1' -> ['id1']`、`'id1, id2 , ,id3' -> ['id1', 'id2', 'id3']`
    - `test_compute_render_fps`: `(18.5, '60/1', 100.0) -> 11.1`、`(10.0, '60/1', 0.0) -> None`、`(10.0, None, 50.0) -> None`
    - `test_npm_browser_bundle_cache_hit_and_miss`: 一時ディレクトリ上で初回 miss（コマンド実行＋マーカー生成）➔ 2 回目 hit（スキップ）➔ SHA/バージョン変化で再実行＆古い bundle 削除
    - `test_ensure_rclone_binary_and_apt_fallback`: zip 正常展開（`0o755`・`apt-get` 未実行）、zip 取得失敗時の `apt-get` フォールバック実行、`shutil.which` 存在時即スキップ（`True`）
    - `test_auto_disconnect_success_only`: `run_render.main(..., auto_disconnect=True)` が正常完了時のみ `maybe_auto_disconnect(True)` を呼び、例外発生時は呼ばれないこと
    - `test_parse_ffprobe_stream_with_duration`: `duration=18.500` を含む出力から `duration_sec: 18.5` とストリーム情報全件を抽出
    - `test_render_mp4_flags`: `jpeg` 時 `--jpeg-quality=92`, `--x264-preset=fast`, `--concurrency=2`, バンドルパス付与、`png` 時 `--jpeg-quality` 未付与
    - `test_run_logger_extended_schema`: `phases_sec.bundle`, `config` 新 4 キー, `cache_hits` 4 キーを検証
- **Verification**:
  - `python3 -m unittest colab/test_run_render.py`
  - `bun run ai:check colab/run_render.py colab/render_lib/runtime_info.py colab/render_lib/cache_and_opt.py colab/render_lib/io_and_notify.py colab/render_lib/run_logger.py colab/render_lib/render_and_verify.py colab/test_run_render.py`
