from __future__ import annotations

import subprocess
from collections.abc import Sequence
from pathlib import Path
from typing import TypedDict

from render_lib.cache_and_opt import (
    ensure_browser_cached,
    ensure_bundle_cached,
    ensure_npm_cached,
)
from render_lib.io_and_notify import _display_ipython, run_rclone
from render_lib.run_logger import RunLogger
from render_lib.runtime_info import get_node_version


class VideoProbeInfo(TypedDict):
    duration_sec: float
    width: int | None
    height: int | None
    fps: str | None
    codec: str | None
    pix_fmt: str | None


def parse_ffprobe_stream(probe_out: str) -> VideoProbeInfo:
    raw: dict[str, str] = {}
    for line in probe_out.splitlines():
        if '=' not in line:
            continue
        key, value = line.split('=', 1)
        raw[key.strip()] = value.strip()

    def _to_int(val: str | None) -> int | None:
        if not val:
            return None
        try:
            return int(val)
        except ValueError:
            return None

    def _to_float(val: str | None) -> float:
        if not val:
            return 0.0
        try:
            return float(val)
        except ValueError:
            return 0.0

    return {
        'duration_sec': _to_float(raw.get('duration')),
        'codec': raw.get('codec_name') or None,
        'pix_fmt': raw.get('pix_fmt') or None,
        'width': _to_int(raw.get('width')),
        'height': _to_int(raw.get('height')),
        'fps': raw.get('r_frame_rate') or None,
    }


def _get_node_major() -> int:
    try:
        out = subprocess.check_output(['node', '-v'], text=True).strip()
        return int(out.lstrip('v').split('.')[0])
    except Exception:
        return 0


def _run_logged(
    cmd: Sequence[str],
    *,
    logger: RunLogger,
    cwd: str | None = None,
) -> None:
    res = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)
    if res.stdout:
        print(res.stdout)
        logger.append_output(res.stdout)
    if res.stderr:
        print(res.stderr)
        logger.append_output(res.stderr)
    if res.returncode != 0:
        raise subprocess.CalledProcessError(
            res.returncode, list(cmd), output=res.stdout, stderr=res.stderr
        )


def ensure_render_environment(
    repo_dir: Path, studio_dir: Path, logger: RunLogger
) -> tuple[str | None, Path]:
    with logger.phase('env_node'):
        if _get_node_major() < 22:
            setup_res = subprocess.run(
                'curl -fsSL https://deb.nodesource.com/setup_22.x | bash -',
                shell=True,
                text=True,
                capture_output=True,
            )
            if setup_res.stdout:
                print(setup_res.stdout)
                logger.append_output(setup_res.stdout)
            if setup_res.stderr:
                print(setup_res.stderr)
                logger.append_output(setup_res.stderr)
            if setup_res.returncode != 0:
                raise subprocess.CalledProcessError(
                    setup_res.returncode,
                    'curl -fsSL https://deb.nodesource.com/setup_22.x | bash -',
                    output=setup_res.stdout,
                    stderr=setup_res.stderr,
                )
            _run_logged(['apt-get', 'install', '-y', 'nodejs'], logger=logger)
        node_ver = get_node_version()
        logger.set_node_version(node_ver)

    def _run_cmd(cmd: Sequence[str], cwd: str) -> None:
        _run_logged(cmd, logger=logger, cwd=cwd)

    with logger.phase('env_npm'):
        npm_skipped = ensure_npm_cached(studio_dir, _run_cmd)
        logger.set_cache_hit('env_npm_skipped', npm_skipped)

    with logger.phase('env_browser'):
        browser_skipped = ensure_browser_cached(studio_dir, _run_cmd)
        logger.set_cache_hit('env_browser_skipped', browser_skipped)

    with logger.phase('bundle'):
        bundle_dir, bundle_hit = ensure_bundle_cached(repo_dir, studio_dir, _run_cmd)
        logger.set_cache_hit('bundle_cache_hit', bundle_hit)

    print('Environment ready.')
    return node_ver, bundle_dir


def render_mp4(
    *,
    studio_dir: Path,
    entry_point: Path,
    props_path: Path,
    local_mp4: Path,
    image_format: str,
    jpeg_quality: int,
    crf: int,
    x264_preset: str,
    concurrency: int,
    logger: RunLogger,
) -> None:
    cmd = [
        'npx',
        'remotion',
        'render',
        str(entry_point),
        'TacticalBoard',
        str(local_mp4),
        f'--props={props_path}',
        '--codec=h264',
        '--pixel-format=yuv420p',
        f'--image-format={image_format}',
        f'--crf={crf}',
        f'--x264-preset={x264_preset}',
        f'--concurrency={concurrency}',
    ]
    if image_format == 'jpeg':
        cmd.append(f'--jpeg-quality={jpeg_quality}')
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
        logger.append_output(line)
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


def inspect_and_preview(
    local_mp4: Path,
    remote_mp4: str,
    logger: RunLogger,
) -> VideoProbeInfo:
    probe_cmd = [
        'ffprobe',
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=codec_name,pix_fmt,width,height,r_frame_rate:format=duration',
        '-of',
        'default=noprint_wrappers=1',
        str(local_mp4),
    ]
    probe_out = subprocess.check_output(probe_cmd, text=True)
    print(probe_out)
    logger.append_output(probe_out)
    meta = parse_ffprobe_stream(probe_out)
    duration = meta['duration_sec']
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
    return {
        'duration_sec': duration,
        'width': meta['width'],
        'height': meta['height'],
        'fps': meta['fps'],
        'codec': meta['codec'],
        'pix_fmt': meta['pix_fmt'],
    }
