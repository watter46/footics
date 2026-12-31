import { describe, expect, it } from 'vitest';
import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import { applyAndValidateAi25DPatch } from '../apply-and-validate';

function makeBasePayload(): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    orientation: 'horizontal',
    aspectRatio: '16:9',
    scenes: [
      {
        id: 'scene-0',
        name: 'Start',
        players: [
          {
            id: 'p1',
            team: 'home',
            number: 8,
            name: 'A',
            x: 30,
            y: 40,
          },
          {
            id: 'p2',
            team: 'home',
            number: 9,
            name: 'B',
            x: 60,
            y: 35,
          },
        ],
        ball: { x: 30, y: 40 },
        arrows: [],
        zones: [],
        callouts: [],
      },
      {
        id: 'scene-1',
        name: 'End',
        players: [
          {
            id: 'p1',
            team: 'home',
            number: 8,
            name: 'A',
            x: 34,
            y: 38,
          },
          {
            id: 'p2',
            team: 'home',
            number: 9,
            name: 'B',
            x: 62,
            y: 33,
          },
        ],
        ball: { x: 62, y: 33 },
        arrows: [],
        zones: [],
        callouts: [],
      },
    ],
  } as unknown as TacticalExportSharePayload;
}

describe('TASK-248a Phase 2: arrow timings v2.5', () => {
  it('case 1: pass with hideOnMoveStart and preMoveMs=600 defaults to 2-stage preMove draw', () => {
    const res = applyAndValidateAi25DPatch(makeBasePayload(), {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          preMoveMs: 600,
          transitionDurationMs: 1000,
          pauseMs: 500,
          arrows: [
            {
              id: 'pass-1',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              hideOnMoveStart: true,
            },
          ],
        },
      ],
    });
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    const timing = res.payload?.overlayOverrides?.arrowTimings?.['pass-1'];
    expect(timing).toBeDefined();
    const segStartSec = 0.5;
    const moveStartSec = segStartSec + 0.6;
    expect(timing?.startSec).toBeCloseTo(segStartSec, 4);
    expect(timing?.drawDurationSec).toBeCloseTo(0.39, 4);
    expect(timing?.endSec).toBeCloseTo(moveStartSec + 0.18, 4);
    expect(timing?.fadeOutSec).toBeCloseTo(0.18, 4);
    expect(timing?.hideOnMoveStart).toBe(true);
  });

  it('case 2: pass with drawDurationMs=1200 auto-scales to preMoveSec * 0.9 (0.54s)', () => {
    const res = applyAndValidateAi25DPatch(makeBasePayload(), {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          preMoveMs: 600,
          transitionDurationMs: 1000,
          pauseMs: 500,
          arrows: [
            {
              id: 'pass-2',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              hideOnMoveStart: true,
              drawDurationMs: 1200,
            },
          ],
        },
      ],
    });
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    const timing = res.payload?.overlayOverrides?.arrowTimings?.['pass-2'];
    expect(timing).toBeDefined();
    expect(timing?.drawDurationSec).toBeCloseTo(0.54, 4);
    expect(timing?.fadeOutSec).toBeCloseTo(0.18, 4);
    expect(timing?.hideOnMoveStart).toBe(true);
  });

  it('case 3: pass with hideOnMoveStart and drawInPreMove=false uses short fast draw (<= 0.15s)', () => {
    const res = applyAndValidateAi25DPatch(makeBasePayload(), {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          preMoveMs: 600,
          transitionDurationMs: 1000,
          pauseMs: 500,
          arrows: [
            {
              id: 'pass-3',
              kind: 'pass',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              hideOnMoveStart: true,
              drawInPreMove: false,
            },
          ],
        },
      ],
    });
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    const timing = res.payload?.overlayOverrides?.arrowTimings?.['pass-3'];
    expect(timing).toBeDefined();
    expect(timing?.drawDurationSec).toBeLessThanOrEqual(0.15);
    expect(timing?.fadeOutSec).toBeCloseTo(0.15, 4);
    expect(timing?.hideOnMoveStart).toBe(true);
  });

  it('case 4: existing patch without new fields remains backward compatible', () => {
    const res = applyAndValidateAi25DPatch(makeBasePayload(), {
      beats: [
        {
          beatId: 'b0',
          sourceSlideIndex: 0,
          mode: 'hold',
          pauseMs: 500,
        },
        {
          beatId: 'b1',
          sourceSlideIndex: 1,
          mode: 'move',
          transitionDurationMs: 1000,
          pauseMs: 500,
          arrows: [
            {
              id: 'move-1',
              kind: 'move',
              sourcePlayerId: 'p1',
              targetPlayerId: 'p2',
              drawWithMotion: true,
            },
          ],
        },
      ],
    });
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    const timing = res.payload?.overlayOverrides?.arrowTimings?.['move-1'];
    expect(timing).toBeDefined();
    expect(timing?.drawDurationSec).toBeCloseTo(1.0, 4);
  });
});
