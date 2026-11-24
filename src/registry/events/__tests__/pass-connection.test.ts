import { describe, expect, it } from 'vitest';
import { eventStrategies } from '@/registry';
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

    it('returns true for any completed pass when params are empty or null', () => {
      const passWithReceiver = createEvent({ receiver_player_id: 20 });
      const passWithoutReceiver = createEvent({ receiver_player_id: null });

      expect(PassConnectionStrategy.predicate(passWithReceiver, {})).toBe(true);
      expect(
        PassConnectionStrategy.predicate(passWithoutReceiver, {
          passer: null,
          receiver: null,
        }),
      ).toBe(true);
    });

    it('filters by passer only when only passer is specified', () => {
      const match = createEvent({ player_id: 10, receiver_player_id: 20 });
      const other = createEvent({ player_id: 20, receiver_player_id: 10 });

      expect(PassConnectionStrategy.predicate(match, { passer: 10 })).toBe(
        true,
      );
      expect(PassConnectionStrategy.predicate(other, { passer: 10 })).toBe(
        false,
      );
    });

    it('filters by receiver only when only receiver is specified', () => {
      const match = createEvent({ player_id: 10, receiver_player_id: 20 });
      const nullReceiver = createEvent({
        player_id: 10,
        receiver_player_id: null,
      });
      const otherReceiver = createEvent({
        player_id: 10,
        receiver_player_id: 30,
      });

      expect(PassConnectionStrategy.predicate(match, { receiver: 20 })).toBe(
        true,
      );
      expect(
        PassConnectionStrategy.predicate(nullReceiver, { receiver: 20 }),
      ).toBe(false);
      expect(
        PassConnectionStrategy.predicate(otherReceiver, { receiver: 20 }),
      ).toBe(false);
    });

    it('filters by both passer and receiver directionally', () => {
      const forward = createEvent({ player_id: 10, receiver_player_id: 20 });
      const reverse = createEvent({ player_id: 20, receiver_player_id: 10 });

      expect(
        PassConnectionStrategy.predicate(forward, { passer: 10, receiver: 20 }),
      ).toBe(true);
      expect(
        PassConnectionStrategy.predicate(reverse, { passer: 10, receiver: 20 }),
      ).toBe(false);
    });
  });

  describe('filterEvents integration', () => {
    it('filters events by pass-connection strategy and combines with selectedPlayers via AND', () => {
      const e1 = createEvent({
        id: 'e1',
        player_id: 10,
        receiver_player_id: 20,
      });
      const e2 = createEvent({
        id: 'e2',
        player_id: 10,
        receiver_player_id: 30,
      });
      const e3 = createEvent({
        id: 'e3',
        player_id: 20,
        receiver_player_id: 10,
      });
      const e4 = createEvent({
        id: 'e4',
        player_id: 10,
        receiver_player_id: 20,
        outcome: false,
      });

      const filtered = filterEvents(
        [e1, e2, e3, e4],
        createFilterState({
          activeStrategyParams: {
            'pass-connection': { passer: 10, receiver: 20 },
          },
        }),
      );
      expect(filtered.map((e) => e.id)).toEqual(['e1']);

      const withSelectedPlayers = filterEvents(
        [e1, e2, e3, e4],
        createFilterState({
          selectedPlayers: new Set([30]),
          activeStrategyParams: {
            'pass-connection': { passer: 10 },
          },
        }),
      );
      expect(withSelectedPlayers).toEqual([]);
    });
  });
});
