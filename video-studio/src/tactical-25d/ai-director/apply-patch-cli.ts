/**
 * Deterministic CLI to apply and validate an AI 2.5D beats patch
 * against a raw TacticalExportSharePayload JSON file.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
} from '@/lib/tactical/export/share-payload';
import type { PinOverlapWarning } from '../pin-validator';
import {
  applyAndValidateAi25DPatch,
  type ExpandedBeatMeta,
} from './apply-and-validate';
import {
  type BeatPreviewFramesManifest,
  computeBeatPreviewFrames,
} from './deterministic-layout';
import { uploadSharePayload } from './share-client';

export interface ApplyPatchCliArgs {
  readonly input: string;
  readonly patch: string;
  readonly output: string;
  readonly previewFramesOut?: string;
  readonly uploadShare?: boolean;
  readonly baseUrl?: string;
}

export interface PreviewFramesFileOutput extends BeatPreviewFramesManifest {
  readonly pinWarnings: readonly PinOverlapWarning[];
}

export function parseApplyPatchArgs(
  argv: readonly string[],
): ApplyPatchCliArgs {
  let input: string | undefined;
  let patch: string | undefined;
  let output: string | undefined;
  let previewFramesOut: string | undefined;
  let uploadShare: boolean | undefined;
  let baseUrl: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--input' && i + 1 < argv.length) {
      input = argv[++i];
    } else if (arg === '--patch' && i + 1 < argv.length) {
      patch = argv[++i];
    } else if (arg === '--output' && i + 1 < argv.length) {
      output = argv[++i];
    } else if (arg === '--preview-frames-out' && i + 1 < argv.length) {
      previewFramesOut = argv[++i];
    } else if (arg === '--upload-share') {
      uploadShare = true;
    } else if (arg === '--base-url' && i + 1 < argv.length) {
      baseUrl = argv[++i];
    }
  }

  const missing: string[] = [];
  if (!input) missing.push('--input');
  if (!patch) missing.push('--patch');
  if (!output) missing.push('--output');

  if (missing.length > 0) {
    throw new Error(
      `Missing required argument(s): ${missing.join(', ')}. Usage: --input <raw.json> --patch <beats-patch.json> --output <enhanced.json> [--preview-frames-out <frames.json>] [--upload-share] [--base-url <url>]`,
    );
  }

  return {
    input: input as string,
    patch: patch as string,
    output: output as string,
    ...(previewFramesOut !== undefined ? { previewFramesOut } : {}),
    ...(uploadShare !== undefined ? { uploadShare } : {}),
    ...(baseUrl !== undefined ? { baseUrl } : {}),
  };
}

export function buildPreviewFramesFileOutput(
  payload: TacticalExportSharePayload,
  beatMeta: readonly ExpandedBeatMeta[],
  pinWarnings: readonly PinOverlapWarning[],
): PreviewFramesFileOutput {
  const manifest = computeBeatPreviewFrames(payload, beatMeta);
  return {
    ...manifest,
    pinWarnings,
  };
}

function writeJsonFile(filePath: string, data: unknown): void {
  const absPath = resolve(filePath);
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

async function main(): Promise<void> {
  let args: ApplyPatchCliArgs;
  try {
    args = parseApplyPatchArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  const rawText = readFileSync(resolve(args.input), 'utf-8');
  const rawPayload = TacticalExportSharePayloadSchema.parse(
    JSON.parse(rawText),
  ) as TacticalExportSharePayload;

  const patchText = readFileSync(resolve(args.patch), 'utf-8');
  const rawPatch: unknown = JSON.parse(patchText);

  const result = applyAndValidateAi25DPatch(rawPayload, rawPatch);
  if (!result.ok || !result.payload) {
    for (const error of result.errors) {
      console.error(error);
    }
    process.exit(1);
  }

  writeJsonFile(args.output, result.payload);

  const beatMeta = result.beatMeta ?? [];
  if (args.previewFramesOut) {
    const framesOutput = buildPreviewFramesFileOutput(
      result.payload,
      beatMeta,
      result.pinWarnings,
    );
    writeJsonFile(args.previewFramesOut, framesOutput);
  }

  console.log(
    `Applied patch successfully: ${beatMeta.length} beat(s), ${result.pinWarnings.length} pin warning(s) -> ${args.output}${args.previewFramesOut ? `, ${args.previewFramesOut}` : ''}`,
  );

  if (args.uploadShare === true) {
    const uploaded = await uploadSharePayload(result.payload, {
      baseUrl: args.baseUrl,
    });
    console.log(
      `[apply-patch] Uploaded to Share API: shareId=${uploaded.shareId} (createdAt=${uploaded.createdAt})`,
    );
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
