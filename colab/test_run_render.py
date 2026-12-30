from __future__ import annotations

import importlib
import inspect
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

COLAB_DIR = Path(__file__).resolve().parent
if str(COLAB_DIR) not in sys.path:
    sys.path.insert(0, str(COLAB_DIR))

import run_render  # noqa: E402
from render_lib import io_and_notify, render_and_verify, run_logger  # noqa: E402


class TestRunRender(unittest.TestCase):
    def test_main_signature_accepts_notebook_kwargs(self) -> None:
        sig = inspect.signature(run_render.main)
        expected = {
            'input_source',
            'footics_base_url',
            'share_id',
            'drive_remote_dir',
            'rclone_token_b64',
            'image_format',
            'crf',
            'repo_dir',
        }
        self.assertTrue(expected.issubset(sig.parameters.keys()))

    def test_importlib_reload_succeeds(self) -> None:
        reloaded = importlib.reload(run_render)
        self.assertTrue(callable(reloaded.main))

    def test_redact_secrets_masks_token_and_ignores_empty(self) -> None:
        text = 'error token=super_secret_token_123 {"access_token": "abcDEF"}'
        masked = io_and_notify.redact_secrets(text, ['', 'super_secret_token_123'])
        self.assertNotIn('super_secret_token_123', masked)
        self.assertNotIn('abcDEF', masked)
        self.assertIn('[REDACTED]', masked)
        self.assertEqual(io_and_notify.redact_secrets('hello world', ['']), 'hello world')

    def test_module_line_counts_under_300(self) -> None:
        targets = [
            COLAB_DIR / 'run_render.py',
            COLAB_DIR / 'render_lib' / 'io_and_notify.py',
            COLAB_DIR / 'render_lib' / 'run_logger.py',
            COLAB_DIR / 'render_lib' / 'render_and_verify.py',
        ]
        for path in targets:
            line_count = len(path.read_text(encoding='utf-8').splitlines())
            self.assertLessEqual(
                line_count,
                300,
                f'{path.name} has {line_count} lines (limit: 300)',
            )

    def test_run_logger_success_payload_schema(self) -> None:
        logger = run_logger.RunLogger(
            input_source='share',
            share_id='',
            image_format='png',
            crf=18,
            repo_dir=COLAB_DIR.parent,
        )
        with logger.phase('rclone_setup'):
            pass
        logger.set_input_meta(
            title='Arsenal Build-up',
            resolution='1080p',
            resolved_share_id='share_123',
        )
        logger.set_node_version('v22.1.0')
        output = {
            'remote_mp4': 'gdrive:footics-render/output/test.mp4',
            'file_size_bytes': 123456,
            'duration_sec': 10.5,
            'width': 1080,
            'height': 1350,
            'fps': '60/1',
            'codec': 'h264',
            'pix_fmt': 'yuv420p',
        }
        payload = logger.build_payload(status='success', output=output, error=None)
        self.assertEqual(payload['schema_version'], 1)
        self.assertEqual(payload['status'], 'success')
        self.assertIsNone(payload['error'])
        self.assertEqual(payload['output'], output)
        self.assertEqual(payload['config']['share_id'], 'share_123')
        self.assertEqual(payload['runtime']['node_version'], 'v22.1.0')
        self.assertEqual(tuple(payload['phases_sec'].keys()), run_logger.PHASE_KEYS)
        self.assertIsNotNone(payload['phases_sec']['rclone_setup'])
        self.assertIsNone(payload['phases_sec']['render'])

    def test_run_logger_two_stage_secret_redaction(self) -> None:
        raw_b64 = 'b64_super_secret_value_999'
        decoded_json = '{"access_token":"tok_abc","refresh_token":"ref_xyz"}'
        logger = run_logger.RunLogger(
            input_source='share',
            share_id='sid_1',
            image_format='png',
            crf=18,
            repo_dir=COLAB_DIR.parent,
        )
        logger.set_secrets([raw_b64, decoded_json, 'tok_abc', 'ref_xyz'])
        logger.append_output(f'stderr leaked {raw_b64} and {decoded_json}')
        exc = RuntimeError(f'boom {raw_b64} {decoded_json}')

        saved = logger.save_logs(
            status='error',
            remote_logs_dir=None,
            rclone_env=None,
            output=None,
            exc=exc,
            tb_text=f'tb {decoded_json}',
        )
        json_path = Path(str(saved['local_json']))
        log_path = Path(str(saved['local_error_log']))
        try:
            json_text = json_path.read_text(encoding='utf-8')
            log_text = log_path.read_text(encoding='utf-8')
            for forbidden in (raw_b64, 'tok_abc', 'ref_xyz'):
                self.assertNotIn(forbidden, json_text)
                self.assertNotIn(forbidden, log_text)
            parsed = json.loads(json_text)
            self.assertEqual(parsed['status'], 'error')
            self.assertIsNone(parsed['output'])
            self.assertIsNone(parsed['error']['remote_error_log'])
        finally:
            json_path.unlink(missing_ok=True)
            log_path.unlink(missing_ok=True)

    def test_run_logger_fallback_to_tmp_when_rclone_fails(self) -> None:
        logger = run_logger.RunLogger(
            input_source='drive',
            share_id='',
            image_format='png',
            crf=18,
            repo_dir=COLAB_DIR.parent,
        )
        saved_no_env = logger.save_logs(
            status='error',
            remote_logs_dir='gdrive:footics-render/logs',
            rclone_env=None,
            output=None,
            exc=ValueError('no env'),
            tb_text='trace',
        )
        self.assertIsNone(saved_no_env['remote_error_log'])
        self.assertIsNone(saved_no_env['remote_json'])
        self.assertTrue(Path(str(saved_no_env['local_json'])).exists())
        self.assertTrue(Path(str(saved_no_env['local_error_log'])).exists())
        Path(str(saved_no_env['local_json'])).unlink(missing_ok=True)
        Path(str(saved_no_env['local_error_log'])).unlink(missing_ok=True)

        with mock.patch.object(
            run_logger, 'run_rclone', side_effect=RuntimeError('upload boom')
        ):
            saved_fail = logger.save_logs(
                status='error',
                remote_logs_dir='gdrive:footics-render/logs',
                rclone_env={'DUMMY': '1'},
                output=None,
                exc=ValueError('with env'),
                tb_text='trace2',
            )
        self.assertIsNone(saved_fail['remote_error_log'])
        self.assertIsNone(saved_fail['remote_json'])
        self.assertTrue(Path(str(saved_fail['local_json'])).exists())
        self.assertTrue(Path(str(saved_fail['local_error_log'])).exists())
        Path(str(saved_fail['local_json'])).unlink(missing_ok=True)
        Path(str(saved_fail['local_error_log'])).unlink(missing_ok=True)

    def test_parse_ffprobe_stream_extracts_metadata(self) -> None:
        sample = '\n'.join(
            [
                'codec_name=h264',
                'pix_fmt=yuv420p',
                'width=1080',
                'height=1350',
                'r_frame_rate=60/1',
            ]
        )
        self.assertEqual(
            render_and_verify.parse_ffprobe_stream(sample),
            {
                'codec': 'h264',
                'pix_fmt': 'yuv420p',
                'width': 1080,
                'height': 1350,
                'fps': '60/1',
            },
        )
        self.assertEqual(
            render_and_verify.parse_ffprobe_stream(''),
            {
                'codec': None,
                'pix_fmt': None,
                'width': None,
                'height': None,
                'fps': None,
            },
        )


if __name__ == '__main__':
    unittest.main()
