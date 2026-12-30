# TASK-235: Colab レンダリング完全放置化（極薄ランチャー + `run_render.py` + `rclone` 自動アップロード + ブラウザ通知）

- **Status**: `DONE`
- **Commit**: `feat(colab): convert notebook to thin launcher and add zero-touch rclone render runner`
- **Execution Waves**:
  - Wave 1: Phase 1 (`colab/run_render.py` & `colab/render_video.ipynb`; `agent-access-guard` の制約により Planner 直接実行)
- **Negative Contracts**:
  - `rg(colab/render_video.ipynb): drive\.mount|google\.colab\.drive|DRIVE_BASE_DIR|remotion|ffprobe`
  - `rg(colab/run_render.py): drive\.mount|google\.colab\.drive|rclone\.conf`

## 1. Architectural Invariants & Design Decisions
- **Invariants (壊してはいけない前提条件)**:
  1. **`drive.mount` 完全廃止**: `colab/render_video.ipynb` および `colab/run_render.py` は `google.colab.drive` を一切 import・呼び出しせず、`rclone` 環境変数認証のみで Google Drive と通信する。
  2. **`.conf` ディスク非保存**: `rclone` 実行時は `--config /dev/null` と子プロセス専用 `env`（`RCLONE_CONFIG_<REMOTE>_TYPE`, `RCLONE_CONFIG_<REMOTE>_SCOPE`, `RCLONE_CONFIG_<REMOTE>_TOKEN`）のみを使用し、親 `os.environ` の汚染および設定ファイルのディスク書き込みを禁止する。
  3. **秘密情報の完全秘匿**: `GITHUB_PAT` および `RCLONE_GDRIVE_TOKEN_B64`（Base64 原文・デコード後 JSON・`access_token` / `refresh_token` 値を含む）を標準出力・標準エラー・例外メッセージ・トレースバック・ブラウザ通知本文・`.git/config` へ絶対に露出させない。
  4. **既存描画・API 無改変**: `video-studio/` のレンダリングコードおよび Footics Share API 仕様は一切変更しない。
- **Design Decisions (実行時に迷わせない確定事項)**:
  1. **安全な `git` 認証**: `render_video.ipynb` は URL に PAT を埋め込まず、素の `https://github.com/{GITHUB_REPO}.git` と子プロセス専用 `env` の `GIT_CONFIG_COUNT=1` / `GIT_CONFIG_KEY_0=http.https://github.com/.extraHeader` / `GIT_CONFIG_VALUE_0=AUTHORIZATION: basic <b64("x-access-token:" + pat)>` + `GIT_TERMINAL_PROMPT=0` で `clone` / `pull --ff-only` を実行する。既存ディレクトリ時は `git remote set-url origin` で素 URL へ正規化し、`git` 失敗時は出力をマスクして `RuntimeError` を送出する。
  2. **事前検証と即失敗（Fail Fast）**: `run_render.main()` は開始直後に通知許可を要求し、重い処理（`apt-get` / Node 22 / `npm ci` / Remotion）に入る前に ① `drive_remote_dir` 形式（`<remote>:<path>`）と `rclone_token_b64` の Base64 / JSON 妥当性検証 ➔ ② `rclone` 導入 ➔ ③ `rclone mkdir <drive_remote_dir>/output` による事前疎通チェックを実行する。
  3. **インプロセス実行と通知保証**: `render_video.ipynb` は `sys.path` へ `/content/footics/colab` を重複なく追加し `import run_render; importlib.reload(run_render); run_render.main(...)` をインプロセスで呼ぶ。`RCLONE_GDRIVE_TOKEN_B64` 取得失敗（未登録含む）は空文字として `run_render.main()` へ渡し、本体側の `try ... except` でエラー通知を発火した上で停止させる。
  4. **厳格な `input_source` 検証**: `'share'` と `'drive'` のみを許可し、未知の値はフォールバックせず即座に `ValueError` を送出する。
- **Consumers (同期更新対象)**:
  - `colab/run_render.py`
  - `colab/render_video.ipynb`

## 2. Implementation Phases

### Phase 1: `colab/run_render.py` 新規作成 ＆ `colab/render_video.ipynb` 極薄ランチャー化（Planner 直接実行）
- **Target Files**:
  - `[ADD]` `colab/run_render.py` (~320 lines)
  - `[MODIFY]` `colab/render_video.ipynb` (2 cells: Markdown 1 + Code 1)
- **Reference Files (Read-Only)**:
  - `colab/render_video.ipynb` (現行仕様参照)
