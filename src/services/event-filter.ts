import { eventStrategies } from '@/registry';
import type { EventStrategy } from '@/registry/event-strategy';
import type {
  EventRow,
  FilterState,
  MinuteRange,
  PeriodFilter,
  TimelineSource,
} from '@/types';

const isTeamMatch = (event: EventRow, selectedTeamId: number | null): boolean =>
  selectedTeamId === null ||
  (Number.isFinite(selectedTeamId) && event.team_id === selectedTeamId);

const isSourceMatch = (
  event: EventRow,
  timelineSource: TimelineSource,
): boolean => {
  if (timelineSource === 'all') return true;
  return event.source === timelineSource;
};

const isOutcomeMatch = (event: EventRow, outcomeFilter: string): boolean => {
  if (outcomeFilter === 'success') return event.outcome === true;
  if (outcomeFilter === 'fail') return event.outcome === false;
  return true;
};

const isPlayerMatch = (
  event: EventRow,
  selectedPlayers: Set<number>,
): boolean => {
  if (selectedPlayers.size === 0) return true;
  return event.player_id !== null && selectedPlayers.has(event.player_id);
};

const isEventTypeMatch = (
  event: EventRow,
  selectedEventTypes: Set<string>,
): boolean => {
  if (selectedEventTypes.size === 0) return true;
  return selectedEventTypes.has(event.type_name);
};

const isPeriodMatch = (
  event: EventRow,
  periodFilter: PeriodFilter,
): boolean => {
  if (periodFilter === 'all') return true;
  return event.period === periodFilter;
};

const isMinuteRangeMatch = (
  event: EventRow,
  minuteRange: MinuteRange,
): boolean => {
  if (minuteRange.min !== null && event.minute < minuteRange.min) return false;
  if (minuteRange.max !== null && event.minute > minuteRange.max) return false;
  return true;
};

const isSearchQueryMatch = (
  event: EventRow,
  normalizedQuery: string,
): boolean => {
  if (normalizedQuery === '') return true;

  const label = event.custom_label?.toLowerCase() ?? '';
  const memo = event.custom_memo?.toLowerCase() ?? '';
  const typeName = event.type_name?.toLowerCase() ?? '';

  return (
    label.includes(normalizedQuery) ||
    memo.includes(normalizedQuery) ||
    typeName.includes(normalizedQuery)
  );
};

const isStrategyMatch = (
  event: EventRow,
  strategies: EventStrategy[],
  activeStrategyParams: Record<string, Record<string, unknown>>,
): boolean => {
  if (strategies.length === 0) return true;
  return strategies.some((strategy) => {
    const params = activeStrategyParams[strategy.id] || {};
    return strategy.predicate(event, params);
  });
};

/**
 * Executes on-memory JS filtering using the given FilterState on an array of EventRow.
 */
export function filterEvents(
  events: EventRow[],
  filterState: FilterState,
): EventRow[] {
  const {
    selectedTeam,
    timelineSource,
    outcomeFilter,
    selectedPlayers,
    activeStrategies,
    activeStrategyParams,
    selectedEventTypes,
    periodFilter,
    minuteRange,
    searchQuery,
  } = filterState;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const selectedTeamId = selectedTeam === 'all' ? null : Number(selectedTeam);

  if (timelineSource === 'custom') {
    return events.filter(
      (event) =>
        isSourceMatch(event, timelineSource) &&
        isPeriodMatch(event, periodFilter) &&
        isMinuteRangeMatch(event, minuteRange) &&
        isSearchQueryMatch(event, normalizedQuery),
    );
  }

  const strategies = Array.from(activeStrategies)
    .map((id: string) => eventStrategies.find((s) => s.id === id))
    .filter((s): s is EventStrategy => s !== undefined);

  return events.filter(
    (event) =>
      isSourceMatch(event, timelineSource) &&
      isTeamMatch(event, selectedTeamId) &&
      isOutcomeMatch(event, outcomeFilter) &&
      isPlayerMatch(event, selectedPlayers) &&
      isEventTypeMatch(event, selectedEventTypes) &&
      isPeriodMatch(event, periodFilter) &&
      isMinuteRangeMatch(event, minuteRange) &&
      isSearchQueryMatch(event, normalizedQuery) &&
      isStrategyMatch(event, strategies, activeStrategyParams),
  );
}

/**
 * Returns the total number of events matching the selected timelineSource.
 */
export function countEventsBySource(
  events: EventRow[],
  source: TimelineSource,
): number {
  if (source === 'all') return events.length;
  let count = 0;
  for (const event of events) {
    if (event.source === source) {
      count += 1;
    }
  }
  return count;
}

/**
 * Counts the number of active filters applicable to the current timelineSource.
 */
export function countActiveFilters(filterState: FilterState): number {
  const commonCount =
    (filterState.periodFilter !== 'all' ? 1 : 0) +
    (filterState.minuteRange.min !== null ||
    filterState.minuteRange.max !== null
      ? 1
      : 0) +
    (filterState.searchQuery.trim() !== '' ? 1 : 0);

  if (filterState.timelineSource === 'custom') {
    return commonCount;
  }

  return (
    commonCount +
    (filterState.selectedTeam !== 'all' ? 1 : 0) +
    (filterState.selectedPlayers.size > 0 ? 1 : 0) +
    (filterState.outcomeFilter !== 'all' ? 1 : 0) +
    (filterState.selectedEventTypes.size > 0 ? 1 : 0) +
    filterState.activeStrategies.size
  );
}
