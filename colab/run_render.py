from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import time
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

JST = timezone(timedelta(hours=9))


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', '_', name).strip().strip('.')
    return cleaned or 'footics-video'


def redact_secrets(text: str, secrets: Sequence[str]) -> str:
    masked = text
    unique_secrets = sorted(
        {s for s in secrets if s and len(s) > 3},
        key=len,
        reverse=True,
    )
    for secret in unique_secrets:
        masked = masked.replace(secret, '[REDACTED]')
    masked = re.sub(
        r'("(?:access_token|refresh_token)"\s*:\s*")([^"]+)(")',
        r'\1[REDACTED]\3',
        masked,
    )
    return masked


def decode_rclone_token(token_b64: str) -> tuple[str, list[str]]:
    raw = (token_b64 or '').strip()
    if not raw:
        raise ValueError(
            'Colab シークレット RCLONE_GDRIVE_TOKEN_B64 を設定してください。'
        )
    try:
        decoded = base64.b64decode(raw.encode('ascii'), validate=True).decode('utf-8').strip()
    except Exception:
        raise ValueError(
            'RCLONE_GDRIVE_TOKEN_B64 の Base64 デコードに失敗しました。シークレット値を確認してください。'
        ) from None

    try:
        parsed = json.loads(decoded)
    except Exception:
        raise ValueError(
            'RCLONE_GDRIVE_TOKEN_B64 のデコード結果が有効な JSON ではありません。'
        ) from None

    if not isinstance(parsed, dict) or (
        not parsed.get('access_token') and not parsed.get('refresh_token')
    ):
        raise ValueError(
            'RCLONE_GDRIVE_TOKEN_B64 に有効な OAuth トークン JSON が含まれていません。'
        )

    secrets = [raw, decoded]
    for key in ('access_token', 'refresh_token'):
        val = parsed.get(key)
        if isinstance(val, str) and val:
            secrets.append(val)
    return decoded, secrets


def parse_remote_dir(drive_remote_dir: str) -> tuple[str, str]:
    cleaned = (drive_remote_dir or '').strip().rstrip('/')
    if ':' not in cleaned:
        raise ValueError(
            "DRIVE_REMOTE_DIR は 'gdrive:footics-render' のような '<remote>:<path>' 形式で指定してください。"
        )
    remote_name = cleaned.split(':', 1)[0].strip()
    if not remote_name:
        raise ValueError(
            "DRIVE_REMOTE_DIR のリモート名が空です（例: 'gdrive:footics-render'）。"
        )
    return remote_name, cleaned


def build_rclone_env(remote_name: str, decoded_token_json: str) -> dict[str, str]:
    env_remote = re.sub(r'[^A-Za-z0-9]', '_', remote_name).upper()
    env = os.environ.copy()
    env[f'RCLONE_CONFIG_{env_remote}_TYPE'] = 'drive'
    env[f'RCLONE_CONFIG_{env_remote}_SCOPE'] = 'drive'
    env[f'RCLONE_CONFIG_{env_remote}_TOKEN'] = decoded_token_json
    return env


def _display_ipython(obj: Any) -> None:
    try:
        from IPython.display import display
    except Exception:
        return
    display(obj)


def request_browser_notification_permission() -> None:
    try:
        from IPython.display import Javascript
    except Exception:
        return
    js = """
    (() => {
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          Notification.requestPermission().catch(() => {});
        }
      } catch (_) {}
    })();
    """
    _display_ipython(Javascript(js))


