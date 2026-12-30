from __future__ import annotations

import json
import os
import platform
import subprocess
import time
from collections import deque
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any

from render_lib.io_and_notify import JST, redact_secrets, run_rclone, sanitize_filename

PHASE_KEYS: tuple[str, ...] = (
    'rclone_setup',
    'input_fetch',
    'env_node',
    'env_npm',
    'env_browser',
    'render',
    'upload',
    'preview',
)


def _read_ram_gb() -> float | None:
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


def _read_gpu_name() -> str | None:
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
        'ram_gb': _read_ram_gb(),
        'gpu_name': _read_gpu_name(),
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


def get_node_version() -> str | None:
    try:
        res = subprocess.run(
            ['node', '-v'],
            text=True,
            capture_output=True,
            timeout=5,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        return None
    return None


def redact_nested(value: Any, secrets: Sequence[str]) -> Any:
    if isinstance(value, str):
        return redact_secrets(value, secrets)
    if isinstance(value, list):
        return [redact_nested(item, secrets) for item in value]
    if isinstance(value, tuple):
        return [redact_nested(item, secrets) for item in value]
    if isinstance(value, dict):
        return {k: redact_nested(v, secrets) for k, v in value.items()}
    return value


class RunLogger:
    def __init__(
        self,
        *,
        input_source: str,
        share_id: str,
        image_format: str,
        crf: int,
        repo_dir: str | Path,
    ) -> None:
        self.input_source = input_source
        self.share_id = share_id
        self.image_format = image_format
        self.crf = crf
        self.repo_dir = Path(repo_dir)

        self.started_dt = datetime.now(JST)
        self.started_mono = time.monotonic()
        self.run_timestamp = self.started_dt.strftime('%Y%m%d_%H%M%S')

        self.title: str | None = None
        self.resolution: str | None = None
        self.resolved_share_id: str | None = share_id.strip() or None if input_source == 'share' else None
        self.failed_phase: str | None = None

        self.phases_sec: dict[str, float | None] = {k: None for k in PHASE_KEYS}
        self._output_tail: deque[str] = deque(maxlen=300)
        self._secrets: list[str] = []

        self.runtime = collect_runtime_info()
        self.git_commit = collect_git_commit(self.repo_dir)

    def set_secrets(self, secrets: Sequence[str]) -> None:
        self._secrets = [s for s in secrets if s]

    def set_input_meta(
        self,
        *,
        title: str,
        resolution: str,
        resolved_share_id: str | None,
    ) -> None:
        self.title = title
        self.resolution = resolution
        self.resolved_share_id = resolved_share_id

    def set_node_version(self, version: str | None) -> None:
        self.runtime['node_version'] = version

    def append_output(self, text: str) -> None:
        if not text:
            return
        for line in text.splitlines():
            self._output_tail.append(line)

    @contextmanager
    def phase(self, name: str) -> Iterator[None]:
        t0 = time.monotonic()
        print(f'[phase] start: {name}')
        try:
            yield
        except BaseException:
            elapsed = time.monotonic() - t0
            self.phases_sec[name] = round(elapsed, 2)
            self.failed_phase = name
            print(f'[phase] fail : {name} ({elapsed:.1f}s)')
            raise
        elapsed = time.monotonic() - t0
        self.phases_sec[name] = round(elapsed, 2)
        print(f'[phase] done : {name} ({elapsed:.1f}s)')

    def _safe_title(self) -> str:
        return sanitize_filename(self.title) if self.title else 'unknown'

    def print_summary(self, status: str) -> None:
        total = time.monotonic() - self.started_mono
        cpu = self.runtime.get('cpu_count')
        ram = self.runtime.get('ram_gb')
        gpu = self.runtime.get('gpu_name') or 'CPU'
        print(
            f'=== Timing Summary (status={status} | total={total:.1f}s '
            f'| CPU={cpu} | RAM={ram}GB | GPU={gpu}) ==='
        )
        for key in PHASE_KEYS:
            val = self.phases_sec.get(key)
            val_str = f'{val:.1f}s' if val is not None else '-'
            print(f'  {key:<13}: {val_str}')

    def build_payload(
        self,
        *,
        status: str,
        output: dict[str, Any] | None = None,
        error: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        finished_dt = datetime.now(JST)
        total_sec = round(time.monotonic() - self.started_mono, 2)
        safe_title = self._safe_title()
        payload: dict[str, Any] = {
            'schema_version': 1,
            'status': status,
            'run_id': f'{self.run_timestamp}_{safe_title}',
            'started_at': self.started_dt.isoformat(),
            'finished_at': finished_dt.isoformat(),
            'total_sec': total_sec,
            'git_commit': self.git_commit,
            'runtime': dict(self.runtime),
            'config': {
                'input_source': self.input_source,
                'share_id': self.resolved_share_id if self.input_source == 'share' else None,
                'title': self.title,
                'resolution': self.resolution,
                'image_format': self.image_format,
                'crf': self.crf,
            },
            'phases_sec': dict(self.phases_sec),
            'output': output,
            'error': error,
        }
        return redact_nested(payload, self._secrets)

    def _upload_file(
        self,
        local_path: Path,
        remote_logs_dir: str | None,
        rclone_env: dict[str, str] | None,
    ) -> str | None:
        if not remote_logs_dir or not rclone_env:
            print(f'[log] remote upload skipped (no rclone env). Saved locally: {local_path}')
            return None
        remote_path = f'{remote_logs_dir.rstrip("/")}/{local_path.name}'
        try:
            run_rclone(['mkdir', remote_logs_dir], rclone_env, self._secrets)
            run_rclone(['copyto', str(local_path), remote_path], rclone_env, self._secrets)
            print(f'[log] uploaded: {remote_path}')
            return remote_path
        except Exception as exc:
            safe_err = redact_secrets(str(exc), self._secrets)
            print(f'[log] WARN: upload failed ({safe_err}). Saved locally: {local_path}')
            return None

    def save_logs(
        self,
        *,
        status: str,
        remote_logs_dir: str | None,
        rclone_env: dict[str, str] | None,
        output: dict[str, Any] | None = None,
        exc: BaseException | None = None,
        tb_text: str = '',
    ) -> dict[str, str | None]:
        safe_title = self._safe_title()
        result: dict[str, str | None] = {
            'local_json': None,
            'remote_json': None,
            'local_error_log': None,
            'remote_error_log': None,
        }

        if status == 'error':
            log_name = f'{self.run_timestamp}_{safe_title}_error.log'
            local_log = Path('/tmp') / log_name
            raw_log = '\n'.join(self._output_tail) + '\n=== Traceback ===\n' + tb_text
            masked_log = redact_secrets(raw_log, self._secrets)
            local_log.write_text(masked_log, encoding='utf-8')
            result['local_error_log'] = str(local_log)
            result['remote_error_log'] = self._upload_file(
                local_log, remote_logs_dir, rclone_env
            )
            error_obj: dict[str, Any] | None = {
                'failed_phase': self.failed_phase,
                'error_type': type(exc).__name__ if exc is not None else 'Error',
                'error_message': str(exc) if exc is not None else '',
                'traceback': tb_text,
                'remote_error_log': result['remote_error_log'],
            }
            payload = self.build_payload(status='error', output=None, error=error_obj)
            json_name = f'{self.run_timestamp}_{safe_title}_error.json'
        else:
            payload = self.build_payload(status='success', output=output, error=None)
            json_name = f'{self.run_timestamp}_{safe_title}_ok.json'

        local_json = Path('/tmp') / json_name
        json_text = json.dumps(payload, ensure_ascii=False, indent=2)
        masked_json = redact_secrets(json_text, self._secrets)
        local_json.write_text(masked_json, encoding='utf-8')
        result['local_json'] = str(local_json)
        result['remote_json'] = self._upload_file(
            local_json, remote_logs_dir, rclone_env
        )
        return result
