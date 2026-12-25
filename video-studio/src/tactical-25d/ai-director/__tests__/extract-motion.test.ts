import { describe, expect, it } from 'vitest';
import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import { pitchLocalToScreenNorm } from '../../projection';
import { extractMotionSummary } from '../extract-motion';
import { parseExtractMotionArgs } from '../extract-motion-cli';

function makePayload(
  scenes: TacticalExportSharePayload['scenes'],
  overrides?: Partial<TacticalExportSharePayload>,
): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    title: 'Test Tactical Board',
    orientation: 'horizontal',
    aspectRatio: '16:9',
    teamVisibility: 'both',
    resolution: '1080p',
    exportFps: 60,
    photos: { p1: 'data:image/png;base64,AAAABBBBCCCC' },
    scenes,
    ...overrides,
  };
}

describe('extractMotionSummary', () => {
  it('extracts moved players sorted descending by distance and strips bench players and photos', () => {
    const p1s0 = pitchLocalToScreenNorm({ x: 20, y: 50 }, '16:9');
    const p1s1 = pitchLocalToScreenNorm({ x: 30, y: 50 }, '16:9'); // dx = 10
    const p2s0 = pitchLocalToScreenNorm({ x: 40, y: 30 }, '16:9');
    const p2s1 = pitchLocalToScreenNorm({ x: 40, y: 45 }, '16:9'); // dy = 15
    const p3s0 = pitchLocalToScreenNorm({ x: 60, y: 60 }, '16:9');
    const p3s1 = pitchLocalToScreenNorm({ x: 61, y: 61 }, '16:9'); // dist ~ 1.4 (< 3.0)
    const bench0 = pitchLocalToScreenNorm({ x: 10, y: 10 }, '16:9');
    const bench1 = pitchLocalToScreenNorm({ x: 90, y: 90 }, '16:9');
    const ball0 = pitchLocalToScreenNorm({ x: 22, y: 50 }, '16:9');
    const ball1 = pitchLocalToScreenNorm({ x: 32, y: 50 }, '16:9');

    const payload = makePayload([
      {
        id: 's0',
        label: 'Build-up',
        transitionDurationMs: 1000,
        pauseMs: 500,
        ball: { x: ball0.x, y: ball0.y, visible: true },
        players: {
          p1: {
            id: 'p1',
            team: 'home',
            shirtNo: '6',
            name: 'DM',
            x: p1s0.x,
            y: p1s0.y,
          },
          p2: { id: 'p2', team: 'away', shirtNo: '9', x: p2s0.x, y: p2s0.y },
          p3: { id: 'p3', team: 'home', x: p3s0.x, y: p3s0.y },
          b1: {
            id: 'b1',
            team: 'home',
            area: 'bench',
            x: bench0.x,
            y: bench0.y,
          },
        },
      },
      {
        id: 's1',
        transitionDurationMs: 1200,
        pauseMs: 800,
        ball: { x: ball1.x, y: ball1.y, visible: true },
        players: {
          p1: {
            id: 'p1',
            team: 'home',
            shirtNo: '6',
            name: 'DM',
            x: p1s1.x,
            y: p1s1.y,
          },
          p2: { id: 'p2', team: 'away', shirtNo: '9', x: p2s1.x, y: p2s1.y },
          p3: { id: 'p3', team: 'home', x: p3s1.x, y: p3s1.y },
          b1: {
            id: 'b1',
            team: 'home',
            area: 'bench',
            x: bench1.x,
            y: bench1.y,
          },
        },
      },
    ]);

    const summary = extractMotionSummary(payload);

    expect(summary.title).toBe('Test Tactical Board');
    expect(summary.aspectRatio).toBe('16:9');
    expect(summary.playerMoveThreshold).toBe(3.0);
    expect('photos' in summary).toBe(false);
    expect(summary.slides[0].players.map((p) => p.id)).toEqual([
      'p1',
      'p2',
      'p3',
    ]);
    expect(summary.slides[0].durationMs).toBe(1500);
    expect(summary.transitions).toHaveLength(1);

    const moved = summary.transitions[0].movedPlayers;
    expect(moved.map((m) => m.playerId)).toEqual(['p2', 'p1']);
    expect(moved[0].distance).toBe(15);
    expect(moved[1].distance).toBe(10);
  });

  it('infers nearest ball owner within threshold and undefined when no player is nearby', () => {
    const p1 = pitchLocalToScreenNorm({ x: 20, y: 50 }, '16:9');
    const ballNear = pitchLocalToScreenNorm({ x: 25, y: 50 }, '16:9'); // dist = 5 <= 8
    const ballFar = pitchLocalToScreenNorm({ x: 80, y: 80 }, '16:9'); // far from p1

    const payload = makePayload([
      {
        id: 's0',
        ball: { x: ballNear.x, y: ballNear.y, visible: true },
        players: [{ id: 'p1', team: 'home', x: p1.x, y: p1.y }],
      },
      {
        id: 's1',
        ball: { x: ballFar.x, y: ballFar.y, visible: true },
        players: [{ id: 'p1', team: 'home', x: p1.x, y: p1.y }],
      },
    ]);

    const summary = extractMotionSummary(payload);
    const ballMotion = summary.transitions[0].ballMotion;

    expect(ballMotion.moved).toBe(true);
    expect(ballMotion.fromNearestPlayerId).toBe('p1');
    expect(ballMotion.toNearestPlayerId).toBeUndefined();
  });

  it('returns empty transitions array for single slide input', () => {
    const p1 = pitchLocalToScreenNorm({ x: 50, y: 50 }, '16:9');
    const payload = makePayload([
      {
        id: 's0',
        ball: { x: p1.x, y: p1.y, visible: true },
        players: [{ id: 'p1', team: 'home', x: p1.x, y: p1.y }],
      },
    ]);

    const summary = extractMotionSummary(payload);
    expect(summary.slides).toHaveLength(1);
    expect(summary.transitions).toEqual([]);
  });
});

