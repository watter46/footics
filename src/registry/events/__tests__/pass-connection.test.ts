import { describe, expect, it } from 'vitest';
import { eventStrategies } from '@/registry';
import { normalizePlayerConnectionParam } from '@/registry/event-strategy';
import { filterEvents } from '@/services/event-filter';
import type { EventRow, FilterState } from '@/types';
import { PassConnectionStrategy } from '../pass-connection';

function createEvent(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'evt-1',
    match_id: 'match-1',
    source: 'whoscored',
    event_id: 1,
    minute: 10,
    second: 0,
    expanded_minute: 10,
    period: 1,
    team_id: 1,
    player_id: 10,
    receiver_player_id: 20,
    x: 30,
    y: 40,
    end_x: 50,
    end_y: 45,
    type_value: 1,
    type_name: 'Pass',
    outcome: true,
    qualifiers: [],
    is_touch: true,
    is_goal: false,
    is_shot: false,
    ...overrides,
  };
}

function createFilterState(overrides: Partial<FilterState> = {}): FilterState {
  return {
    selectedTeam: 'all',
    timelineSource: 'all',
    outcomeFilter: 'all',
    selectedPlayers: new Set(),
    activeStrategies: new Set(['pass-connection']),
    activeStrategyParams: {},
    selectedEventTypes: new Set(),
    periodFilter: 'all',
    minuteRange: { min: null, max: null },
    searchQuery: '',
    ...overrides,
  };
}

describe('normalizePlayerConnectionParam', () => {
  it('returns default value for undefined or null', () => {
    expect(normalizePlayerConnectionParam(undefined)).toEqual({
      from: [],
      to: [],
      bidirectional: false,
    });
    expect(normalizePlayerConnectionParam(null)).toEqual({
      from: [],
      to: [],
      bidirectional: false,
    });
  });

  it('filters non-finite numbers, deduplicates IDs, and normalizes bidirectional', () => {
    expect(
      normalizePlayerConnectionParam({
        from: [10, Number.NaN, 10, '20', 11],
        to: [20, Number.POSITIVE_INFINITY, 20, null],
        bidirectional: true,
      }),
    ).toEqual({
      from: [10, 11],
      to: [20],
      bidirectional: true,
    });

    expect(
      normalizePlayerConnectionParam({
        from: 'invalid',
        to: [30],
        bidirectional: 'true',
      }),
    ).toEqual({
      from: [],
      to: [30],
      bidirectional: false,
    });
  });
});

describe('PassConnectionStrategy', () => {
  it('is registered in eventStrategies', () => {
    expect(eventStrategies.some((s) => s.id === 'pass-connection')).toBe(true);
  });

  describe('predicate', () => {
    it('returns false for non-pass events and failed passes', () => {
      const nonPass = createEvent({ type_value: 16, type_name: 'Goal' });
      const failedPass = createEvent({ type_value: 1, outcome: false });

      expect(PassConnectionStrategy.predicate(nonPass, {})).toBe(false);
      expect(PassConnectionStrategy.predicate(failedPass, {})).toBe(false);
    });

    it('returns true for any completed pass when params are empty or arrays are empty', () => {
      const passWithReceiver = createEvent({ receiver_player_id: 20 });
      const passWithoutReceiver = createEvent({ receiver_player_id: null });

      expect(PassConnectionStrategy.predicate(passWithReceiver, {})).toBe(true);
      expect(
        PassConnectionStrategy.predicate(passWithoutReceiver, {
          connection: { from: [], to: [], bidirectional: false },
        }),
      ).toBe(true);
    });

    it('filters one-way with multiple players', () => {
      const params = {
        connection: { from: [10, 11], to: [20, 21], bidirectional: false },
      };

      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 10, receiver_player_id: 21 }),
          params,
        ),
      ).toBe(true);
      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 20, receiver_player_id: 10 }),
          params,
        ),
      ).toBe(false);
      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 10, receiver_player_id: 30 }),
          params,
        ),
      ).toBe(false);
    });

    it('filters bidirectionally with multiple players', () => {
      const params = {
        connection: { from: [10, 11], to: [20, 21], bidirectional: true },
      };

      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 10, receiver_player_id: 21 }),
          params,
        ),
      ).toBe(true);
      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 21, receiver_player_id: 11 }),
          params,
        ),
      ).toBe(true);
      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 10, receiver_player_id: 11 }),
          params,
        ),
      ).toBe(false);
      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 30, receiver_player_id: 20 }),
          params,
        ),
      ).toBe(false);
    });

    it('filters bidirectionally when one side is empty', () => {
      const fromOnly = {
        connection: { from: [10], to: [], bidirectional: true },
      };
      const toOnly = {
        connection: { from: [], to: [10], bidirectional: true },
      };

      for (const params of [fromOnly, toOnly]) {
        expect(
          PassConnectionStrategy.predicate(
            createEvent({ player_id: 10, receiver_player_id: 99 }),
            params,
          ),
        ).toBe(true);
        expect(
          PassConnectionStrategy.predicate(
            createEvent({ player_id: 99, receiver_player_id: 10 }),
            params,
          ),
        ).toBe(true);
        expect(
          PassConnectionStrategy.predicate(
            createEvent({ player_id: 20, receiver_player_id: 30 }),
            params,
          ),
        ).toBe(false);
      }
    });

    it('filters within same group when from and to overlap', () => {
      const params = {
        connection: { from: [10, 11], to: [10, 11], bidirectional: true },
      };

      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 10, receiver_player_id: 11 }),
          params,
        ),
      ).toBe(true);
      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 11, receiver_player_id: 10 }),
          params,
        ),
      ).toBe(true);
      expect(
        PassConnectionStrategy.predicate(
          createEvent({ player_id: 10, receiver_player_id: 20 }),
          params,
        ),
      ).toBe(false);
    });
  });

  describe('filterEvents integration', () => {
    it('excludes reverse passes whose passer is not in selectedPlayers via AND combination', () => {
      const forward = createEvent({
        id: 'forward',
        player_id: 10,
        receiver_player_id: 20,
      });
      const reverse = createEvent({
        id: 'reverse',
        player_id: 20,
        receiver_player_id: 10,
      });

      const filtered = filterEvents(
        [forward, reverse],
        createFilterState({
          selectedPlayers: new Set([10]),
          activeStrategyParams: {
            'pass-connection': {
              connection: { from: [10], to: [20], bidirectional: true },
            },
          },
        }),
      );

      expect(filtered.map((e) => e.id)).toEqual(['forward']);
    });
  });
});
