'use client';

import { computeEventKpis } from '../lib/compute-event-kpis';
import type { KpiCardsProps } from '../types';

export function KpiCards({
  events,
  totalCount,
  metadata,
  className,
}: KpiCardsProps) {
  const summary = computeEventKpis(
    events,
    totalCount,
    metadata.homeTeam.id,
    metadata.awayTeam.id,
  );

  const successRateLabel =
    summary.successRate !== null ? `${summary.successRate.toFixed(1)}%` : '-';

  return (
    <div
      className={`grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 ${className ?? ''}`}
    >
      <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
        <div className="text-xs font-medium text-zinc-400">Events</div>
        <div className="mt-1 text-lg font-semibold text-zinc-100 tabular-nums">
          {summary.filteredCount}{' '}
          <span className="text-sm font-normal text-zinc-400">
            / {summary.totalCount}
          </span>
        </div>
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
        <div className="text-xs font-medium text-zinc-400">Success Rate</div>
        <div className="mt-1 text-lg font-semibold text-zinc-100 tabular-nums">
          {successRateLabel}
        </div>
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
        <div className="text-xs font-medium text-zinc-400">Team Split</div>
        <div className="mt-1 flex items-baseline justify-between gap-2 text-sm text-zinc-100 tabular-nums">
          <span className="truncate text-blue-400">
            {metadata.homeTeam.name} {summary.homeCount}
          </span>
          <span className="text-zinc-500">vs</span>
          <span className="truncate text-emerald-400">
            {metadata.awayTeam.name} {summary.awayCount}
          </span>
        </div>
      </div>

      <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
        <div className="text-xs font-medium text-zinc-400">Shots / Goals</div>
        <div className="mt-1 text-lg font-semibold text-zinc-100 tabular-nums">
          {summary.shotCount}{' '}
          <span className="text-sm font-normal text-zinc-400">
            ({summary.goalCount} Goals)
          </span>
        </div>
      </div>
    </div>
  );
}
