from __future__ import annotations

import subprocess
from collections.abc import Sequence
from pathlib import Path

from render_lib.io_and_notify import _display_ipython, run_rclone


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