describe('parseExtractMotionArgs', () => {
  it('parses valid required and optional arguments', () => {
    expect(
      parseExtractMotionArgs([
        '--input',
        'raw.json',
        '--output',
        'summary.json',
        '--threshold',
        '4.5',
      ]),
    ).toEqual({
      input: 'raw.json',
      output: 'summary.json',
      threshold: 4.5,
    });
  });

  it('parses --share-id, --save-raw, --output, and --base-url', () => {
    expect(
      parseExtractMotionArgs([
        '--share-id',
        'latest',
        '--save-raw',
        '/tmp/raw.json',
        '--output',
        '/tmp/sum.json',
        '--base-url',
        'https://example.com',
      ]),
    ).toEqual({
      shareId: 'latest',
      saveRaw: '/tmp/raw.json',
      output: '/tmp/sum.json',
      baseUrl: 'https://example.com',
    });
  });

  it('throws when --input and --share-id are both specified, both omitted, or --save-raw is used with --input', () => {
    expect(() =>
      parseExtractMotionArgs([
        '--input',
        'raw.json',
        '--share-id',
        'latest',
        '--output',
        'summary.json',
      ]),
    ).toThrow(/mutually exclusive/);
    expect(() => parseExtractMotionArgs(['--output', 'summary.json'])).toThrow(
      /Missing required arguments/,
    );
    expect(() =>
      parseExtractMotionArgs([
        '--input',
        'raw.json',
        '--save-raw',
        '/tmp/raw.json',
        '--output',
        'summary.json',
      ]),
    ).toThrow(/--save-raw/);
  });

  it('throws when required arguments are missing or threshold is invalid', () => {
    expect(() => parseExtractMotionArgs(['--input', 'raw.json'])).toThrow(
      /Missing required arguments/,
    );
    expect(() =>
      parseExtractMotionArgs([
        '--input',
        'raw.json',
        '--output',
        'summary.json',
        '--threshold',
        '-1',
      ]),
    ).toThrow(/Invalid --threshold/);
  });
});
