import { describe, expect, it } from 'vitest';
import type { EventRow, FilterState } from '@/types';
import {
  countActiveFilters,
  countEventsBySource,
  filterEvents,
} from './event-filter';
import {
  enrichPassReceivers,
  extractEventTypeCounts,
  sortMatchEvents,
} from './pass-receiver';

const createEvent = (overrides: Partial<EventRow> = {}): EventRow => ({
  id: '1',
  match_id: 'm1',
  event_id: 1,
  team_id: 1,
  player_id: 10,
  period: 1,
  minute: 10,
  second: 0,
  expanded_minute: 10,
  x: 50,
  y: 50,
  end_x: null,
  end_y: null,
  type_value: 1,
  type_name: 'Pass',
  outcome: true,
  is_touch: true,
  qualifiers: [],
  source: 'whoscored',
  ...overrides,
});

const createFilterState = (
  overrides: Partial<FilterState> = {},
): FilterState => ({
  selectedTeam: 'all',
  selectedPlayers: new Set(),
  outcomeFilter: 'all',
  activeStrategies: new Set(),
  activeStrategyParams: {},
  timelineSource: 'all',
  selectedEventTypes: new Set(),
  periodFilter: 'all',
  minuteRange: { min: null, max: null },
  searchQuery: '',
  ...overrides,
});

describe('sortMatchEvents', () => {
  it('sorts by period, expanded_minute, second, and event_id ascending without mutating input', () => {
    const e1 = createEvent({
      id: '1',
      period: 2,
      expanded_minute: 46,
      second: 0,
      event_id: 1,
    });
    const e2 = createEvent({
      id: '2',
      period: 1,
      expanded_minute: 10,
      second: 5,
      event_id: 20,
    });
    const e3 = createEvent({
      id: '3',
      period: 1,
      expanded_minute: 10,
      second: 5,
      event_id: 10,
    });
    const e4 = createEvent({
      id: '4',
      period: 1,
      expanded_minute: 10,
      second: 2,
      event_id: 99,
    });
    const input = [e1, e2, e3, e4];
    const sorted = sortMatchEvents(input);

    expect(sorted.map((e) => e.id)).toEqual(['4', '3', '2', '1']);
    expect(input.map((e) => e.id)).toEqual(['1', '2', '3', '4']);
  });
});

describe('enrichPassReceivers', () => {
  it('assigns receiver_player_id from the next WhoScored event of the same team and period', () => {
    const pass = createEvent({
      id: '1',
      event_id: 1,
      team_id: 1,
      player_id: 10,
      period: 1,
      type_value: 1,
      outcome: true,
    });
    const customBetween = createEvent({
      id: 'c1',
      event_id: 2,
      source: 'custom',
      team_id: 0,
      player_id: null,
    });
    const nextTouch = createEvent({
      id: '2',
      event_id: 3,
      team_id: 1,
      player_id: 20,
      period: 1,
      type_value: 2,
      type_name: 'BallTouch',
    });

    const result = enrichPassReceivers([pass, customBetween, nextTouch]);
    expect(result[0].receiver_player_id).toBe(20);
    expect(result[1]).toBe(customBetween);
    expect(result[2]).toBe(nextTouch);
  });

  it('sets receiver_player_id to null for opponent next event, period change, or failed pass', () => {
    const passToOpponent = createEvent({
      id: '1',
      team_id: 1,
      player_id: 10,
      period: 1,
      type_value: 1,
      outcome: true,
    });
    const opponentEvent = createEvent({
      id: '2',
      team_id: 2,
      player_id: 99,
      period: 1,
      type_value: 7,
      type_name: 'Tackle',
    });
    const passBeforePeriodEnd = createEvent({
      id: '3',
      team_id: 1,
      player_id: 10,
      period: 1,
      type_value: 1,
      outcome: true,
    });
    const nextPeriodEvent = createEvent({
      id: '4',
      team_id: 1,
      player_id: 11,
      period: 2,
      type_value: 1,
      outcome: false,
    });
    const lastTeammateEvent = createEvent({
      id: '5',
      team_id: 1,
      player_id: 12,
      period: 2,
      type_value: 3,
      type_name: 'TakeOn',
    });

    const result = enrichPassReceivers([
      passToOpponent,
      opponentEvent,
      passBeforePeriodEnd,
      nextPeriodEvent,
      lastTeammateEvent,
    ]);

    expect(result[0].receiver_player_id).toBeNull();
    expect(result[2].receiver_player_id).toBeNull();
    expect(result[3].receiver_player_id).toBeUndefined();
  });
});

