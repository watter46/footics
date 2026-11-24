'use client';

import { ArrowUpDown } from 'lucide-react';
import type * as React from 'react';
import { NativeSelect } from '@/components/ui/select';
import type { StrategyParameter } from '@/registry/event-strategy';
import type { Match } from '@/types';

export type StrategyTeamOption = Match['teams']['home'];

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

export function resolvePlayerParamTeams(
  teams: Match['teams'],
  selectedTeam: string,
  otherSelectedPlayerIds: number[],
): StrategyTeamOption[] {
  if (selectedTeam !== 'all') {
    if (String(teams.home.teamId) === selectedTeam) {
      return [teams.home];
    }
    if (String(teams.away.teamId) === selectedTeam) {
      return [teams.away];
    }
  }

  for (const playerId of otherSelectedPlayerIds) {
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

export interface StrategyPlayerParamsProps {
  strategyId: string;
  params: StrategyParameter[];
  strategyParams: Record<string, unknown>;
  teams: Match['teams'];
  selectedTeam: string;
  onParamChange: (strategyId: string, paramId: string, value: unknown) => void;
}

function getNumericParam(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function StrategyPlayerParams({
  strategyId,
  params,
  strategyParams,
  teams,
  selectedTeam,
  onParamChange,
}: StrategyPlayerParamsProps): React.JSX.Element {
  const first = params[0];
  const second = params[1];
  const firstVal = first ? getNumericParam(strategyParams[first.id]) : null;
  const secondVal = second ? getNumericParam(strategyParams[second.id]) : null;
  const isSwapDisabled = firstVal === null && secondVal === null;

  const handleSwap = () => {
    if (!first || !second) return;
    onParamChange(strategyId, first.id, secondVal ?? null);
    onParamChange(strategyId, second.id, firstVal ?? null);
  };

  return (
    <div className="space-y-2">
      {params.map((param, index) => {
        const currentVal = getNumericParam(strategyParams[param.id]);
        const otherSelectedPlayerIds = params
          .filter((other) => other.id !== param.id)
          .map((other) => getNumericParam(strategyParams[other.id]))
          .filter((id): id is number => id !== null);

        const teamOptions = resolvePlayerParamTeams(
          teams,
          selectedTeam,
          otherSelectedPlayerIds,
        );

        return (
          <div key={param.id} className="space-y-2">
            <div>
              <label className="text-xs text-[#71717A] mb-1 block">
                {param.label}
              </label>
              <NativeSelect
                aria-label={param.label}
                value={currentVal !== null ? String(currentVal) : ''}
                onChange={(e) => {
                  const next =
                    e.target.value === '' ? null : Number(e.target.value);
                  onParamChange(strategyId, param.id, next);
                }}
              >
                <option value="" className="bg-[#18181B] text-[#F4F4F5]">
                  All Players
                </option>
                {teamOptions.length === 2
                  ? teamOptions.map((team) => (
                      <optgroup key={team.teamId} label={team.name}>
                        {team.players.map((p) => (
                          <option
                            key={p.playerId}
                            value={String(p.playerId)}
                            className="bg-[#18181B] text-[#F4F4F5]"
                          >
                            {p.name}
                          </option>
                        ))}
                      </optgroup>
                    ))
                  : teamOptions[0]?.players.map((p) => (
                      <option
                        key={p.playerId}
                        value={String(p.playerId)}
                        className="bg-[#18181B] text-[#F4F4F5]"
                      >
                        {p.name}
                      </option>
                    ))}
              </NativeSelect>
            </div>

            {params.length === 2 && index === 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  aria-label="Swap passer and receiver"
                  disabled={isSwapDisabled}
                  onClick={handleSwap}
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#18181B] px-2 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:border-white/20 hover:text-[#F4F4F5] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowUpDown className="size-3" />
                  <span>Swap</span>
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
