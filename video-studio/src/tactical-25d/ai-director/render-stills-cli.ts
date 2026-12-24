/**
 * Deterministic CLI to bundle the Remotion project once and render
 * preview still PNGs for selected beats.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  BeatPreviewFrameEntry,
  BeatPreviewFramesManifest,
} from './deterministic-layout';

export interface RenderStillsCliArgs {
  readonly props: string;
  readonly frames: string;
  readonly outDir: string;
  readonly only?: readonly string[];
}

export function parseRenderStillsArgs(
  argv: readonly string[],
): RenderStillsCliArgs {
  let props: string | undefined;
  let frames: string | undefined;
  let outDir: string | undefined;
  let onlyRaw: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--props' && i + 1 < argv.length) {
      props = argv[++i];
    } else if (arg === '--frames' && i + 1 < argv.length) {
      frames = argv[++i];
    } else if (arg === '--out-dir' && i + 1 < argv.length) {
      outDir = argv[++i];
    } else if (arg === '--only' && i + 1 < argv.length) {
      onlyRaw = argv[++i];
    }
  }

  const missing: string[] = [];
  if (!props) missing.push('--props');
  if (!frames) missing.push('--frames');
  if (!outDir) missing.push('--out-dir');

  if (missing.length > 0) {
    throw new Error(
      `Missing required argument(s): ${missing.join(', ')}. Usage: --props <enhanced.json> --frames <frames.json> --out-dir <dir> [--only <beatId,...>]`,
    );
  }

  const only =
    onlyRaw !== undefined
      ? onlyRaw
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      : undefined;

  return {
    props: props as string,
    frames: frames as string,
    outDir: outDir as string,
    ...(only && only.length > 0 ? { only } : {}),
  };
}

export function selectTargetBeats(
  manifest: Pick<BeatPreviewFramesManifest, 'beats'>,
  only?: readonly string[],
): readonly BeatPreviewFrameEntry[] {
  if (!only || only.length === 0) {
    return manifest.beats;
  }

  const byId = new Map(manifest.beats.map((entry) => [entry.beatId, entry]));
  const missing: string[] = [];
  const selected: BeatPreviewFrameEntry[] = [];

  for (const beatId of only) {
    const entry = byId.get(beatId);
    if (!entry) {
      missing.push(beatId);
      continue;
    }
    selected.push(entry);
  }

  if (missing.length > 0) {
    throw new Error(`Unknown beatId(s) in --only: ${missing.join(', ')}`);
  }

  return selected;
}

export function formatBeatStillFilename(beatId: string): string {
  const sanitized = beatId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `beat-${sanitized}.png`;
}

function runNpx(args: readonly string[], cwd: string): void {
  const result = spawnSync('npx', [...args], {
    cwd,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(
      `Command failed: npx ${args.join(' ')} (exit ${result.status ?? 'unknown'})`,
    );
  }
}

function main(): void {
  let args: RenderStillsCliArgs;
  try {
    args = parseRenderStillsArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  const absProps = resolve(args.props);
  const absFrames = resolve(args.frames);
  const absOutDir = resolve(args.outDir);
  const studioDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../..',
  );

  const manifest = JSON.parse(
    readFileSync(absFrames, 'utf-8'),
  ) as BeatPreviewFramesManifest;
  const targets = selectTargetBeats(manifest, args.only);

  mkdirSync(absOutDir, { recursive: true });
  const tmpBundleDir = mkdtempSync(join(tmpdir(), 'footics-stills-bundle-'));

  try {
    runNpx(
      ['remotion', 'bundle', 'src/index.ts', '--out-dir', tmpBundleDir],
      studioDir,
    );

    for (const target of targets) {
      const outPng = join(absOutDir, formatBeatStillFilename(target.beatId));
      runNpx(
        [
          'remotion',
          'still',
          tmpBundleDir,
          'TacticalBoard',
          outPng,
          `--props=${absProps}`,
          `--frame=${target.frame}`,
        ],
        studioDir,
      );
      console.log(`Rendered still: ${outPng} (frame ${target.frame})`);
    }
  } finally {
    rmSync(tmpBundleDir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  main();
}
