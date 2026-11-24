'use client';

import { Popover } from '@base-ui/react/popover';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type * as React from 'react';
import { useMemo, useState } from 'react';
import { sortPlayersByPosition } from '@/features/analysis/components/PlayerBadgeGroup';
import type { Match } from '@/types';

export type StrategyTeamOption = Match['teams']['home'];

export interface PlayerMultiSelectPopoverProps {
  label: string;
  selectedPlayerIds: number[];
  teamOptions: StrategyTeamOption[];
  allTeams: Match['teams'];
  onChange: (nextPlayerIds: number[]) => void;
}

export function PlayerMultiSelectPopover({
  label,
  selectedPlayerIds,
  teamOptions,
  allTeams,
  onChange,
}: PlayerMultiSelectPopoverProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const playerNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const player of allTeams.home.players) {
      map.set(player.playerId, player.name);
    }
    for (const player of allTeams.away.players) {
      map.set(player.playerId, player.name);
    }
    return map;
  }, [allTeams]);

  const selectedSet = useMemo(
    () => new Set(selectedPlayerIds),
    [selectedPlayerIds],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredTeams = useMemo(() => {
    return teamOptions
      .map((team) => {
        const sorted = sortPlayersByPosition(
          team.players,
        ) as StrategyTeamOption['players'];
        const players = normalizedQuery
          ? sorted.filter((p) => p.name.toLowerCase().includes(normalizedQuery))
          : sorted;
        return { team, players };
      })
      .filter((group) => group.players.length > 0);
  }, [teamOptions, normalizedQuery]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    setSearchQuery('');
  };

  const handleTogglePlayer = (playerId: number) => {
    if (selectedSet.has(playerId)) {
      onChange(selectedPlayerIds.filter((id) => id !== playerId));
    } else {
      onChange([...selectedPlayerIds, playerId]);
    }
  };

  const handleRemovePlayer = (playerId: number) => {
    onChange(selectedPlayerIds.filter((id) => id !== playerId));
  };

  const showTeamHeaders = teamOptions.length > 1;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-[#A1A1AA]">{label}</span>
        {selectedPlayerIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[10px] font-medium text-[#71717A] hover:text-[#F4F4F5] transition-colors cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        <Popover.Trigger
          aria-label={label}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] bg-[#121214] border border-white/[0.07] text-xs text-[#F4F4F5] hover:border-white/[0.14] transition-colors cursor-pointer"
        >
          <span
            className={
              selectedPlayerIds.length > 0
                ? 'text-[#F4F4F5] font-medium'
                : 'text-[#71717A]'
            }
          >
            {selectedPlayerIds.length > 0
              ? `${selectedPlayerIds.length} selected`
              : 'All Players'}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Positioner
            className="z-[100]"
            side="bottom"
            align="start"
            sideOffset={4}
          >
            <Popover.Popup className="w-60 rounded-[8px] bg-[#18181B] border border-white/[0.07] shadow-xl p-1.5 text-[#F4F4F5] focus:outline-none">
              <div className="relative mb-1.5">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search players..."
                  aria-label={`Search ${label}`}
                  className="w-full pl-7 pr-2 py-1 text-xs rounded-[6px] bg-[#0D0D0E] border border-white/[0.07] text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-[#FF8100]/60"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {filteredTeams.length === 0 ? (
                  <p className="px-2 py-3 text-center text-[11px] text-[#71717A]">
                    No players found
                  </p>
                ) : (
                  filteredTeams.map(({ team, players }) => (
                    <div key={team.teamId} className="space-y-0.5">
                      {showTeamHeaders && (
                        <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                          {team.name}
                        </div>
                      )}
                      {players.map((player) => {
                        const isSelected = selectedSet.has(player.playerId);
                        return (
                          <button
                            key={player.playerId}
                            type="button"
                            role="checkbox"
                            aria-checked={isSelected}
                            onClick={() => handleTogglePlayer(player.playerId)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-[5px] text-left text-xs transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#FF8100]/15 text-[#F4F4F5]'
                                : 'text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5]'
                            }`}
                          >
                            <span className="truncate">{player.name}</span>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-[#FF8100] shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {selectedPlayerIds.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {selectedPlayerIds.map((id) => {
            const name = playerNameMap.get(id) ?? `#${id}`;
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#121214] border border-white/[0.07] text-[10px] text-[#F4F4F5]"
              >
                <span className="truncate max-w-[120px]">{name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${name}`}
                  onClick={() => handleRemovePlayer(id)}
                  className="text-[#71717A] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
