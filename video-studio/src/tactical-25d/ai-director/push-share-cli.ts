import { readFile } from 'node:fs/promises';
import { TacticalExportSharePayloadSchema } from '../../../../src/lib/tactical/export/share-payload';
import { uploadSharePayload } from './share-client';

export interface PushShareCliArgs {
  readonly input: string;
  readonly baseUrl?: string;
}

export function parsePushShareArgs(argv: readonly string[]): PushShareCliArgs {
  let input: string | undefined;
  let baseUrl: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--input') {
      const value = argv[i + 1];
      if (!value) {
        throw new Error('--input requires a file path');
      }
      input = value;
      i += 1;
    } else if (arg === '--base-url') {
      const value = argv[i + 1];
      if (!value) {
        throw new Error('--base-url requires a URL');
      }
      baseUrl = value;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!input) {
    throw new Error('Missing required argument: --input <enhanced.json>');
  }

  return baseUrl ? { input, baseUrl } : { input };
}

async function main(): Promise<void> {
  const args = parsePushShareArgs(process.argv.slice(2));
  const rawText = await readFile(args.input, 'utf8');
  const rawJson = JSON.parse(rawText) as unknown;
  const payload = TacticalExportSharePayloadSchema.parse(rawJson);
  const result = await uploadSharePayload(payload, { baseUrl: args.baseUrl });

  console.log(
    `[push-share] Uploaded: shareId=${result.shareId} (createdAt=${result.createdAt}, expiresIn=${result.expiresInSeconds}s)`,
  );
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[push-share] Error: ${message}`);
    process.exit(1);
  });
}
