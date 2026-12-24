/**
 * Deterministic CLI to extract a pitch-local motion summary JSON from a
 * TacticalExportSharePayload JSON file.
 *
 * Usage:
 *   bun run src/tactical-25d/ai-director/extract-motion-cli.ts \
 *     --input <raw.json> --output <summary.json> [--threshold <num>]
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { TacticalExportSharePayloadSchema } from '@/lib/tactical/export/share-payload';
import { extractMotionSummary } from './extract-motion';

export interface ExtractMotionCliArgs {
  readonly input: string;
  readonly output: string;
  readonly threshold?: number;
}

export function parseExtractMotionArgs(
  argv: readonly string[],
): ExtractMotionCliArgs {
  let input: string | undefined;
  let output: string | undefined;
  let threshold: number | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--input' && i + 1 < argv.length) {
      input = argv[++i];
    } else if (arg === '--output' && i + 1 < argv.length) {
      output = argv[++i];
    } else if (arg === '--threshold' && i + 1 < argv.length) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(
          `Invalid --threshold value: "${argv[i]}" (must be a non-negative finite number)`,
        );
      }
      threshold = parsed;
    }
  }

  if (!input || !output) {
    throw new Error(
      'Missing required arguments. Usage: extract-motion-cli --input <raw.json> --output <summary.json> [--threshold <num>]',
    );
  }

  return {
    input,
    output,
    ...(threshold !== undefined ? { threshold } : {}),
  };
}

function main(): void {
  const args = parseExtractMotionArgs(process.argv.slice(2));
  const inputPath = resolve(args.input);
  const outputPath = resolve(args.output);

  const rawText = readFileSync(inputPath, 'utf-8');
  const payload = TacticalExportSharePayloadSchema.parse(JSON.parse(rawText));
  const summary = extractMotionSummary(payload, {
    ...(args.threshold !== undefined
      ? { playerMoveThreshold: args.threshold }
      : {}),
  });

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf-8');
  console.log(
    `[extract-motion] Wrote ${summary.slides.length} slide(s) and ${summary.transitions.length} transition(s) to ${outputPath}`,
  );
}

if (import.meta.main) {
  try {
    main();
  } catch (err) {
    console.error(
      '[extract-motion] Error:',
      err instanceof Error ? err.message : String(err),
    );
    process.exit(1);
  }
}
