from __future__ import annotations

import importlib
import inspect
import io
import json
import stat
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

COLAB_DIR = Path(__file__).resolve().parent
if str(COLAB_DIR) not in sys.path:
    sys.path.insert(0, str(COLAB_DIR))

import run_render  # noqa: E402
from render_lib import (  # noqa: E402
    cache_and_opt,
    io_and_notify,
    render_and_verify,
    run_logger,
)


class _DummyProc:
    def __init__(self) -> None:
        self.stdout = iter(['rendered ok\n'])

    def wait(self) -> int:
        return 0


class TestRunRender(unittest.TestCase):
    def test_main_signature_backward_compatible(self) -> None:
        sig = inspect.signature(run_render.main)
        old_args = {
            'input_source',
            'footics_base_url',
            'share_id',
            'drive_remote_dir',
            'rclone_token_b64',
            'image_format',
            'crf',
            'repo_dir',
        }
        new_args = {
            'jpeg_quality',
            'x264_preset',
            'concurrency',
            'auto_disconnect',
        }
        self.assertTrue((old_args | new_args).issubset(sig.parameters.keys()))
        for name in new_args:
            self.assertIsNot(sig.parameters[name].default, inspect.Parameter.empty)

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
            *sorted((COLAB_DIR / 'render_lib').glob('*.py')),
        ]
        self.assertGreaterEqual(len(targets), 5)
        for path in targets:
            line_count = len(path.read_text(encoding='utf-8').splitlines())
            self.assertLessEqual(
                line_count,
                300,
                f'{path.name} has {line_count} lines (limit: 300)',
            )

    def test_resolve_concurrency_auto_and_clamp(self) -> None:
        self.assertEqual(
            cache_and_opt.resolve_concurrency(None, cpu_count=2, ram_gb=12.7), 2
        )
        self.assertEqual(
            cache_and_opt.resolve_concurrency(None, cpu_count=8, ram_gb=51.0), 8
        )
        self.assertEqual(
            cache_and_opt.resolve_concurrency(None, cpu_count=16, ram_gb=100.0), 12
        )
        self.assertEqual(
            cache_and_opt.resolve_concurrency(None, cpu_count=8, ram_gb=4.0), 1
        )
        self.assertEqual(
            cache_and_opt.resolve_concurrency(4, cpu_count=2, ram_gb=12.7), 4
        )

    def test_parse_share_ids(self) -> None:
        self.assertEqual(cache_and_opt.parse_share_ids(''), [''])
        self.assertEqual(cache_and_opt.parse_share_ids('id1'), ['id1'])
        self.assertEqual(
            cache_and_opt.parse_share_ids('id1, id2 , ,id3'),
            ['id1', 'id2', 'id3'],
        )

    def test_compute_render_fps(self) -> None:
        self.assertEqual(cache_and_opt.compute_render_fps(18.5, '60/1', 100.0), 11.1)
        self.assertIsNone(cache_and_opt.compute_render_fps(10.0, '60/1', 0.0))
        self.assertIsNone(cache_and_opt.compute_render_fps(10.0, None, 50.0))

    def test_npm_browser_bundle_cache_hit_and_miss(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            repo_dir = root / 'repo'
            studio_dir = repo_dir / 'video-studio'
            (studio_dir / 'node_modules').mkdir(parents=True)
            (studio_dir / 'package-lock.json').write_text('lock-v1', encoding='utf-8')
            (studio_dir / 'package.json').write_text(
                json.dumps({'dependencies': {'remotion': '4.0.1'}}),
                encoding='utf-8',
            )
            npm_marker = root / '.npm.sha'
            browser_marker = root / '.browser.ver'
            bundle_root = root / 'bundles'
            bundle_root.mkdir()
            calls: list[list[str]] = []

            def fake_run(cmd: object, cwd: str) -> None:
                args = list(cmd)  # type: ignore[arg-type]
                calls.append(args)
                if 'bundle' in args:
                    out_dir = Path(args[args.index('--out-dir') + 1])
                    out_dir.mkdir(parents=True, exist_ok=True)
                    (out_dir / 'index.html').write_text('<html/>', encoding='utf-8')

            self.assertFalse(
                cache_and_opt.ensure_npm_cached(
                    studio_dir, fake_run, marker_path=npm_marker
                )
            )
            self.assertTrue(
                cache_and_opt.ensure_npm_cached(
                    studio_dir, fake_run, marker_path=npm_marker
                )
            )
            (studio_dir / 'package-lock.json').write_text('lock-v2', encoding='utf-8')
            self.assertFalse(
                cache_and_opt.ensure_npm_cached(
                    studio_dir, fake_run, marker_path=npm_marker
                )
            )

            self.assertFalse(
                cache_and_opt.ensure_browser_cached(
                    studio_dir, fake_run, marker_path=browser_marker
                )
            )
            self.assertTrue(
                cache_and_opt.ensure_browser_cached(
                    studio_dir, fake_run, marker_path=browser_marker
                )
            )
            (studio_dir / 'package.json').write_text(
                json.dumps({'dependencies': {'remotion': '4.0.2'}}),
                encoding='utf-8',
            )
            self.assertFalse(
                cache_and_opt.ensure_browser_cached(
                    studio_dir, fake_run, marker_path=browser_marker
                )
            )

            with mock.patch.object(
                cache_and_opt, 'collect_git_head_sha', return_value='sha1'
            ):
                b1, hit1 = cache_and_opt.ensure_bundle_cached(
                    repo_dir, studio_dir, fake_run, bundle_root=bundle_root
                )
                b1_hit, hit2 = cache_and_opt.ensure_bundle_cached(
                    repo_dir, studio_dir, fake_run, bundle_root=bundle_root
                )
            self.assertFalse(hit1)
            self.assertTrue(hit2)
            self.assertEqual(b1, b1_hit)

            with mock.patch.object(
                cache_and_opt, 'collect_git_head_sha', return_value='sha2'
            ):
                b2, hit3 = cache_and_opt.ensure_bundle_cached(
                    repo_dir, studio_dir, fake_run, bundle_root=bundle_root
                )
            self.assertFalse(hit3)
            self.assertFalse(b1.exists())
            self.assertTrue((b2 / 'index.html').is_file())
            self.assertEqual(len(calls), 6)

    def test_ensure_rclone_binary_and_apt_fallback(self) -> None:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as zf:
            zf.writestr('rclone-v1.68.0-linux-amd64/rclone', b'fake-rclone-bin')
        fake_resp = mock.Mock(content=buf.getvalue())
        fake_resp.raise_for_status.return_value = None

        with tempfile.TemporaryDirectory() as tmp:
            bin_path = Path(tmp) / 'rclone'
            with (
                mock.patch.object(cache_and_opt.shutil, 'which', return_value=None),
                mock.patch.object(cache_and_opt.requests, 'get', return_value=fake_resp),
                mock.patch.object(cache_and_opt.subprocess, 'run') as run_mock,
            ):
                skipped = cache_and_opt.ensure_rclone(bin_path=bin_path)
            self.assertFalse(skipped)
            self.assertEqual(bin_path.read_bytes(), b'fake-rclone-bin')
            self.assertEqual(stat.S_IMODE(bin_path.stat().st_mode), 0o755)
            run_mock.assert_not_called()

            ok_res = mock.Mock(returncode=0, stdout='', stderr='')
            with (
                mock.patch.object(cache_and_opt.shutil, 'which', return_value=None),
                mock.patch.object(
                    cache_and_opt.requests, 'get', side_effect=RuntimeError('net fail')
                ),
                mock.patch.object(
                    cache_and_opt.subprocess, 'run', return_value=ok_res
                ) as run_mock,
            ):
                skipped_fb = cache_and_opt.ensure_rclone(bin_path=bin_path)
            self.assertFalse(skipped_fb)
            self.assertEqual(run_mock.call_count, 2)

            with mock.patch.object(
                cache_and_opt.shutil, 'which', return_value='/usr/local/bin/rclone'
            ):
                self.assertTrue(cache_and_opt.ensure_rclone(bin_path=bin_path))

    def test_auto_disconnect_success_only(self) -> None:
        fake_probe = {
            'duration_sec': 10.0,
            'width': 1080,
            'height': 1350,
            'fps': '60/1',
            'codec': 'h264',
            'pix_fmt': 'yuv420p',
        }
        with (
            mock.patch.object(run_render, 'request_browser_notification_permission'),
            mock.patch.object(
                run_render, 'decode_rclone_token', return_value=('{}', ['tok'])
            ),
            mock.patch.object(
                run_render, 'build_rclone_env', return_value={'RCLONE': '1'}
            ),
            mock.patch.object(run_render, 'ensure_rclone', return_value=True),
            mock.patch.object(run_render, 'run_rclone'),
            mock.patch.object(
                run_render,
                'ensure_render_environment',
                return_value=('v22.1.0', Path('/tmp/bundle')),
            ),
            mock.patch.object(
                run_render,
                'resolve_input_payload',
                return_value=(Path('/tmp/p.json'), {'title': 'T'}, 'sid1'),
            ),
            mock.patch.object(run_render, 'render_mp4'),
            mock.patch.object(run_render, 'upload_and_verify', return_value=1024),
            mock.patch.object(
                run_render, 'inspect_and_preview', return_value=fake_probe
            ),
            mock.patch.object(run_render, 'notify_browser'),
            mock.patch.object(run_render.RunLogger, 'save_logs', return_value={}),
            mock.patch.object(run_render, 'maybe_auto_disconnect') as disc_mock,
        ):
            res = run_render.main(auto_disconnect=True, rclone_token_b64='dGVzdA==')
            self.assertTrue(res.endswith('.mp4'))
            disc_mock.assert_called_once_with(True)

        with (
            mock.patch.object(run_render, 'request_browser_notification_permission'),
            mock.patch.object(
                run_render, 'decode_rclone_token', return_value=('{}', ['tok'])
            ),
            mock.patch.object(
                run_render, 'build_rclone_env', return_value={'RCLONE': '1'}
            ),
            mock.patch.object(run_render, 'ensure_rclone', return_value=True),
            mock.patch.object(run_render, 'run_rclone'),
            mock.patch.object(
                run_render,
                'ensure_render_environment',
                return_value=('v22.1.0', Path('/tmp/bundle')),
            ),
            mock.patch.object(
                run_render,
                'resolve_input_payload',
                return_value=(Path('/tmp/p.json'), {'title': 'T'}, 'sid1'),
            ),
            mock.patch.object(
                run_render, 'render_mp4', side_effect=RuntimeError('render boom')
            ),
            mock.patch.object(run_render, 'notify_browser'),
            mock.patch.object(run_render.RunLogger, 'save_logs', return_value={}),
            mock.patch.object(run_render, 'maybe_auto_disconnect') as disc_mock,
        ):
            with self.assertRaises(RuntimeError):
                run_render.main(auto_disconnect=True, rclone_token_b64='dGVzdA==')
            disc_mock.assert_not_called()

    def test_parse_ffprobe_stream_with_duration(self) -> None:
        sample = '\n'.join(
            [
                'codec_name=h264',
                'pix_fmt=yuv420p',
                'width=1080',
                'height=1350',
                'r_frame_rate=60/1',
                'duration=18.500',
            ]
        )
        self.assertEqual(
            render_and_verify.parse_ffprobe_stream(sample),
            {
                'duration_sec': 18.5,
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
                'duration_sec': 0.0,
                'codec': None,
                'pix_fmt': None,
                'width': None,
                'height': None,
                'fps': None,
            },
        )

    def test_render_mp4_flags(self) -> None:
        logger = run_logger.RunLogger(
            input_source='share',
            share_id='sid_1',
            image_format='jpeg',
            crf=18,
            repo_dir=COLAB_DIR.parent,
        )
        with mock.patch.object(
            render_and_verify.subprocess, 'Popen', return_value=_DummyProc()
        ) as popen_mock:
            render_and_verify.render_mp4(
                studio_dir=Path('/tmp/studio'),
                entry_point=Path('/tmp/bundle-sha'),
                props_path=Path('/tmp/props.json'),
                local_mp4=Path('/tmp/out.mp4'),
                image_format='jpeg',
                jpeg_quality=92,
                crf=18,
                x264_preset='fast',
                concurrency=2,
                logger=logger,
            )
            jpeg_cmd = popen_mock.call_args[0][0]
            self.assertIn('/tmp/bundle-sha', jpeg_cmd)
            self.assertIn('--jpeg-quality=92', jpeg_cmd)
            self.assertIn('--x264-preset=fast', jpeg_cmd)
            self.assertIn('--concurrency=2', jpeg_cmd)

            render_and_verify.render_mp4(
                studio_dir=Path('/tmp/studio'),
                entry_point=Path('/tmp/bundle-sha'),
                props_path=Path('/tmp/props.json'),
                local_mp4=Path('/tmp/out.mp4'),
                image_format='png',
                jpeg_quality=92,
                crf=18,
                x264_preset='fast',
                concurrency=2,
                logger=logger,
            )
            png_cmd = popen_mock.call_args[0][0]
            self.assertFalse(any(a.startswith('--jpeg-quality=') for a in png_cmd))

    def test_run_logger_extended_schema(self) -> None:
        logger = run_logger.RunLogger(
            input_source='share',
            share_id='',
            image_format='jpeg',
            jpeg_quality=90,
            crf=20,
            x264_preset='veryfast',
            concurrency=4,
            auto_disconnect=True,
            repo_dir=COLAB_DIR.parent,
        )
        with logger.phase('bundle'):
            pass
        logger.set_cache_hit('bundle_cache_hit', True)
        payload = logger.build_payload(status='success', output=None, error=None)
        self.assertEqual(tuple(payload['phases_sec'].keys()), run_logger.PHASE_KEYS)
        self.assertIn('bundle', payload['phases_sec'])
        self.assertIsNotNone(payload['phases_sec']['bundle'])
        self.assertEqual(payload['config']['jpeg_quality'], 90)
        self.assertEqual(payload['config']['x264_preset'], 'veryfast')
        self.assertEqual(payload['config']['concurrency'], 4)
        self.assertTrue(payload['config']['auto_disconnect'])
        self.assertEqual(tuple(payload['cache_hits'].keys()), run_logger.CACHE_HIT_KEYS)
        self.assertTrue(payload['cache_hits']['bundle_cache_hit'])
        self.assertFalse(payload['cache_hits']['rclone_skipped'])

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


if __name__ == '__main__':
    unittest.main()
