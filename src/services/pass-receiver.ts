import type { EventRow } from '@/types';

export interface EventTypeCount {
  typeName: string;
  count: number;
}

/**
 * Sorts match events chronologically (period -> expanded_minute -> second -> event_id).
 * Returns a new array without mutating the input.
 */
export function sortMatchEvents(events: EventRow[]): EventRow[] {
  return [...events].sort((a, b) => {
    if (a.period !== b.period) return a.period - b.period;
    if (a.expanded_minute !== b.expanded_minute) {
      return a.expanded_minute - b.expanded_minute;
    }
    if (a.second !== b.second) return a.second - b.second;
    return a.event_id - b.event_id;
  });
}

/**
 * Enriches successful WhoScored pass events (type_value === 1 && outcome === true)
 * with `receiver_player_id` inferred from the immediately following WhoScored event.
 * Custom events are skipped when determining the next WhoScored event.
 */
export function enrichPassReceivers(sortedEvents: EventRow[]): EventRow[] {
  const whoscoredIndices: number[] = [];
  for (let i = 0; i < sortedEvents.length; i += 1) {
    if (sortedEvents[i].source === 'whoscored') {
      whoscoredIndices.push(i);
    }
  }

  const nextWhoscoredByIndex = new Map<number, EventRow>();
  for (let k = 0; k < whoscoredIndices.length - 1; k += 1) {
    nextWhoscoredByIndex.set(
      whoscoredIndices[k],
      sortedEvents[whoscoredIndices[k + 1]],
    );
  }

  return sortedEvents.map((event, index) => {
    if (
      event.source !== 'whoscored' ||
      event.type_value !== 1 ||
      event.outcome !== true
    ) {
      return event;
    }

    const next = nextWhoscoredByIndex.get(index);
    const receiverPlayerId =
      next &&
      next.period === event.period &&
      next.team_id === event.team_id &&
      next.player_id !== null &&
      next.player_id !== event.player_id
        ? next.player_id
        : null;

    return {
      ...event,
      receiver_player_id: receiverPlayerId,
    };
  });
}

/**
 * Aggregates WhoScored event counts by `type_name` (excluding empty strings),
 * sorted by count descending, then typeName ascending.
 */
export function extractEventTypeCounts(events: EventRow[]): EventTypeCount[] {
  const counts = new Map<string, number>();

  for (const event of events) {
    if (event.source !== 'whoscored') continue;
    const typeName = event.type_name;
    if (!typeName) continue;
    counts.set(typeName, (counts.get(typeName) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([typeName, count]) => ({ typeName, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.typeName.localeCompare(b.typeName);
    });
}
