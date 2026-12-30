from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import subprocess
import time
import zipfile
from collections.abc import Callable, Sequence
from fractions import Fraction
from pathlib import Path

import requests

from render_lib.runtime_info import collect_git_head_sha, read_ram_gb

RCLONE_ZIP_URL = 'https://downloads.rclone.org/rclone-current-linux-amd64.zip'


def resolve_concurrency(
    concurrency: int | None,
    *,
    cpu_count: int | None = None,
    ram_gb: float | None = None,
) -> int:
    if concurrency is not None:
        return max(1, int(concurrency))
    cpus = cpu_count or os.cpu_count() or 2
    ram = ram_gb if ram_gb is not None else (read_ram_gb() or 12.0)
    return max(1, min(cpus, int(ram // 2.5), 12))


def parse_share_ids(share_id: str) -> list[str]:
    ids = [part.strip() for part in share_id.split(',') if part.strip()]
    return ids if ids else ['']


def compute_render_fps(
    duration_sec: float | None,
    fps: str | None,
    render_sec: float | None,
) -> float | None:
    if duration_sec is None or fps is None or render_sec is None:
        return None
    if duration_sec <= 0 or render_sec <= 0:
        return None
    try:
        fps_float = float(Fraction(fps.strip()))
    except (ValueError, ZeroDivisionError):
        return None
    if fps_float <= 0:
        return None
    return round((duration_sec * fps_float) / render_sec, 2)


def ensure_rclone(*, bin_path: Path = Path('/usr/local/bin/rclone')) -> bool:
    if shutil.which('rclone') is not None:
        return True
    print('Installing rclone...')
    try:
        resp = requests.get(RCLONE_ZIP_URL, timeout=30)
        resp.raise_for_status()
        with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
            target = next(
                (
                    info
                    for info in zf.infolist()
                    if not info.is_dir() and Path(info.filename).name == 'rclone'
                ),
                None,
            )
            if target is None:
                raise RuntimeError('rclone binary not found in zip archive')
            bin_path.parent.mkdir(parents=True, exist_ok=True)
            bin_path.write_bytes(zf.read(target.filename))
            bin_path.chmod(0o755)
        return False
    except Exception as exc:
        print(f'Warning: rclone binary download failed ({exc}); falling back to apt-get.')

    for cmd in (
        ['apt-get', 'update', '-qq'],
        ['apt-get', 'install', '-y', '-qq', 'rclone'],
    ):
        res = subprocess.run(cmd, text=True, capture_output=True)
        if res.returncode != 0:
            detail = (res.stderr or res.stdout or '').strip()[:300]
            raise RuntimeError(f"rclone の導入に失敗しました ({' '.join(cmd)}): {detail}")
    return False


def _sha256_file(path: Path) -> str | None:
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()
    except OSError:
        return None


def _read_marker(path: Path) -> str | None:
    try:
        return path.read_text(encoding='utf-8').strip()
    except OSError:
        return None


def _write_marker(path: Path, value: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value, encoding='utf-8')


def ensure_npm_cached(
    studio_dir: Path,
    run_cmd: Callable[[Sequence[str], str], None],
    *,
    marker_path: Path = Path('/tmp/.footics-npm-lock.sha256'),
) -> bool:
    lock_sha = _sha256_file(studio_dir / 'package-lock.json')
    node_modules_ok = (studio_dir / 'node_modules').is_dir()
    if lock_sha is not None and node_modules_ok and _read_marker(marker_path) == lock_sha:
        return True
    run_cmd(['npm', 'ci', '--no-audit', '--no-fund', '--prefer-offline'], str(studio_dir))
    if lock_sha is not None:
        _write_marker(marker_path, lock_sha)
    return False


def _read_browser_cache_key(studio_dir: Path) -> str | None:
    pkg_path = studio_dir / 'package.json'
    try:
        pkg = json.loads(pkg_path.read_text(encoding='utf-8'))
        deps = pkg.get('dependencies') or {}
        dev_deps = pkg.get('devDependencies') or {}
        ver = deps.get('remotion') or dev_deps.get('remotion')
        if isinstance(ver, str) and ver.strip():
            return ver.strip()
    except (OSError, json.JSONDecodeError, AttributeError):
        pass
    return _sha256_file(studio_dir / 'package-lock.json')


def ensure_browser_cached(
    studio_dir: Path,
    run_cmd: Callable[[Sequence[str], str], None],
    *,
    marker_path: Path = Path('/tmp/.footics-remotion-browser.ver'),
) -> bool:
    cache_key = _read_browser_cache_key(studio_dir)
    if cache_key is not None and _read_marker(marker_path) == cache_key:
        return True
    run_cmd(['npx', 'remotion', 'browser', 'ensure'], str(studio_dir))
    if cache_key is not None:
        _write_marker(marker_path, cache_key)
    return False


def ensure_bundle_cached(
    repo_dir: Path,
    studio_dir: Path,
    run_cmd: Callable[[Sequence[str], str], None],
    *,
    bundle_root: Path = Path('/tmp'),
) -> tuple[Path, bool]:
    sha = collect_git_head_sha(repo_dir)
    if sha:
        out_dir = bundle_root / f'footics-bundle-{sha}'
        if (out_dir / 'index.html').is_file():
            return out_dir, True
    else:
        out_dir = bundle_root / 'footics-bundle-nocache'

    for old_dir in bundle_root.glob('footics-bundle-*'):
        if old_dir.is_dir():
            shutil.rmtree(old_dir, ignore_errors=True)

    run_cmd(
        ['npx', 'remotion', 'bundle', 'src/index.ts', '--out-dir', str(out_dir)],
        str(studio_dir),
    )
    return out_dir, False


def maybe_auto_disconnect(enabled: bool, *, sleep_sec: float = 3.0) -> bool:
    if not enabled:
        return False
    time.sleep(sleep_sec)
    try:
        from google.colab import runtime  # type: ignore[import-not-found]

        runtime.unassign()
        return True
    except Exception:
        return False
