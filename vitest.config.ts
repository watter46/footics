import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: [
      'src/**/*.{test,spec}.{ts,tsx}',
      'tests/**/*.{test,spec}.{ts,tsx}',
      'extension/**/*.{test,spec}.{ts,tsx}',
      'video-studio/**/*.{test,spec}.{ts,tsx}',
    ],
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@video': path.resolve(__dirname, './video-studio/src'),
      '~': path.resolve(__dirname, './extension'),
      remotion: path.resolve(__dirname, './video-studio/node_modules/remotion'),
      '@remotion/google-fonts/Inter': path.resolve(
        __dirname,
        './video-studio/node_modules/@remotion/google-fonts/dist/esm/Inter.mjs',
      ),
      '@remotion/google-fonts/NotoSansJP': path.resolve(
        __dirname,
        './video-studio/node_modules/@remotion/google-fonts/dist/esm/NotoSansJP.mjs',
      ),
      '@remotion': path.resolve(
        __dirname,
        './video-studio/node_modules/@remotion',
      ),
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.{ts,tsx}', 'extension/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.spec.{ts,tsx}',
        '**/__tests__/**',
        '**/*.d.ts',
        'extension/.wxt/**',
      ],
    },
  },
});
