from __future__ import annotations

import importlib
import sys
import time
import traceback
from datetime import datetime
from pathlib import Path

from render_lib import io_and_notify as _io_and_notify
from render_lib import render_and_verify as _render_and_verify
from render_lib import run_logger as _run_logger

if 'render_lib.io_and_notify' in sys.modules:
    _io_and_notify = importlib.reload(_io_and_notify)
if 'render_lib.run_logger' in sys.modules:
    _run_logger = importlib.reload(_run_logger)
if 'render_lib.render_and_verify' in sys.modules:
    _render_and_verify = importlib.reload(_render_and_verify)

JST = _io_and_notify.JST
sanitize_filename = _io_and_notify.sanitize_filename
redact_secrets = _io_and_notify.redact_secrets
decode_rclone_token = _io_and_notify.decode_rclone_token
parse_remote_dir = _io_and_notify.parse_remote_dir
build_rclone_env = _io_and_notify.build_rclone_env
request_browser_notification_permission = (
    _io_and_notify.request_browser_notification_permission
)
notify_browser = _io_and_notify.notify_browser
ensure_rclone = _io_and_notify.ensure_rclone
run_rclone = _io_and_notify.run_rclone
fetch_json = _io_and_notify.fetch_json
resolve_input_payload = _io_and_notify.resolve_input_payload

RunLogger = _run_logger.RunLogger

ensure_render_environment = _render_and_verify.ensure_render_environment
render_mp4 = _render_and_verify.render_mp4
upload_and_verify = _render_and_verify.upload_and_verify
inspect_and_preview = _render_and_verify.inspect_and_preview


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

    logger = RunLogger(
        input_source=input_source,
        share_id=share_id,
        image_format=image_format,
        crf=crf,
        repo_dir=repo_dir,
    )
    logger.set_secrets(secrets)

    rclone_env: dict[str, str] | None = None
    remote_logs_dir: str | None = None

    request_browser_notification_permission()

    try:
        with logger.phase('rclone_setup'):
            remote_name, remote_dir = parse_remote_dir(drive_remote_dir)
            remote_logs_dir = f'{remote_dir}/logs'
            decoded_token_json, decoded_secrets = decode_rclone_token(rclone_token_b64)
            secrets = decoded_secrets
            logger.set_secrets(secrets)
            rclone_env = build_rclone_env(remote_name, decoded_token_json)

            ensure_rclone()
            remote_output_dir = f'{remote_dir}/output'
            print(f'Checking rclone connectivity: {remote_output_dir}')
            run_rclone(['mkdir', remote_output_dir], rclone_env, secrets)

        with logger.phase('input_fetch'):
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
            resolved_share_id = fallback_stem if input_source == 'share' else None
            logger.set_input_meta(
                title=safe_title,
                resolution=safe_res,
                resolved_share_id=resolved_share_id,
            )

        timestamp = datetime.now(JST).strftime('%Y%m%d_%H%M%S')
        filename = f'{safe_title}_{safe_res}_{timestamp}.mp4'
        local_mp4 = Path('/tmp') / filename
        remote_mp4 = f'{remote_output_dir}/{filename}'

        print(f'Input : {props_path}')
        print(f'Local : {local_mp4}')
        print(f'Remote: {remote_mp4}')
        print(f'Format: {image_format}, CRF: {crf}')

        studio_dir = Path(repo_dir) / 'video-studio'
        ensure_render_environment(studio_dir, logger)

        with logger.phase('render'):
            render_mp4(
                studio_dir=studio_dir,
                props_path=props_path,
                local_mp4=local_mp4,
                image_format=image_format,
                crf=crf,
                logger=logger,
            )

        with logger.phase('upload'):
            file_size_bytes = upload_and_verify(
                local_mp4=local_mp4,
                remote_mp4=remote_mp4,
                rclone_env=rclone_env,
                secrets=secrets,
            )

        with logger.phase('preview'):
            probe = inspect_and_preview(local_mp4, remote_mp4, logger)

        logger.print_summary('success')
        logger.save_logs(
            status='success',
            remote_logs_dir=remote_logs_dir,
            rclone_env=rclone_env,
            output={
                'remote_mp4': remote_mp4,
                'file_size_bytes': file_size_bytes,
                **probe,
            },
        )
        duration = probe['duration_sec']
        elapsed = time.monotonic() - started_at
        notify_browser(
            'Footics Render 完了',
            f'{filename} ({duration:.1f}s / 処理 {elapsed:.0f}s)',
            is_error=False,
        )
        return remote_mp4
    except Exception as exc:
        tb_text = traceback.format_exc()
        logger.print_summary('error')
        logger.save_logs(
            status='error',
            remote_logs_dir=remote_logs_dir,
            rclone_env=rclone_env,
            output=None,
            exc=exc,
            tb_text=tb_text,
        )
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
