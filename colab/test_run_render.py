from __future__ import annotations

import importlib
import inspect
import sys
import unittest
from pathlib import Path

COLAB_DIR = Path(__file__).resolve().parent
if str(COLAB_DIR) not in sys.path:
    sys.path.insert(0, str(COLAB_DIR))

import run_render  # noqa: E402
from render_lib import io_and_notify  # noqa: E402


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
            COLAB_DIR / 'render_lib' / 'render_and_verify.py',
        ]
        for path in targets:
            line_count = len(path.read_text(encoding='utf-8').splitlines())
            self.assertLessEqual(
                line_count,
                300,
                f'{path.name} has {line_count} lines (limit: 300)',
            )


if __name__ == '__main__':
    unittest.main()
