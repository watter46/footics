'use client';

import { useMemo } from 'react';
import { useEvents } from '@/features/analysis';
import { useCustomEventOperations } from './use-custom-event-operations';
import { useDashboardFilters } from './use-dashboard-filters';
import { useMatchCacheRecovery } from './use-match-cache-recovery';
import { useMatchMetadata } from './use-match-metadata';

export function useDashboard(matchId: string) {
  const meta = useMatchMetadata(matchId);
  const recovery = useMatchCacheRecovery();
  const customEvents = useCustomEventOperations(matchId);
  const filterOps = useDashboardFilters('whoscored');

  const { events, totalCount, eventTypeCounts, isQuerying } = useEvents(
    matchId,
    filterOps.filters,
  );

  return useMemo(
    () => ({
      ...meta,
      ...recovery,
      ...filterOps,
      ...customEvents,
      events,
      totalCount,
      eventTypeCounts,
      isQuerying,
    }),
    [
      meta,
      recovery,
      filterOps,
      customEvents,
      events,
      totalCount,
      eventTypeCounts,
      isQuerying,
    ],
  );
}
