'use client';

import { AlertTriangle, ArrowUpDown } from 'lucide-react';
import type * as React from 'react';
import { useMemo } from 'react';
import {
  SegmentedControl,
  type SegmentOption,
} from '@/components/ui/segmented-control';
import {
  PlayerMultiSelectPopover,
  type StrategyTeamOption,
} from '@/features/sidebar/components/player-multi-select-popover';
import { normalizePlayerConnectionParam } from '@/registry/event-strategy';
import type { Match } from '@/types';

type DirectionMode = 'one-way' | 'both';

const DIRECTION_OPTIONS: SegmentOption<DirectionMode>[] = [
  { id: 'one-way', label: 'One-way' },
  { id: 'both', label: 'Both' },
];

const BIDIRECTIONAL_WARNING_TEXT =
  'Combined with the top Player Filter (AND): reverse passes from unselected passers may be excluded.';

export function findPlayerTeamId(
  teams: Match['teams'],
  playerId: number,
): number | null {
  if (teams.home.players.some((p) => p.playerId === playerId)) {
    return teams.home.teamId;
  }
  if (teams.away.players.some((p) => p.playerId === playerId)) {
    return teams.away.teamId;
  }
  return null;
}

export function resolveConnectionTeams(
  teams: Match['teams'],
  selectedTeam: string,
  selectedPlayerIds: number[],
): StrategyTeamOption[] {
  if (selectedTeam !== 'all') {
    if (String(teams.home.teamId) === selectedTeam) {
      return [teams.home];
    }
    if (String(teams.away.teamId) === selectedTeam) {
      return [teams.away];
    }
  }

  for (const playerId of selectedPlayerIds) {
    const teamId = findPlayerTeamId(teams, playerId);
    if (teamId === teams.home.teamId) {
      return [teams.home];
    }
    if (teamId === teams.away.teamId) {
      return [teams.away];
    }
  }

  return [teams.home, teams.away];
}

export interface StrategyPlayerConnectionParamProps {
  strategyId: string;
  paramId: string;
  value: unknown;
  teams: Match['teams'];
  selectedTeam: string;
  hasActivePlayerFilter?: boolean;
  onParamChange: (strategyId: string, paramId: string, value: unknown) => void;
}

export function StrategyPlayerConnectionParam({
  strategyId,
  paramId,
  value,
  teams,
  selectedTeam,
  hasActivePlayerFilter = false,
  onParamChange,
}: StrategyPlayerConnectionParamProps): React.JSX.Element {
  const current = useMemo(() => normalizePlayerConnectionParam(value), [value]);

  const teamOptions = useMemo(
    () =>
      resolveConnectionTeams(teams, selectedTeam, [
        ...current.from,
        ...current.to,
      ]),
    [teams, selectedTeam, current.from, current.to],
  );

  const directionMode: DirectionMode = current.bidirectional
    ? 'both'
    : 'one-way';

  const handleDirectionChange = (next: DirectionMode) => {
    onParamChange(strategyId, paramId, {
      ...current,
      bidirectional: next === 'both',
    });
  };

  const handleFromChange = (nextFrom: number[]) => {
    onParamChange(strategyId, paramId, {
      ...current,
      from: nextFrom,
    });
  };

  const handleToChange = (nextTo: number[]) => {
    onParamChange(strategyId, paramId, {
      ...current,
      to: nextTo,
    });
  };

  const handleSwap = () => {
    onParamChange(strategyId, paramId, {
      from: current.to,
      to: current.from,
      bidirectional: false,
    });
  };

  const isSwapDisabled = current.from.length === 0 && current.to.length === 0;
  const showBidirectionalWarning =
    hasActivePlayerFilter && current.bidirectional;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <SegmentedControl
          value={directionMode}
          options={DIRECTION_OPTIONS}
          onChange={handleDirectionChange}
        />
        {showBidirectionalWarning && (
          <span
            data-testid="bidirectional-player-filter-warning"
            role="img"
            aria-label={BIDIRECTIONAL_WARNING_TEXT}
            title={BIDIRECTIONAL_WARNING_TEXT}
            className="inline-flex items-center justify-center p-1 rounded-[4px] text-[#FFA336] bg-[#FF8100]/10 border border-[#FF8100]/30 shrink-0"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
          </span>
        )}
      </div>

      <PlayerMultiSelectPopover
        label={current.bidirectional ? 'Group A' : 'From (Passer)'}
        selectedPlayerIds={current.from}
        teamOptions={teamOptions}
        allTeams={teams}
        onChange={handleFromChange}
      />

      {!current.bidirectional && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={isSwapDisabled}
            onClick={handleSwap}
            aria-label="Swap From and To"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[10px] font-medium bg-[#121214] border border-white/[0.07] text-[#A1A1AA] hover:text-[#F4F4F5] hover:border-white/[0.14] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ArrowUpDown className="w-3 h-3" />
            <span>Swap</span>
          </button>
        </div>
      )}

      <PlayerMultiSelectPopover
        label={current.bidirectional ? 'Group B' : 'To (Receiver)'}
        selectedPlayerIds={current.to}
        teamOptions={teamOptions}
        allTeams={teams}
        onChange={handleToChange}
      />
    </div>
  );
}