def notify_browser(title: str, body: str, is_error: bool = False) -> None:
    try:
        from IPython.display import Javascript
    except Exception:
        return
    js_title = json.dumps(title)
    js_body = json.dumps(body)
    js_is_error = 'true' if is_error else 'false'
    js = f"""
    (() => {{
      const title = {js_title};
      const body = {js_body};
      const isError = {js_is_error};

      try {{
        if (typeof Notification !== 'undefined') {{
          if (Notification.permission === 'granted') {{
            new Notification(title, {{ body }});
          }} else if (Notification.permission === 'default') {{
            Notification.requestPermission()
              .then((permission) => {{
                if (permission === 'granted') {{
                  new Notification(title, {{ body }});
                }}
              }})
              .catch(() => {{}});
          }}
        }}
      }} catch (_) {{}}

      try {{
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const notes = isError ? [280, 190] : [880, 1174.66];
        const wave = isError ? 'sawtooth' : 'sine';
        const dur = isError ? 0.22 : 0.15;
        notes.forEach((freq, idx) => {{
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const start = ctx.currentTime + idx * (dur + 0.05);
          osc.type = wave;
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.exponentialRampToValueAtTime(0.18, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + dur + 0.02);
        }});
      }} catch (_) {{}}
    }})();
    """
    _display_ipython(Javascript(js))


def ensure_rclone() -> None:
    if shutil.which('rclone') is not None:
        return
    print('Installing rclone...')
    for cmd in (
        ['apt-get', 'update', '-qq'],
        ['apt-get', 'install', '-y', '-qq', 'rclone'],
    ):
        res = subprocess.run(cmd, text=True, capture_output=True)
        if res.returncode != 0:
            detail = (res.stderr or res.stdout or '').strip()[:300]
            raise RuntimeError(f"rclone の導入に失敗しました ({' '.join(cmd)}): {detail}")


def run_rclone(
    args: Sequence[str],
    rclone_env: dict[str, str],
    secrets: Sequence[str],
) -> subprocess.CompletedProcess[str]:
    cmd = ['rclone', '--config', '/dev/null', *args]
    res = subprocess.run(cmd, env=rclone_env, text=True, capture_output=True)
    if res.returncode != 0:
        detail = redact_secrets((res.stderr or res.stdout or '').strip(), secrets)
        action = ' '.join(args[:2])
        raise RuntimeError(
            f'rclone {action} に失敗しました (exit {res.returncode}): {detail[:300]}'
        )
    return res


def fetch_json(url: str) -> dict[str, Any]:
    resp = requests.get(
        url,
        headers={
            'User-Agent': 'Mozilla/5.0 (compatible; FooticsColab/1.0)',
            'Accept': 'application/json',
        },
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    if not isinstance(data, dict):
        raise ValueError(f'期待しない JSON レスポンス形式です: {url}')
    return data


def _parse_iso_time(raw: Any) -> datetime:
    text = str(raw or '').strip()
    if not text:
        return datetime.min.replace(tzinfo=timezone.utc)
    try:
        return datetime.fromisoformat(text.replace('Z', '+00:00'))
    except ValueError:
        return datetime.min.replace(tzinfo=timezone.utc)


def resolve_input_payload(
    *,
    input_source: str,
    footics_base_url: str,
    share_id: str,
    remote_dir: str,
    rclone_env: dict[str, str],
    secrets: Sequence[str],
) -> tuple[Path, dict[str, Any], str]:
    if input_source == 'share':
        base_url = footics_base_url.rstrip('/')
        if not base_url:
            raise ValueError(
                'INPUT_SOURCE="share" の場合は FOOTICS_BASE_URL を指定してください。'
            )
        sid = share_id.strip()
        if not sid:
            listing = fetch_json(f'{base_url}/api/tactical-export/share')
            items = listing.get('items', [])
            if not items:
                raise FileNotFoundError('Share API に共有データが見つかりません。')
            sid = str(items[0]['shareId'])
        payload_wrap = fetch_json(f'{base_url}/api/tactical-export/share?id={sid}')
        payload = payload_wrap['data']
        props_path = Path('/tmp/footics-share-input.json')
        props_path.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
        return props_path, payload, sid

    if input_source == 'drive':
        remote_input_dir = f'{remote_dir}/input'
        res = run_rclone(
            ['lsjson', remote_input_dir, '--files-only', '--include', '*.json'],
            rclone_env,
            secrets,
        )
        entries = json.loads(res.stdout or '[]')
        if not entries:
            raise FileNotFoundError(
                f'{remote_input_dir} に JSON ファイルが見つかりません。\n'
                'Footics のエクスポートモーダル（Video タブ）から Studio JSON を保存して配置してください。'
            )
        latest = max(entries, key=lambda item: _parse_iso_time(item.get('ModTime')))
        latest_name = str(latest['Name'])
        props_path = Path('/tmp/footics-drive-input.json')
        run_rclone(
            ['copyto', f'{remote_input_dir}/{latest_name}', str(props_path)],
            rclone_env,
            secrets,
        )
        payload = json.loads(props_path.read_text(encoding='utf-8'))
        return props_path, payload, Path(latest_name).stem

    raise ValueError(
        f"未対応の INPUT_SOURCE です: {input_source!r}（'share' または 'drive' を指定してください）"
    )


def _get_node_major() -> int:
    try:
        out = subprocess.check_output(['node', '-v'], text=True).strip()
        return int(out.lstrip('v').split('.')[0])
    except Exception:
        return 0


def _run_logged(cmd: Sequence[str], cwd: str | None = None) -> None:
    res = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)
    if res.stdout:
        print(res.stdout)
    if res.stderr:
        print(res.stderr)
    if res.returncode != 0:
        raise subprocess.CalledProcessError(
            res.returncode, list(cmd), output=res.stdout, stderr=res.stderr
        )


