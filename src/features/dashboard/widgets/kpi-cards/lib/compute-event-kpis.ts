import type { EventRow } from '@/types';

export interface EventKpiSummary {
  filteredCount: number;
  totalCount: number;
  successCount: number;
  successRate: number | null;
  homeCount: number;
  awayCount: number;
  shotCount: number;
  goalCount: number;
}

export function computeEventKpis(
  events: EventRow[],
  totalCount: number,
  homeTeamId: number,
  awayTeamId: number,
): EventKpiSummary {
  const whoscoredEvents = events.filter((e) => e.source === 'whoscored');
  let successCount = 0;
  let homeCount = 0;
  let awayCount = 0;
  let shotCount = 0;
  let goalCount = 0;

  for (const event of whoscoredEvents) {
    if (event.outcome) {
      successCount += 1;
    }
    if (event.team_id === homeTeamId) {
      homeCount += 1;
    } else if (event.team_id === awayTeamId) {
      awayCount += 1;
    }
    if (event.is_shot === true) {
      shotCount += 1;
    }
    if (event.is_goal === true) {
      goalCount += 1;
    }
  }

  const successRate =
    whoscoredEvents.length > 0
      ? Math.round((successCount / whoscoredEvents.length) * 1000) / 10
      : null;

  return {
    filteredCount: events.length,
    totalCount,
    successCount,
    successRate,
    homeCount,
    awayCount,
    shotCount,
    goalCount,
  };
}
