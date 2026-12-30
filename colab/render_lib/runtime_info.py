from __future__ import annotations

import os
import platform
import subprocess
from pathlib import Path
from typing import Any


def read_ram_gb() -> float | None:
    try:
        meminfo = Path('/proc/meminfo').read_text(encoding='utf-8')
        for line in meminfo.splitlines():
            if line.startswith('MemTotal:'):
                parts = line.split()
                kb = int(parts[1])
                return round(kb / (1024 * 1024), 1)
    except Exception:
        return None
    return None


def read_gpu_name() -> str | None:
    try:
        res = subprocess.run(
            ['nvidia-smi', '--query-gpu=name', '--format=csv,noheader'],
            text=True,
            capture_output=True,
            timeout=5,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip().splitlines()[0].strip()
    except Exception:
        return None
    return None


def collect_runtime_info() -> dict[str, Any]:
    try:
        cpu_count = os.cpu_count()
    except Exception:
        cpu_count = None
    try:
        py_ver = platform.python_version()
    except Exception:
        py_ver = None
    return {
        'cpu_count': cpu_count,
        'ram_gb': read_ram_gb(),
        'gpu_name': read_gpu_name(),
        'python_version': py_ver,
        'node_version': None,
    }


def collect_git_commit(repo_dir: str | Path) -> str | None:
    try:
        res = subprocess.run(
            ['git', '-C', str(repo_dir), 'rev-parse', '--short', 'HEAD'],
            text=True,
            capture_output=True,
            timeout=5,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        return None
    return None


def collect_git_head_sha(repo_dir: str | Path) -> str | None:
    try:
        res = subprocess.run(
            ['git', '-C', str(repo_dir), 'rev-parse', 'HEAD'],
            text=True,
            capture_output=True,
            timeout=5,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        return None
    return None


def get_node_version() -> str | None:
    try:
        res = subprocess.run(['node', '-v'], text=True, capture_output=True, timeout=5)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        return None
    return None
