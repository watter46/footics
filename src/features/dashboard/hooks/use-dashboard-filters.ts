'use client';

import { useCallback, useState } from 'react';
import type {
  FilterState,
  MinuteRange,
  OutcomeFilter,
  PeriodFilter,
  TimelineSource,
} from '@/types';

export function createInitialFilterState(
  defaultSource: TimelineSource = 'whoscored',
): FilterState {
  return {
    selectedTeam: 'all',
    selectedPlayers: new Set(),
    outcomeFilter: 'all',
    activeStrategies: new Set(),
    activeStrategyParams: {},
    timelineSource: defaultSource,
    selectedEventTypes: new Set(),
    periodFilter: 'all',
    minuteRange: { min: null, max: null },
    searchQuery: '',
  };
}

export function useDashboardFilters(
  defaultSource: TimelineSource = 'whoscored',
) {
  const [filters, setFilters] = useState<FilterState>(() =>
    createInitialFilterState(defaultSource),
  );

  const handleTeamChange = useCallback((teamId: string) => {
    setFilters((prev) => ({
      ...prev,
      selectedTeam: teamId,
      selectedPlayers: new Set(),
    }));
  }, []);

  const handlePlayerToggle = useCallback((playerId: number) => {
    setFilters((prev) => {
      const next = new Set(prev.selectedPlayers);
      if (next.has(playerId)) next.delete(playerId);
      else next.add(playerId);
      return { ...prev, selectedPlayers: next };
    });
  }, []);

  const handlePlayersClear = useCallback(() => {
    setFilters((prev) => ({ ...prev, selectedPlayers: new Set() }));
  }, []);

  const handleOutcomeChange = useCallback((outcome: OutcomeFilter) => {
    setFilters((prev) => ({ ...prev, outcomeFilter: outcome }));
  }, []);

  const handleStrategyToggle = useCallback((strategyId: string) => {
    setFilters((prev) => {
      const next = new Set(prev.activeStrategies);
      if (next.has(strategyId)) next.delete(strategyId);
      else next.add(strategyId);
      return { ...prev, activeStrategies: next };
    });
  }, []);

  const handleStrategyParamChange = useCallback(
    (strategyId: string, paramId: string, value: unknown) => {
      setFilters((prev) => ({
        ...prev,
        activeStrategyParams: {
          ...prev.activeStrategyParams,
          [strategyId]: {
            ...prev.activeStrategyParams[strategyId],
            [paramId]: value,
          },
        },
      }));
    },
    [],
  );

  const handleTimelineSourceChange = useCallback((source: TimelineSource) => {
    setFilters((prev) => ({ ...prev, timelineSource: source }));
  }, []);

  const handleEventTypeToggle = useCallback((typeName: string) => {
    setFilters((prev) => {
      const next = new Set(prev.selectedEventTypes);
      if (next.has(typeName)) next.delete(typeName);
      else next.add(typeName);
      return { ...prev, selectedEventTypes: next };
    });
  }, []);

  const handleEventTypesClear = useCallback(() => {
    setFilters((prev) => ({ ...prev, selectedEventTypes: new Set() }));
  }, []);

  const handlePeriodChange = useCallback((period: PeriodFilter) => {
    setFilters((prev) => ({ ...prev, periodFilter: period }));
  }, []);

  const handleMinuteRangeChange = useCallback((range: MinuteRange) => {
    setFilters((prev) => ({ ...prev, minuteRange: range }));
  }, []);

  const handleSearchQueryChange = useCallback((query: string) => {
    setFilters((prev) => ({ ...prev, searchQuery: query }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters((prev) => createInitialFilterState(prev.timelineSource));
  }, []);

  return {
    filters,
    handleTeamChange,
    handlePlayerToggle,
    handlePlayersClear,
    handleOutcomeChange,
    handleStrategyToggle,
    handleStrategyParamChange,
    handleTimelineSourceChange,
    handleEventTypeToggle,
    handleEventTypesClear,
    handlePeriodChange,
    handleMinuteRangeChange,
    handleSearchQueryChange,
    handleResetFilters,
  };
}
