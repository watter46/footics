import { describe, expect, it } from 'vitest';
import type { EventRow } from '@/types';
import {
  buildPitchDrawItems,
  drawPitchCanvas,
  hitTestPitchEvent,
  PITCH_HEIGHT,
  PITCH_WIDTH,
  type PitchDrawItem,
} from '../pitch-canvas-renderer';

function createEvent(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'evt-1',
    match_id: 'match-1',
    event_id: 1,
    source: 'whoscored',
    team_id: 100,
    player_id: 10,
    period: 1,
    minute: 12,
    second: 30,
    expanded_minute: 12,
    type_name: 'Pass',
    type_value: 1,
    outcome: true,
    x: 50,
    y: 50,
    end_x: null,
    end_y: null,
    is_shot: false,
    is_goal: false,
    is_touch: true,
    qualifiers: [],
    ...overrides,
  };
}

describe('buildPitchDrawItems', () => {
  it('classifies arrow, goal, shot, and point events accurately', () => {
    const events: EventRow[] = [
      createEvent({ id: 'pass-1', x: 20, y: 50, end_x: 40, end_y: 50 }),
      createEvent({ id: 'goal-1', x: 90, y: 50, is_shot: true, is_goal: true }),
      createEvent({
        id: 'shot-1',
        x: 85,
        y: 40,
        is_shot: true,
        is_goal: false,
      }),
      createEvent({ id: 'point-1', x: 30, y: 20 }),
    ];

    const items = buildPitchDrawItems(events, 100, 'all');
    expect(items.map((item) => item.kind)).toEqual([
      'arrow',
      'goal',
      'shot',
      'point',
    ]);
    expect(items[0]).toMatchObject({
      id: 'pass-1',
      startX: 120,
      startY: 195,
      endX: 240,
      endY: 195,
      isHome: true,
      outcome: true,
    });
  });

  it('flips away team coordinates only when selectedTeam is all', () => {
    const awayEvent = createEvent({
      id: 'away-1',
      team_id: 200,
      x: 25,
      y: 20,
    });

    const allItems = buildPitchDrawItems([awayEvent], 100, 'all');
    expect(allItems[0].isHome).toBe(false);
    expect(allItems[0].startX).toBeCloseTo(PITCH_WIDTH * 0.75);
    expect(allItems[0].startY).toBeCloseTo(PITCH_HEIGHT * 0.2);

    const awayOnlyItems = buildPitchDrawItems([awayEvent], 100, '200');
    expect(awayOnlyItems[0].isHome).toBe(false);
    expect(awayOnlyItems[0].startX).toBeCloseTo(PITCH_WIDTH * 0.25);
    expect(awayOnlyItems[0].startY).toBeCloseTo(PITCH_HEIGHT * 0.8);
  });
});

describe('hitTestPitchEvent', () => {
  const arrowItem: PitchDrawItem = {
    id: 'arrow-1',
    kind: 'arrow',
    startX: 100,
    startY: 100,
    endX: 200,
    endY: 100,
    isHome: true,
    outcome: true,
  };

  it('hits arrow at start, midpoint, and misses outside hitRadius', () => {
    expect(hitTestPitchEvent([arrowItem], 100, 100)).toBe('arrow-1');
    expect(hitTestPitchEvent([arrowItem], 150, 104)).toBe('arrow-1');
    expect(hitTestPitchEvent([arrowItem], 150, 115)).toBeNull();
  });

  it('prioritizes later items when overlapping, and prioritizes selectedEventId on top', () => {
    const first: PitchDrawItem = {
      id: 'first',
      kind: 'point',
      startX: 200,
      startY: 200,
      endX: null,
      endY: null,
      isHome: true,
      outcome: true,
    };
    const second: PitchDrawItem = {
      id: 'second',
      kind: 'shot',
      startX: 202,
      startY: 200,
      endX: null,
      endY: null,
      isHome: false,
      outcome: true,
    };

    expect(hitTestPitchEvent([first, second], 201, 200)).toBe('second');
    expect(hitTestPitchEvent([first, second], 201, 200, 8, 'first')).toBe(
      'first',
    );
  });
});

describe('drawPitchCanvas', () => {
  it('draws pitch background, lines, items, and draws selected item last', () => {
    const calls: string[] = [];
    const fakeCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: (x: number, y: number, w: number, h: number) =>
        calls.push(`fillRect:${x},${y},${w},${h}`),
      strokeRect: (x: number, y: number, w: number, h: number) =>
        calls.push(`strokeRect:${x},${y},${w},${h}`),
      beginPath: () => calls.push('beginPath'),
      closePath: () => calls.push('closePath'),
      moveTo: (x: number, y: number) => calls.push(`moveTo:${x},${y}`),
      lineTo: (x: number, y: number) => calls.push(`lineTo:${x},${y}`),
      arc: (x: number, y: number, r: number) =>
        calls.push(`arc:${x},${y},${r}`),
      stroke: () => calls.push('stroke'),
      fill: () => calls.push('fill'),
      setLineDash: () => calls.push('setLineDash'),
    } as unknown as CanvasRenderingContext2D;

    const items: PitchDrawItem[] = [
      {
        id: 'selected-arrow',
        kind: 'arrow',
        startX: 50,
        startY: 60,
        endX: 120,
        endY: 60,
        isHome: true,
        outcome: true,
      },
      {
        id: 'goal-item',
        kind: 'goal',
        startX: 500,
        startY: 195,
        endX: null,
        endY: null,
        isHome: true,
        outcome: true,
      },
    ];

    drawPitchCanvas(fakeCtx, items, 'selected-arrow');

    expect(calls[0]).toBe(`fillRect:0,0,${PITCH_WIDTH},${PITCH_HEIGHT}`);
    const goalIndex = calls.indexOf('arc:500,195,7');
    const selectedArrowIndex = calls.indexOf('moveTo:50,60');
    expect(goalIndex).toBeGreaterThan(-1);
    expect(selectedArrowIndex).toBeGreaterThan(goalIndex);
  });
});