def ensure_render_environment(studio_dir: Path) -> None:
    if _get_node_major() < 22:
        subprocess.run(
            'curl -fsSL https://deb.nodesource.com/setup_22.x | bash -',
            shell=True,
            check=True,
        )
        subprocess.run(['apt-get', 'install', '-y', 'nodejs'], check=True)

    _run_logged(['npm', 'ci'], cwd=str(studio_dir))
    _run_logged(['npx', 'remotion', 'browser', 'ensure'], cwd=str(studio_dir))
    print('Environment ready.')


def render_mp4(
    *,
    studio_dir: Path,
    props_path: Path,
    local_mp4: Path,
    image_format: str,
    crf: int,
) -> None:
    cmd = [
        'npx',
        'remotion',
        'render',
        'src/index.ts',
        'TacticalBoard',
        str(local_mp4),
        f'--props={props_path}',
        '--codec=h264',
        '--pixel-format=yuv420p',
        f'--image-format={image_format}',
        f'--crf={crf}',
    ]
    proc = subprocess.Popen(
        cmd,
        cwd=str(studio_dir),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        print(line, end='')
    rc = proc.wait()
    if rc != 0:
        raise subprocess.CalledProcessError(rc, cmd)
    print(f'Rendered: {local_mp4}')


def upload_and_verify(
    *,
    local_mp4: Path,
    remote_mp4: str,
    rclone_env: dict[str, str],
    secrets: Sequence[str],
) -> int:
    print(f'Uploading to {remote_mp4} ...')
    run_rclone(['copyto', str(local_mp4), remote_mp4], rclone_env, secrets)
    lsl_res = run_rclone(['lsl', remote_mp4], rclone_env, secrets)
    lines = [line.strip() for line in lsl_res.stdout.splitlines() if line.strip()]
    if not lines:
        raise RuntimeError(
            f'アップロード検証に失敗しました（リモートファイルが見つかりません）: {remote_mp4}'
        )
    try:
        remote_size = int(lines[0].split()[0])
    except (IndexError, ValueError):
        raise RuntimeError(
            f'アップロード検証に失敗しました（サイズ取得不可）: {remote_mp4}'
        ) from None
    if remote_size <= 0:
        raise RuntimeError(
            f'アップロード検証に失敗しました（ファイルサイズが 0 バイト）: {remote_mp4}'
        )
    print(f'Verified upload: {remote_mp4} ({remote_size:,} bytes)')
    return remote_size


def inspect_and_preview(local_mp4: Path, remote_mp4: str) -> float:
    probe_cmd = [
        'ffprobe',
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=codec_name,pix_fmt,width,height,r_frame_rate,duration',
        '-of',
        'default=noprint_wrappers=1',
        str(local_mp4),
    ]
    probe_out = subprocess.check_output(probe_cmd, text=True)
    print(probe_out)

    dur_cmd = [
        'ffprobe',
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        str(local_mp4),
    ]
    duration = float(subprocess.check_output(dur_cmd, text=True).strip())
    timestamps = [
        ('start', 0.0),
        ('mid', duration * 0.5),
        ('end', max(0.0, duration - 0.1)),
    ]

    try:
        from IPython.display import Image
    except Exception:
        Image = None

    for label, ts in timestamps:
        frame_path = f'/tmp/footics-check-{label}.jpg'
        subprocess.run(
            [
                'ffmpeg',
                '-y',
                '-ss',
                f'{ts:.3f}',
                '-i',
                str(local_mp4),
                '-frames:v',
                '1',
                frame_path,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        print(f'--- {label} ({ts:.2f}s) ---')
        if Image is not None:
            _display_ipython(Image(filename=frame_path))
    print(f'Local file : {local_mp4}')
    print(f'Remote file: {remote_mp4}')
    return duration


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
) -> str:
    started_at = time.monotonic()
    secrets: list[str] = []
    if rclone_token_b64:
        secrets.append(rclone_token_b64.strip())

    request_browser_notification_permission()

    try:
        remote_name, remote_dir = parse_remote_dir(drive_remote_dir)
        decoded_token_json, decoded_secrets = decode_rclone_token(rclone_token_b64)
        secrets = decoded_secrets
        rclone_env = build_rclone_env(remote_name, decoded_token_json)

        ensure_rclone()
        remote_output_dir = f'{remote_dir}/output'
        print(f'Checking rclone connectivity: {remote_output_dir}')
        run_rclone(['mkdir', remote_output_dir], rclone_env, secrets)

        props_path, payload, fallback_stem = resolve_input_payload(
            input_source=input_source,
            footics_base_url=footics_base_url,
            share_id=share_id,
            remote_dir=remote_dir,
            rclone_env=rclone_env,
            secrets=secrets,
        )

        safe_title = sanitize_filename(str(payload.get('title') or fallback_stem))
        safe_res = sanitize_filename(str(payload.get('resolution') or '1080p'))
        timestamp = datetime.now(JST).strftime('%Y%m%d_%H%M%S')
        filename = f'{safe_title}_{safe_res}_{timestamp}.mp4'
        local_mp4 = Path('/tmp') / filename
        remote_mp4 = f'{remote_output_dir}/{filename}'

        print(f'Input : {props_path}')
        print(f'Local : {local_mp4}')
        print(f'Remote: {remote_mp4}')
        print(f'Format: {image_format}, CRF: {crf}')

        studio_dir = Path(repo_dir) / 'video-studio'
        ensure_render_environment(studio_dir)
        render_mp4(
            studio_dir=studio_dir,
            props_path=props_path,
            local_mp4=local_mp4,
            image_format=image_format,
            crf=crf,
        )
        upload_and_verify(
            local_mp4=local_mp4,
            remote_mp4=remote_mp4,
            rclone_env=rclone_env,
            secrets=secrets,
        )
        duration = inspect_and_preview(local_mp4, remote_mp4)
        elapsed = time.monotonic() - started_at
        notify_browser(
            'Footics Render 完了',
            f'{filename} ({duration:.1f}s / 処理 {elapsed:.0f}s)',
            is_error=False,
        )
        return remote_mp4
    except Exception as exc:
        raw_msg = str(exc)
        safe_msg = redact_secrets(raw_msg, secrets)
        notify_browser(
            'Footics Render エラー',
            f'{type(exc).__name__}: {safe_msg[:160]}',
            is_error=True,
        )
        if safe_msg != raw_msg:
            raise RuntimeError(f'{type(exc).__name__}: {safe_msg}') from None
        raise
