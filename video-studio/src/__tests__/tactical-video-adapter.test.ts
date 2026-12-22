import { describe, expect, it } from 'vitest';
import { calculateUnifiedTotalDuration } from '@/lib/tactical/engine/slide-timing';
import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import { toScreenNormCoord } from '@/lib/types/tactical/branded';
import sampleProject from '../sample-project.json';
import { resolveTacticalVideoMetadata } from '../tactical-video-adapter';

function createBaseSharePayload(
  overrides: Partial<TacticalExportSharePayload> = {},
): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    title: 'Test Share Tactical',
    orientation: 'horizontal',
    aspectRatio: '4:5',
    boundaryBox: null,
    pitchTransform: {
      panX: 0,
      panY: 0,
      zoom: 1.2,
      tilt: 15,
      yaw: 0,
      isLocked: false,
    },
    directorCamera: null,
    screenBackground: null,
    teamVisibility: 'home',
    resolution: '2k',
    exportFps: 60,
    photos: { 'p-1': 'data:image/png;base64,AAAA' },
    scenes: [
      {
        id: 's-1',
        name: 'Slide 1',
        players: [
          {
            id: 'p-1',
            name: 'Player 1',
            number: 10,
            team: 'home',
            x: toScreenNormCoord(50),
            y: toScreenNormCoord(50),
          },
        ],
        ball: {
          x: toScreenNormCoord(52),
          y: toScreenNormCoord(48),
          visible: true,
        },
        arrows: [],
        zones: [],
        texts: [],
        transitionDurationMs: 1000,
        pauseMs: 500,
        easing: 'ease-in-out',
      },
    ],
    ...overrides,
  };
}

describe('resolveTacticalVideoMetadata', () => {
  it('resolves Studio/Share payload with 2k resolution, 60fps, photos, teamVisibility, and pitchTransform', () => {
    const payload = createBaseSharePayload();
    const meta = resolveTacticalVideoMetadata(payload);

    expect(meta.width).toBe(1440);
    expect(meta.height).toBe(1800);
    expect(meta.renderBaseWidth).toBe(1440);
    expect(meta.renderBaseHeight).toBe(1800);
    expect(meta.fps).toBe(60);
    expect(meta.resolution).toBe('2k');
    expect(meta.teamVisibility).toBe('home');
    expect(meta.photos).toEqual({ 'p-1': 'data:image/png;base64,AAAA' });
    expect(meta.pitchTransform).toEqual(payload.pitchTransform);
  });

  it('matches all 4 aspect ratios for 1080p and 2k presets', () => {
    const expected: Record<
      '4:5' | '16:9' | '9:16' | '1:1',
      { '1080p': [number, number]; '2k': [number, number] }
    > = {
      '4:5': { '1080p': [1080, 1350], '2k': [1440, 1800] },
      '16:9': { '1080p': [1920, 1080], '2k': [2560, 1440] },
      '9:16': { '1080p': [1080, 1920], '2k': [1440, 2560] },
      '1:1': { '1080p': [1080, 1080], '2k': [1440, 1440] },
    };

    for (const aspectRatio of ['4:5', '16:9', '9:16', '1:1'] as const) {
      for (const resolution of ['1080p', '2k'] as const) {
        const meta = resolveTacticalVideoMetadata(
          createBaseSharePayload({ aspectRatio, resolution }),
        );
        expect([meta.width, meta.height]).toEqual(
          expected[aspectRatio][resolution],
        );
      }
    }
  });

  it('supports legacy DomainTacticalProject format (sample-project.json)', () => {
    const meta = resolveTacticalVideoMetadata(sampleProject);

    expect(meta.width).toBe(1080);
    expect(meta.height).toBe(1350);
    expect(meta.fps).toBe(60);
    expect(meta.resolution).toBe('1080p');
    expect(meta.teamVisibility).toBe('both');
    expect(meta.photos).toEqual({});
  });

  it('snaps cropped dimensions to 8px multiples and derives native renderBaseWidth/Height', () => {
    const meta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        aspectRatio: '16:9',
        resolution: '1080p',
        boundaryBox: {
          x: 10,
          y: 10,
          width: 50,
          height: 50,
          enabled: true,
        },
      }),
    );

    expect(meta.width % 8).toBe(0);
    expect(meta.height % 8).toBe(0);
    expect(meta.renderBaseWidth).toBe(Math.round(meta.width / 0.5));
    expect(meta.renderBaseHeight).toBe(Math.round(meta.height / 0.5));
  });

  it('computes durationInFrames including directorCamera globalKeyframes', () => {
    const payload = createBaseSharePayload({
      directorCamera: {
        enabled: true,
        globalKeyframes: [
          { id: 'k1', timeMs: 0, tilt: 0, yaw: 0 },
          { id: 'k2', timeMs: 4000, tilt: 20, yaw: 0 },
        ],
        actionCues: [],
      },
    });
    const meta = resolveTacticalVideoMetadata(payload);
    const expectedMs = Math.max(
      calculateUnifiedTotalDuration(meta.phase.slides),
      4000,
    );
    expect(meta.durationInFrames).toBe(
      Math.max(1, Math.ceil((expectedMs / 1000) * meta.fps)),
    );
  });

  it('preserves pitchTransform without overwriting it with undefined', () => {
    const slideTransform = {
      panX: 10,
      panY: -5,
      zoom: 1.4,
      tilt: 25,
      yaw: 5,
      isLocked: false,
    };
    const meta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        pitchTransform: slideTransform,
      }),
    );

    expect(meta.pitchTransform).toEqual(slideTransform);
  });
});
