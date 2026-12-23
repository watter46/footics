/**
 * Node CLI for applying Gemini 2.5D AI direction patches to a TacticalExportSharePayload JSON.
 * Usage:
 *   node enhance-cli.mjs --input <path> --output <path> [--direction <text>] [--model <id>] [--preview-frames-out <path>]
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
} from '@/lib/tactical/export/share-payload';
import { resolveTacticalVideoMetadata } from '../../tactical-video-adapter';
import {
  DEFAULT_GEMINI_MODEL,
  enhancePayloadWithGemini,
} from './gemini-client';

interface CliArgs {
  readonly input: string;
  readonly output: string;
  readonly direction?: string;
  readonly model?: string;
  readonly previewFramesOut?: string;
}

function parseArgs(argv: readonly string[]): CliArgs {
  let input = '';
  let output = '';
  let direction: string | undefined;
  let model: string | undefined;
  let previewFramesOut: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--input':
        input = next ?? '';
        i++;
        break;
      case '--output':
        output = next ?? '';
        i++;
        break;
      case '--direction':
        direction = next ?? '';
        i++;
        break;
      case '--model':
        model = next ?? '';
        i++;
        break;
      case '--preview-frames-out':
        previewFramesOut = next ?? '';
        i++;
        break;
      default:
        break;
    }
  }

  if (!input || !output) {
    throw new Error(
      'Missing required arguments: --input <path> --output <path>',
    );
  }

  return { input, output, direction, model, previewFramesOut };
}

function writeJsonFile(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

function computePreviewFrames(payload: TacticalExportSharePayload): number[] {
  const meta = resolveTacticalVideoMetadata(payload);
  const fps = meta.fps;
  const maxFrame = Math.max(0, meta.durationInFrames - 1);
  const frames: number[] = [];

  let cursorMs = 0;
  for (const slide of meta.phase.slides) {
    const transitionMs = slide.transitionDurationMs ?? 0;
    const pauseMs = slide.pauseMs ?? 0;
    const sampleMs = cursorMs + transitionMs + pauseMs * 0.5;
    const frame = Math.max(
      0,
      Math.min(maxFrame, Math.round((sampleMs / 1000) * fps)),
    );
    frames.push(frame);
    cursorMs += transitionMs + pauseMs;
  }

  return frames.length > 0 ? frames : [0];
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const rawContent = readFileSync(args.input, 'utf-8');
  const rawJson = JSON.parse(rawContent) as Record<string, unknown>;
  const parsed = TacticalExportSharePayloadSchema.parse(rawJson);
  const basePayload = parsed as TacticalExportSharePayload;

  const argDirection = args.direction?.trim() ?? '';
  const payloadDirection =
    typeof basePayload.aiDirection === 'string'
      ? basePayload.aiDirection.trim()
      : '';
  const effectiveDirection = argDirection || payloadDirection;

  if (!effectiveDirection) {
    writeJsonFile(args.output, rawJson);
    if (args.previewFramesOut) {
      writeJsonFile(args.previewFramesOut, computePreviewFrames(basePayload));
    }
    console.log(
      `[ai-director] No direction provided; copied input to ${args.output}`,
    );
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY environment variable is required when AI direction is specified.',
    );
  }

  const model = args.model?.trim() || DEFAULT_GEMINI_MODEL;
  const result = await enhancePayloadWithGemini(basePayload, {
    apiKey,
    direction: effectiveDirection,
    model,
  });

  writeJsonFile(args.output, result.payload);
  if (args.previewFramesOut) {
    writeJsonFile(args.previewFramesOut, computePreviewFrames(result.payload));
  }

  console.log(
    `[ai-director] Enhanced payload written to ${args.output} (model=${result.model}, attempts=${result.attempts}, pinWarnings=${result.pinWarnings.length})`,
  );
  for (const warning of result.pinWarnings) {
    console.warn(`[ai-director] pinWarning: ${JSON.stringify(warning)}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
