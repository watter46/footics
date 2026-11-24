'use client';

import { Activity, X } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { FlatPlayerBadges, PlayerBadgeGroup } from '@/features/analysis';
import { countActiveFilters } from '@/services/event-filter';
import type { EventTypeCount } from '@/services/pass-receiver';
import type {
  BasePlayer,
  FilterState,
  Match,
  MinuteRange,
  OutcomeFilter as OutcomeType,
  PeriodFilter,
  TimelineSource,
} from '@/types';
import { EventTypeFilter } from './event-type-filter';
import { KeywordSearchFilter } from './keyword-search-filter';
import { OutcomeFilter } from './OutcomeFilter';
import { StrategyFilter } from './StrategyFilter';
import { TeamFilter } from './TeamFilter';
import { TimelineSourceFilter } from './TimelineSourceFilter';
import { TimeRangeFilter } from './time-range-filter';

export interface SidebarProps {
  metadata: Match;
  filters: FilterState;
  eventTypeCounts: EventTypeCount[];
  onTeamChange: (teamId: string) => void;
  onPlayerToggle: (playerId: number) => void;
  onPlayersClear: () => void;
  onOutcomeChange: (outcome: OutcomeType) => void;
  onStrategyToggle: (strategyId: string) => void;
  onStrategyParamChange: (
    strategyId: string,
    paramId: string,
    value: unknown,
  ) => void;
  onTimelineSourceChange: (source: TimelineSource) => void;
  onEventTypeToggle: (typeName: string) => void;
  onEventTypesClear: () => void;
  onPeriodChange: (period: PeriodFilter) => void;
  onMinuteRangeChange: (range: MinuteRange) => void;
  onSearchQueryChange: (query: string) => void;
  onResetFilters: () => void;
  isOpenOnMobile?: boolean;
  onClose?: () => void;
}

export function Sidebar({
  metadata,
  filters,
  eventTypeCounts,
  onTeamChange,
  onPlayerToggle,
  onPlayersClear,
  onOutcomeChange,
  onStrategyToggle,
  onStrategyParamChange,
  onTimelineSourceChange,
  onEventTypeToggle,
  onEventTypesClear,
  onPeriodChange,
  onMinuteRangeChange,
  onSearchQueryChange,
  onResetFilters,
  isOpenOnMobile = false,
  onClose,
}: SidebarProps) {
  const { teams } = metadata;
  const {
    selectedTeam,
    selectedPlayers,
    outcomeFilter,
    activeStrategies,
    activeStrategyParams,
    timelineSource,
    selectedEventTypes,
    periodFilter,
    minuteRange,
    searchQuery,
  } = filters;

  const activeFilterCount = countActiveFilters(filters);
  const isCustomOnly = timelineSource === 'custom';
  const showKeywordSearch = timelineSource !== 'whoscored';

  const sidebarContent = (
    <div className="w-80 max-w-[85vw] lg:w-80 h-full border-r border-white/[0.07] bg-[#121214] flex flex-col overflow-hidden shrink-0">
      {/* Fixed Header */}
      <div className="p-5 sm:p-6 pb-0 flex-shrink-0">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <Activity className="h-5 w-5 text-[#FF8100]" />
            <h1 className="text-lg font-bold tracking-tight text-[#F4F4F5]">
              Filters
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={onResetFilters}
                className="text-xs font-medium text-[#FF8100] hover:text-[#FFA336] cursor-pointer px-2 py-1 rounded border border-white/[0.07] bg-[#18181B]"
              >
                Reset ({activeFilterCount})
              </button>
            )}
            {onClose && (
              <IconButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="lg:hidden"
                aria-label="Close Filters"
              >
                <X className="w-4 h-4 text-[#A1A1AA]" />
              </IconButton>
            )}
          </div>
        </div>

        {!isCustomOnly && (
          <TeamFilter
            selectedTeam={selectedTeam}
            teams={teams}
            onTeamChange={onTeamChange}
          />
        )}

        <TimelineSourceFilter
          timelineSource={timelineSource}
          onChange={onTimelineSourceChange}
        />
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-6 pb-6 space-y-4">
        {showKeywordSearch && (
          <KeywordSearchFilter
            value={searchQuery}
            onChange={onSearchQueryChange}
          />
        )}

        {isCustomOnly ? (
          <TimeRangeFilter
            periodFilter={periodFilter}
            minuteRange={minuteRange}
            onPeriodChange={onPeriodChange}
            onMinuteRangeChange={onMinuteRangeChange}
          />
        ) : (
          <>
            {/* Player Filter */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#71717A] flex justify-between items-center">
                <span>Player Filter</span>
                {selectedPlayers.size > 0 && (
                  <button
                    type="button"
                    className="text-xs text-[#FF8100] cursor-pointer hover:text-[#FFA336]"
                    onClick={onPlayersClear}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="border border-white/[0.07] rounded-md bg-[#18181B] p-2 space-y-3">
                {selectedTeam === 'all' ? (
                  <>
                    <PlayerBadgeGroup
                      teamName={teams.home.name}
                      players={teams.home.players}
                      colorClass="text-blue-400"
                      selectedPlayers={selectedPlayers}
                      onTogglePlayer={onPlayerToggle}
                    />
                    <div className="border-t border-white/[0.07] my-1" />
                    <PlayerBadgeGroup
                      teamName={teams.away.name}
                      players={teams.away.players}
                      colorClass="text-emerald-400"
                      selectedPlayers={selectedPlayers}
                      onTogglePlayer={onPlayerToggle}
                    />
                  </>
                ) : (
                  <FlatPlayerBadges
                    players={
                      selectedTeam === teams.home.teamId.toString()
                        ? teams.home.players
                        : teams.away.players
                    }
                    selectedPlayers={selectedPlayers}
                    onTogglePlayer={onPlayerToggle}
                  />
                )}
              </div>
            </div>

            <EventTypeFilter
              eventTypeCounts={eventTypeCounts}
              selectedEventTypes={selectedEventTypes}
              onToggle={onEventTypeToggle}
              onClear={onEventTypesClear}
            />

            <TimeRangeFilter
              periodFilter={periodFilter}
              minuteRange={minuteRange}
              onPeriodChange={onPeriodChange}
              onMinuteRangeChange={onMinuteRangeChange}
            />

            <OutcomeFilter
              outcomeFilter={outcomeFilter}
              onChange={onOutcomeChange}
            />

            <StrategyFilter
              activeStrategies={activeStrategies}
              activeStrategyParams={activeStrategyParams}
              teams={teams}
              selectedTeam={selectedTeam}
              hasActivePlayerFilter={selectedPlayers.size > 0}
              onStrategyToggle={onStrategyToggle}
              onStrategyParamChange={onStrategyParamChange}
            />
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex h-full shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {isOpenOnMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          {/* Backdrop */}
          <button
            type="button"
            aria-label="Close drawer"
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm cursor-default"
          />

          {/* Drawer content */}
          <aside className="relative z-10 h-full shadow-2xl animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