- **Contract**:
  ```python
  # colab/run_render.py 公開エントリポイントおよび主要ヘルパー
  def sanitize_filename(name: str) -> str: ...
  def redact_secrets(text: str, secrets: Sequence[str]) -> str: ...
  def decode_rclone_token(token_b64: str) -> tuple[str, list[str]]: ...
  def build_rclone_env(remote_name: str, decoded_token_json: str) -> dict[str, str]: ...
  def notify_browser(title: str, body: str, is_error: bool = False) -> None: ...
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
    1. **`colab/render_video.ipynb`**:
       - Markdown 説明 1 セル + 実行コード 1 セルの計 2 セル構成。
       - 先頭パラメータ: `INPUT_SOURCE = 'share'`, `FOOTICS_BASE_URL = 'https://footics.watool.workers.dev/'`, `SHARE_ID = ''`, `DRIVE_REMOTE_DIR = 'gdrive:footics-render'`, `GITHUB_REPO = 'watter46/footics'`, `GITHUB_BRANCH = 'main'`, `IMAGE_FORMAT = 'png'`, `CRF = 18`。
       - `userdata.get('GITHUB_PAT')` 未設定時は明確な `ValueError` で停止。`userdata.get('RCLONE_GDRIVE_TOKEN_B64')` は例外・`None` 時に空文字として `run_render.main()` へ渡す。
       - `GIT_CONFIG_COUNT` ヘッダ認証で `/content/footics` を `clone --branch <GITHUB_BRANCH> --depth 1` または `remote set-url` + `pull --ff-only` し、失敗時は PAT と Base64 認証文字列をマスクして `RuntimeError` を送出する。
       - `importlib.reload(run_render)` 後に `run_render.main(...)` をインプロセス実行する。
    2. **`colab/run_render.py`**:
       - `decode_rclone_token`: 空文字・Base64 不正・UTF-8 不正・JSON dict 不正・トークンキー（`access_token` / `refresh_token`）欠落時は `from None` で元例外チェーンを切り、秘密情報を含まない `ValueError` を送出する。返り値にマスク対象シークレット一覧を含める。
       - `ensure_rclone` & 事前疎通チェック: `shutil.which('rclone')` が `None` なら `apt-get update -qq && apt-get install -y -qq rclone`。続いて `rclone --config /dev/null mkdir <drive_remote_dir>/output` を子プロセス専用 `env` で実行し、認証失敗時はマスク済みメッセージで即停止。
       - 入力取得:
         - `share`: Share API（`SHARE_ID` 空なら一覧先頭 `items[0]['shareId']`）から取得し `/tmp/footics-share-input.json` へ保存。
         - `drive`: `rclone --config /dev/null lsjson <drive_remote_dir>/input --files-only --include "*.json"` を `ModTime`（ISO8601 パース）降順ソートして最新ファイルを `/tmp/footics-drive-input.json` へ `copyto` 取得。
       - 環境構築 & ローカル SSD レンダリング: Node 22 未導入/22 未満時に導入、`video-studio/` で `npm ci` + `npx remotion browser ensure` 実行、`/tmp/<safe_title>_<safe_res>_<timestamp>.mp4`（JST）へ 60fps H.264 MP4 を出力（stdout リアルタイム表示）。
       - 自動アップロード & 検証: `rclone --config /dev/null copyto <local_mp4> <drive_remote_dir>/output/<filename>` 実行後、`rclone --config /dev/null lsl <drive_remote_dir>/output/<filename>` で存在およびバイト数 `> 0` を検証して結果を表示。
       - 簡易チェック: ローカル `/tmp/<filename>.mp4` に対して `ffprobe` 情報出力および `start` (`0.0`) / `mid` (`duration * 0.5`) / `end` (`max(0.0, duration - 0.1)`) の 3 フレームを抽出し `IPython.display.display(Image(filename=...))` で表示。
       - ブラウザ通知: 開始直後に `Notification.requestPermission()` を安全に呼び出し、`main()` 全体を `try ... except Exception as exc:` で包む。正常終了時は `notify_browser('Footics Render 完了', f'{filename} ({duration:.1f}s / 処理 {elapsed:.0f}s)', is_error=False)`、例外時はマスク済みメッセージで `notify_browser('Footics Render エラー', f'{type(exc).__name__}: {safe_msg[:160]}', is_error=True)` を呼んだ上で `raise` する。`AudioContext` ビープ音は `try/catch` で囲みオートプレイ制限でも例外を出さない。
- **Concrete Test Cases**:
  - `colab/render_video.ipynb` が有効な JSON（`nbformat: 4`、2 セル構成）であり、`drive.mount` 等の禁止語を含まないこと。
  - `colab/run_render.py` が Python 構文エラーを持たないこと（ユーザー手元で `python3 -m py_compile colab/run_render.py` により最終確認）。
- **Verification**:
  - `bun run task:validate tasks/TASK-235-colab-zero-touch-render.md`
  - `jq -e '.nbformat == 4 and (.cells | length) == 2' colab/render_video.ipynb`
