import { describe, expect, it } from 'vitest';
import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import type { PinOverlapWarning } from '../../pin-validator';
import {
  buildPreviewFramesFileOutput,
  parseApplyPatchArgs,
} from '../apply-patch-cli';
import type {
  BeatPreviewFramesManifest,
  ExpandedBeatMeta,
} from '../deterministic-layout';
import {
  formatBeatStillFilename,
  parseRenderStillsArgs,
  selectTargetBeats,
} from '../render-stills-cli';

function createMinimalPayload(): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    orientation: 'horizontal',
    aspectRatio: '16:9',
    teamVisibility: 'both',
    photos: {},
    resolution: '1080p',
    exportFps: 60,
    title: 'CLI helper test',
    boundaryBox: null,
    videoPreset: {
      renderMode: 'tactical_25d',
      theme: 'blue_charcoal_v2',
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: false,
    },
    scenes: [
      {
        id: 's0',
        label: 'Slide 0',
        transitionDurationMs: 0,
        pauseMs: 1200,
        players: [{ id: 'h1', team: 'home', shirtNo: '9', x: 50, y: 50 }],
        ball: { x: 50, y: 50 },
      },
    ],
  };
}

describe('apply-patch-cli helpers', () => {
  it('parses required arguments and optional --preview-frames-out, and throws when --patch is missing', () => {
    const parsed = parseApplyPatchArgs([
      '--input',
      'raw.json',
      '--patch',
      'beats-patch.json',
      '--output',
      'enhanced.json',
      '--preview-frames-out',
      'frames.json',
    ]);

    expect(parsed).toEqual({
      input: 'raw.json',
      patch: 'beats-patch.json',
      output: 'enhanced.json',
      previewFramesOut: 'frames.json',
    });

    expect(() =>
      parseApplyPatchArgs(['--input', 'raw.json', '--output', 'enhanced.json']),
    ).toThrow(/--patch/);
    expect(parsed.uploadShare).toBeUndefined();
  });

  it('parses optional --upload-share and --base-url flags', () => {
    const parsed = parseApplyPatchArgs([
      '--input',
      'raw.json',
      '--patch',
      'beats-patch.json',
      '--output',
      'enhanced.json',
      '--upload-share',
      '--base-url',
      'https://example.com',
    ]);

    expect(parsed).toEqual({
      input: 'raw.json',
      patch: 'beats-patch.json',
      output: 'enhanced.json',
      uploadShare: true,
      baseUrl: 'https://example.com',
    });
  });

  it('builds a preview frames manifest output containing beats and pinWarnings', () => {
    const payload = createMinimalPayload();
    const beatMeta: readonly ExpandedBeatMeta[] = [
      { beatId: '0a', slideIndex: 0, sourceSlideIndex: 0, mode: 'move' },
    ];
    const pinWarnings: readonly PinOverlapWarning[] = [
      {
        slideIndex: 0,
        slideId: 's0',
        playerAId: 'h1',
        playerBId: 'h2',
        screenDistance: 12,
        dx: 12,
        dy: 0,
      },
    ];

    const output = buildPreviewFramesFileOutput(payload, beatMeta, pinWarnings);

    expect(output.fps).toBe(60);
    expect(output.durationInFrames).toBeGreaterThan(0);
    expect(output.beats).toHaveLength(1);
    expect(output.beats[0]?.beatId).toBe('0a');
    expect(output.pinWarnings).toEqual(pinWarnings);
  });
});

describe('render-stills-cli helpers', () => {
  it('parses --only comma-separated beat IDs', () => {
    const parsed = parseRenderStillsArgs([
      '--props',
      'enhanced.json',
      '--frames',
      'frames.json',
      '--out-dir',
      'out/stills',
      '--only',
      '0a, 2b',
    ]);

    expect(parsed).toEqual({
      props: 'enhanced.json',
      frames: 'frames.json',
      outDir: 'out/stills',
      only: ['0a', '2b'],
    });
  });

  it('selects all beats when --only is omitted, filters by --only, and throws on unknown beatId', () => {
    const manifest: BeatPreviewFramesManifest = {
      fps: 60,
      durationInFrames: 180,
      beats: [
        {
          beatId: '0a',
          slideIndex: 0,
          sourceSlideIndex: 0,
          mode: 'move',
          frame: 30,
          timeSec: 0.5,
        },
        {
          beatId: '1a',
          slideIndex: 1,
          sourceSlideIndex: 1,
          mode: 'hold',
          frame: 90,
          timeSec: 1.5,
        },
      ],
    };

    expect(selectTargetBeats(manifest)).toHaveLength(2);
    expect(selectTargetBeats(manifest, ['1a']).map((b) => b.beatId)).toEqual([
      '1a',
    ]);
    expect(() => selectTargetBeats(manifest, ['1a', '9z'])).toThrow(/9z/);
  });

  it('formats and sanitizes beat still filenames safely', () => {
    expect(formatBeatStillFilename('0a')).toBe('beat-0a.png');
    expect(formatBeatStillFilename('../evil/beat:1')).toBe(
      'beat-___evil_beat_1.png',
    );
  });
});
