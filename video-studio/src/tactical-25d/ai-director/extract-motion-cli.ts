/**
 * Deterministic CLI to extract a pitch-local motion summary JSON from a
 * TacticalExportSharePayload JSON file.
 *
 * Usage:
 *   bun run src/tactical-25d/ai-director/extract-motion-cli.ts \
 *     (--input <raw.json> | --share-id <id|latest> [--save-raw <raw.json>] [--base-url <url>]) \
 *     --output <summary.json> [--threshold <num>]
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
} from '@/lib/tactical/export/share-payload';
import { extractMotionSummary } from './extract-motion';
import { fetchSharePayload } from './share-client';

export interface ExtractMotionCliArgs {
  readonly input?: string;
  readonly shareId?: string;
  readonly saveRaw?: string;
  readonly baseUrl?: string;
  readonly output: string;
  readonly threshold?: number;
}

export function parseExtractMotionArgs(
  argv: readonly string[],
): ExtractMotionCliArgs {
  let input: string | undefined;
  let shareId: string | undefined;
  let saveRaw: string | undefined;
  let baseUrl: string | undefined;
  let output: string | undefined;
  let threshold: number | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--input' && i + 1 < argv.length) {
      input = argv[++i];
    } else if (arg === '--share-id' && i + 1 < argv.length) {
      shareId = argv[++i];
    } else if (arg === '--save-raw' && i + 1 < argv.length) {
      saveRaw = argv[++i];
    } else if (arg === '--base-url' && i + 1 < argv.length) {
      baseUrl = argv[++i];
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

  if (!output) {
    throw new Error(
      'Missing required arguments. Usage: extract-motion-cli (--input <raw.json> | --share-id <id|latest>) --output <summary.json> [--threshold <num>]',
    );
  }

  if (!input && !shareId) {
    throw new Error(
      'Missing required arguments: specify either --input <raw.json> or --share-id <id|latest>.',
    );
  }

  if (input && shareId) {
    throw new Error(
      'Invalid arguments: --input and --share-id are mutually exclusive.',
    );
  }

  if (input && saveRaw) {
    throw new Error(
      'Invalid arguments: --save-raw can only be used with --share-id.',
    );
  }

  return {
    ...(input !== undefined ? { input } : {}),
    ...(shareId !== undefined ? { shareId } : {}),
    ...(saveRaw !== undefined ? { saveRaw } : {}),
    ...(baseUrl !== undefined ? { baseUrl } : {}),
    output,
    ...(threshold !== undefined ? { threshold } : {}),
  };
}

async function main(): Promise<void> {
  const args = parseExtractMotionArgs(process.argv.slice(2));
  const outputPath = resolve(args.output);

  let payload: TacticalExportSharePayload;
  let resolvedShareId: string | undefined;

  if (args.shareId !== undefined) {
    const fetched = await fetchSharePayload({
      shareId: args.shareId,
      baseUrl: args.baseUrl,
    });
    payload = fetched.payload;
    resolvedShareId = fetched.shareId;

    if (args.saveRaw !== undefined) {
      const saveRawPath = resolve(args.saveRaw);
      mkdirSync(dirname(saveRawPath), { recursive: true });
      writeFileSync(
        saveRawPath,
        `${JSON.stringify(payload, null, 2)}\n`,
        'utf-8',
      );
    }
  } else {
    const inputPath = resolve(args.input as string);
    const rawText = readFileSync(inputPath, 'utf-8');
    payload = TacticalExportSharePayloadSchema.parse(JSON.parse(rawText));
  }

  const summary = extractMotionSummary(payload, {
    ...(args.threshold !== undefined
      ? { playerMoveThreshold: args.threshold }
      : {}),
  });

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf-8');
  const sourceLabel =
    resolvedShareId !== undefined ? ` (shareId=${resolvedShareId})` : '';
  console.log(
    `[extract-motion] Wrote ${summary.slides.length} slide(s) and ${summary.transitions.length} transition(s) to ${outputPath}${sourceLabel}`,
  );
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error(
      '[extract-motion] Error:',
      err instanceof Error ? err.message : String(err),
    );
    process.exit(1);
  });
}
