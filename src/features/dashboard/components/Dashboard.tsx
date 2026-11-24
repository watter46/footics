'use client';

import { useCallback, useState } from 'react';
import { EventPitchSection, EventTimeline } from '@/features/analysis';
import { DataManagementMenu } from '@/features/management';
import { MemoOverlayModal, useMemoOverlayStore } from '@/features/memo-overlay';
import { Sidebar } from '@/features/sidebar';
import { countActiveFilters } from '@/services/event-filter';
import { useDashboard } from '../hooks/use-dashboard';
import {
  CacheRecoveryView,
  DashboardLoadingView,
  KpiCards,
  TeamSummaryHeader,
} from '../widgets';

export default function Dashboard({ matchId }: { matchId: string }) {
  const d = useDashboard(matchId);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const reset = useMemoOverlayStore((state) => state.reset);
  const setModalOpen = useMemoOverlayStore((state) => state.setModalOpen);

  const handleAddEvent = useCallback(() => {
    reset('EVENT');
    setModalOpen(true);
  }, [reset, setModalOpen]);

  const handleEditMatchMemo = useCallback(() => {
    reset('MATCH');
    setModalOpen(true);
  }, [reset, setModalOpen]);

  // Loading States
  if (
    d.status === 'idle' ||
    d.status === 'initializing' ||
    d.status === 'loading-data'
  ) {
    return <DashboardLoadingView status={d.status} />;
  }

  // Error / Cache Missing State
  if (d.status === 'error' || (d.status === 'ready' && d.cacheMissing)) {
    return (
      <CacheRecoveryView
        metadata={d.metadata}
        error={d.error}
        cacheMissing={d.cacheMissing}
        isRestoring={d.isRestoring}
        restoreInputRef={d.restoreInputRef}
        onRestoreCache={d.handleRestoreCache}
      />
    );
  }

  if (!d.metadata) return null;

  const activeFilterCount = countActiveFilters(d.filters);
  const activeSelectedEventId =
    selectedEventId !== null &&
    d.events.some((e) => String(e.id) === selectedEventId)
      ? selectedEventId
      : null;

  return (
    <div className="flex h-screen w-full bg-[#0D0D0E] text-[#EDEDED] overflow-hidden font-sans">
      <Sidebar
        metadata={d.metadata}
        filters={d.filters}
        eventTypeCounts={d.eventTypeCounts}
        onTeamChange={d.handleTeamChange}
        onPlayerToggle={d.handlePlayerToggle}
        onPlayersClear={d.handlePlayersClear}
        onOutcomeChange={d.handleOutcomeChange}
        onStrategyToggle={d.handleStrategyToggle}
        onStrategyParamChange={d.handleStrategyParamChange}
        onTimelineSourceChange={d.handleTimelineSourceChange}
        onEventTypeToggle={d.handleEventTypeToggle}
        onEventTypesClear={d.handleEventTypesClear}
        onPeriodChange={d.handlePeriodChange}
        onMinuteRangeChange={d.handleMinuteRangeChange}
        onSearchQueryChange={d.handleSearchQueryChange}
        onResetFilters={d.handleResetFilters}
        isOpenOnMobile={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />
      <main className="flex-1 flex flex-col p-3 sm:p-6 pt-3 sm:pt-4 overflow-y-auto relative min-w-0 bg-[#0D0D0E]">
        <TeamSummaryHeader
          metadata={d.metadata}
          activeFilterCount={activeFilterCount}
          onOpenSidebar={() => setIsSidebarOpen(true)}
          onAddEvent={handleAddEvent}
          actionSlot={
            <DataManagementMenu
              matchId={matchId}
              onRefresh={d.handleRefreshCustomEvents}
            />
          }
        />

        <KpiCards
          events={d.events}
          totalCount={d.totalCount}
          metadata={d.metadata}
        />

        {d.appliedFilters.timelineSource !== 'custom' && (
          <EventPitchSection
            events={d.events}
            metadata={d.metadata}
            selectedTeam={d.appliedFilters.selectedTeam}
            selectedEventId={activeSelectedEventId}
            onSelectEvent={setSelectedEventId}
          />
        )}

        <EventTimeline
          events={d.events}
          totalCount={d.totalCount}
          isQuerying={d.isQuerying}
          metadata={d.metadata}
          activeStrategies={d.appliedFilters.activeStrategies}
          activeStrategyParams={d.appliedFilters.activeStrategyParams}
          selectedEventId={activeSelectedEventId}
          onSelectEvent={setSelectedEventId}
          onEditCustomEvent={d.handleEditCustomEvent}
          onDeleteCustomEvent={d.handleDeleteCustomEvent}
          onEditMatchMemo={handleEditMatchMemo}
        />

        <MemoOverlayModal matchId={matchId} />
      </main>
    </div>
  );
}
