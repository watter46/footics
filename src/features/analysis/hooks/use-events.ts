'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getCustomEventsByMatch, getEventsByMatch } from '@/lib/db';
import { eventKeys } from '@/lib/query-keys';
import { countEventsBySource, filterEvents } from '@/services/event-filter';
import {
  type EventTypeCount,
  enrichPassReceivers,
  extractEventTypeCounts,
  sortMatchEvents,
} from '@/services/pass-receiver';
import type { EventRow, FilterState } from '@/types';

export interface UseEventsResult {
  events: EventRow[];
  totalCount: number;
  eventTypeCounts: EventTypeCount[];
  isQuerying: boolean;
}

export function useEvents(
  matchId: string,
  filters: FilterState,
): UseEventsResult {
  const {
    data: rawEvents = [],
    isPlaceholderData,
    isLoading,
  } = useQuery({
    queryKey: eventKeys.byMatch(matchId),
    queryFn: async () => {
      if (!matchId) return [];

      // Dexie から生データを取得
      const events = await getEventsByMatch(matchId);

      // カスタムイベントの統合
      const customEvents = await getCustomEventsByMatch(matchId);
      const customEventRows: EventRow[] = customEvents.map((c) => ({
        id: c.id,
        match_id: c.match_id,
        event_id: -1,
        team_id: 0,
        player_id: null,
        period: c.period || 1,
        minute: c.minute,
        second: c.second,
        expanded_minute: c.minute,
        x: 0,
        y: 0,
        end_x: null,
        end_y: null,
        type_value: -1,
        type_name: 'Custom',
        outcome: true,
        is_touch: false,
        is_shot: false,
        is_goal: false,
        qualifiers: [],
        source: 'custom',
        custom_label: Array.isArray(c.labels) ? c.labels.join(' / ') : c.labels,
        custom_memo: c.memo,
      }));

      const sorted = sortMatchEvents([...events, ...customEventRows]);
      return enrichPassReceivers(sorted);
    },
    enabled: !!matchId,
    placeholderData: keepPreviousData,
  });

  const filteredEvents = useMemo(
    () => filterEvents(rawEvents, filters),
    [rawEvents, filters],
  );

  const eventTypeCounts = useMemo(
    () => extractEventTypeCounts(rawEvents),
    [rawEvents],
  );

  const totalCount = useMemo(
    () => countEventsBySource(rawEvents, filters.timelineSource),
    [rawEvents, filters.timelineSource],
  );

  return {
    events: filteredEvents,
    totalCount,
    eventTypeCounts,
    isQuerying: isLoading || isPlaceholderData,
  };
}
