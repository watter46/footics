'use client';

import { formatQualifierLabel } from '@/lib/opta-pitch-coords';
import { formatTimelineTime } from '@/lib/timeline-utils';
import type { EventRow, Match } from '@/types';

export interface EventDetailPanelProps {
  event: EventRow | null;
  metadata: Match;
  onClearSelection: () => void;
}

export function EventDetailPanel({
  event,
  metadata,
  onClearSelection,
}: EventDetailPanelProps) {
  if (!event) {
    return (
      <div className="flex h-full min-h-[200px] items-center justify-center rounded-md border border-slate-700 bg-slate-900/70 p-4 text-center text-sm text-slate-400">
        ピッチ上のマーカーまたはタイムライン行をクリックすると詳細を表示します
      </div>
    );
  }

  const isHome = event.team_id === metadata.homeTeam.id;
  const teamName = isHome ? metadata.homeTeam.name : metadata.awayTeam.name;
  const playerName =
    event.player_id != null
      ? (metadata.playerIdNameDictionary[String(event.player_id)] ?? 'Unknown')
      : 'Unknown';

  const receiverName =
    event.outcome && event.receiver_player_id != null
      ? metadata.playerIdNameDictionary[String(event.receiver_player_id)]
      : undefined;

  const qualifierLabels = (event.qualifiers ?? [])
    .map((q) => formatQualifierLabel(q))
    .filter((label): label is string => label !== null);

  return (
    <div className="flex h-full flex-col justify-between gap-3 rounded-md border border-slate-700 bg-slate-900/80 p-4 text-sm text-slate-200">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
              {formatTimelineTime(event)}
            </span>
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium ${
                isHome
                  ? 'bg-blue-500/20 text-blue-300'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {teamName}
            </span>
          </div>
          <button
            type="button"
            onClick={onClearSelection}
            aria-label="詳細を閉じる"
            className="rounded border border-slate-700 px-2 py-0.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            閉じる
          </button>
        </div>

        <div>
          <div className="text-base font-semibold text-white">
            {playerName}
            {receiverName && (
              <span className="ml-1.5 text-sm font-normal text-slate-300">
                ➔ {receiverName}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-medium text-slate-200">
              {event.type_name}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-xs ${
                event.outcome
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              {event.outcome ? 'Success' : 'Fail'}
            </span>
          </div>
        </div>

        <div className="text-xs text-slate-400">
          座標: ({event.x}, {event.y})
          {event.end_x !== null && event.end_y !== null && (
            <span>
              {' '}
              ➔ ({event.end_x}, {event.end_y})
            </span>
          )}
        </div>

        {qualifierLabels.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {qualifierLabels.map((label, idx) => (
              <span
                key={`${label}-${idx}`}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs text-slate-300"
              >
                {label}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="pt-2">
        <a
          href={`/tactical?matchId=${event.match_id}&minute=${event.minute}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center rounded border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
        >
          戦術ボードで開く
        </a>
      </div>
    </div>
  );
}