describe('extractEventTypeCounts', () => {
  it('aggregates WhoScored type_name counts descending and excludes custom events', () => {
    const events = [
      createEvent({ source: 'whoscored', type_name: 'Pass' }),
      createEvent({ source: 'whoscored', type_name: 'Pass' }),
      createEvent({ source: 'whoscored', type_name: 'Shot' }),
      createEvent({ source: 'custom', type_name: 'CustomMemo' }),
      createEvent({ source: 'whoscored', type_name: '' }),
    ];

    expect(extractEventTypeCounts(events)).toEqual([
      { typeName: 'Pass', count: 2 },
      { typeName: 'Shot', count: 1 },
    ]);
  });
});

describe('filterEvents', () => {
  it('returns all events when no filters are applied', () => {
    const events = [createEvent({ id: '1' }), createEvent({ id: '2' })];
    expect(filterEvents(events, createFilterState())).toHaveLength(2);
  });

  it('filters by team, source, outcome, players, and real registry strategies', () => {
    const events = [
      createEvent({
        id: '1',
        team_id: 1,
        player_id: 10,
        type_value: 1,
        outcome: true,
      }),
      createEvent({
        id: '2',
        team_id: 1,
        player_id: 10,
        type_value: 1,
        outcome: false,
      }),
      createEvent({
        id: '3',
        team_id: 2,
        player_id: 20,
        type_value: 1,
        outcome: true,
      }),
    ];

    const result = filterEvents(
      events,
      createFilterState({
        selectedTeam: '1',
        selectedPlayers: new Set([10]),
        outcomeFilter: 'success',
        activeStrategies: new Set(['successful-pass']),
      }),
    );

    expect(result.map((e) => e.id)).toEqual(['1']);
  });

  it('filters by selectedEventTypes, periodFilter, minuteRange, and searchQuery', () => {
    const events = [
      createEvent({
        id: '1',
        period: 1,
        minute: 15,
        type_name: 'Pass',
      }),
      createEvent({
        id: '2',
        period: 2,
        minute: 60,
        type_name: 'Shot',
      }),
      createEvent({
        id: '3',
        source: 'custom',
        period: 2,
        minute: 65,
        type_name: '',
        custom_label: 'Build-up',
        custom_memo: 'High press break',
      }),
    ];

    expect(
      filterEvents(
        events,
        createFilterState({ selectedEventTypes: new Set(['Shot']) }),
      ).map((e) => e.id),
    ).toEqual(['2']);

    expect(
      filterEvents(
        events,
        createFilterState({
          periodFilter: 2,
          minuteRange: { min: 60, max: 62 },
        }),
      ).map((e) => e.id),
    ).toEqual(['2']);

    expect(
      filterEvents(events, createFilterState({ searchQuery: 'PRESS' })).map(
        (e) => e.id,
      ),
    ).toEqual(['3']);
  });

  it('ignores WhoScored-only filters when timelineSource is custom', () => {
    const events = [
      createEvent({
        id: 'c1',
        source: 'custom',
        team_id: 0,
        player_id: null,
        period: 1,
        minute: 20,
        custom_label: 'Pressing trap',
      }),
      createEvent({
        id: 'w1',
        source: 'whoscored',
        team_id: 1,
        player_id: 10,
        period: 1,
        minute: 20,
      }),
    ];

    const result = filterEvents(
      events,
      createFilterState({
        timelineSource: 'custom',
        selectedTeam: '1',
        selectedPlayers: new Set([10]),
        outcomeFilter: 'fail',
        selectedEventTypes: new Set(['Pass']),
        activeStrategies: new Set(['successful-pass']),
      }),
    );

    expect(result.map((e) => e.id)).toEqual(['c1']);
  });
});

describe('countEventsBySource and countActiveFilters', () => {
  it('counts events by source', () => {
    const events = [
      createEvent({ source: 'whoscored' }),
      createEvent({ source: 'whoscored' }),
      createEvent({ source: 'custom' }),
    ];

    expect(countEventsBySource(events, 'all')).toBe(3);
    expect(countEventsBySource(events, 'whoscored')).toBe(2);
    expect(countEventsBySource(events, 'custom')).toBe(1);
  });

  it('counts active filters depending on timelineSource', () => {
    const state = createFilterState({
      timelineSource: 'whoscored',
      selectedTeam: '1',
      selectedPlayers: new Set([10]),
      outcomeFilter: 'success',
      selectedEventTypes: new Set(['Pass']),
      activeStrategies: new Set(['successful-pass']),
      periodFilter: 1,
      minuteRange: { min: 10, max: null },
      searchQuery: 'goal',
    });

    expect(countActiveFilters(state)).toBe(8);
    expect(
      countActiveFilters({
        ...state,
        timelineSource: 'custom',
      }),
    ).toBe(3);
  });
});
