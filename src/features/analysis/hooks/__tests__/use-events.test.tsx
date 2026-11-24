import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '@/lib/db';
import { eventKeys } from '@/lib/query-keys';
import type { EventRow, FilterState } from '@/types';
import { useEvents } from '../use-events';

vi.mock('@/lib/db', () => ({
  getEventsByMatch: vi.fn(),
  getCustomEventsByMatch: vi.fn(),
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { Wrapper, queryClient };
};

const dummyFilters: FilterState = {
  selectedTeam: 'all',
  selectedPlayers: new Set<number>(),
  outcomeFilter: 'all',
  activeStrategies: new Set<string>(),
  activeStrategyParams: {},
  timelineSource: 'all',
  selectedEventTypes: new Set<string>(),
  periodFilter: 'all',
  minuteRange: { min: null, max: null },
  searchQuery: '',
};

const mockEvent = (id: number | string, teamId: number): EventRow => ({
  id,
  match_id: 'match-123',
  event_id: Number(id),
  team_id: teamId,
  player_id: null,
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
  is_shot: false,
  is_goal: false,
  qualifiers: [],
  source: 'whoscored',
});

describe('useEvents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.getEventsByMatch).mockResolvedValue([
      mockEvent(1, 10),
      mockEvent(2, 20),
    ]);
    vi.mocked(db.getCustomEventsByMatch).mockResolvedValue([]);
  });

  it('uses eventKeys.byMatch(matchId)', async () => {
    const { Wrapper, queryClient } = createWrapper();

    const { result } = renderHook(() => useEvents('match-123', dummyFilters), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isQuerying).toBe(false));

    const keys = queryClient
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey);
    expect(keys).toContainEqual(eventKeys.byMatch('match-123'));
  });

  it('does not re-fetch from Dexie when filters change', async () => {
    const { Wrapper } = createWrapper();

    const { result, rerender } = renderHook(
      ({ filters }) => useEvents('match-123', filters),
      {
        wrapper: Wrapper,
        initialProps: { filters: dummyFilters },
      },
    );

    await waitFor(() => expect(result.current.isQuerying).toBe(false));
    expect(result.current.events).toHaveLength(2);
    expect(db.getEventsByMatch).toHaveBeenCalledTimes(1);

    // フィルタ変更 (teamId: 10のみに絞り込み)
    const newFilters: FilterState = {
      ...dummyFilters,
      selectedTeam: '10',
    };

    rerender({ filters: newFilters });

    expect(result.current.events).toHaveLength(1);
    expect(result.current.events[0].team_id).toBe(10);
    // Dexie 再フェッチが発生しないこと
    expect(db.getEventsByMatch).toHaveBeenCalledTimes(1);
  });

  it('returns totalCount as the source population count even when filtered', async () => {
    const events10 = Array.from({ length: 10 }, (_, idx) =>
      mockEvent(idx + 1, idx < 2 ? 10 : 20),
    );
    vi.mocked(db.getEventsByMatch).mockResolvedValue(events10);

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () =>
        useEvents('match-123', {
          ...dummyFilters,
          selectedTeam: '10',
        }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isQuerying).toBe(false));
    expect(result.current.events).toHaveLength(2);
    expect(result.current.totalCount).toBe(10);
  });

  it('returns custom event population count for totalCount when timelineSource is custom', async () => {
    vi.mocked(db.getEventsByMatch).mockResolvedValue([
      mockEvent(1, 10),
      mockEvent(2, 20),
    ]);
    vi.mocked(db.getCustomEventsByMatch).mockResolvedValue([
      {
        id: 'c-1',
        match_id: 'match-123',
        period: 1,
        minute: 12,
        second: 0,
        labels: ['Pressing'],
        memo: 'High press',
        created_at: 1000,
      },
      {
        id: 'c-2',
        match_id: 'match-123',
        period: 2,
        minute: 55,
        second: 0,
        labels: ['Transition'],
        memo: 'Counter',
        created_at: 1000,
      },
      {
        id: 'c-3',
        match_id: 'match-123',
        period: 2,
        minute: 70,
        second: 0,
        labels: ['Build-up'],
        memo: 'Low block',
        created_at: 1000,
      },
    ]);

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () =>
        useEvents('match-123', {
          ...dummyFilters,
          timelineSource: 'custom',
          periodFilter: 1,
        }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isQuerying).toBe(false));
    expect(result.current.events).toHaveLength(1);
    expect(result.current.totalCount).toBe(3);
  });

  it('enriches successful passes with receiver_player_id and returns eventTypeCounts sorted descending', async () => {
    vi.mocked(db.getEventsByMatch).mockResolvedValue([
      {
        ...mockEvent(1, 10),
        player_id: 101,
        type_value: 1,
        type_name: 'Pass',
        outcome: true,
        second: 10,
      },
      {
        ...mockEvent(2, 10),
        player_id: 102,
        type_value: 1,
        type_name: 'Pass',
        outcome: false,
        second: 12,
      },
      {
        ...mockEvent(3, 10),
        player_id: 103,
        type_value: 16,
        type_name: 'Goal',
        outcome: true,
        second: 15,
      },
    ]);

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useEvents('match-123', dummyFilters), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isQuerying).toBe(false));
    expect(result.current.events[0].receiver_player_id).toBe(102);
    expect(result.current.eventTypeCounts).toEqual([
      { typeName: 'Pass', count: 2 },
      { typeName: 'Goal', count: 1 },
    ]);
  });
});
