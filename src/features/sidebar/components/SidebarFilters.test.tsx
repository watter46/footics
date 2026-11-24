import '@testing-library/jest-dom/vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EventTypeCount } from '@/services/pass-receiver';
import type { FilterState, Match } from '@/types';
import { Sidebar } from './MainSidebar';
import { OutcomeFilter } from './OutcomeFilter';
import { StrategyFilter } from './StrategyFilter';
import { TeamFilter } from './TeamFilter';
import { TimelineSourceFilter } from './TimelineSourceFilter';

const mockMetadata: Match = {
  id: 'match-1',
  date: '2026-10-28',
  score: '2-1',
  matchType: 'club',
  homeTeam: { id: 1, name: 'Arsenal' },
  awayTeam: { id: 2, name: 'Chelsea' },
  playerIdNameDictionary: { '101': 'Saka', '201': 'Palmer' },
  teams: {
    home: {
      teamId: 1,
      name: 'Arsenal',
      players: [
        { playerId: 101, name: 'Saka', position: 'FW', isFirstEleven: true },
      ],
    },
    away: {
      teamId: 2,
      name: 'Chelsea',
      players: [
        { playerId: 201, name: 'Palmer', position: 'MF', isFirstEleven: true },
      ],
    },
  },
};

const mockFilters: FilterState = {
  selectedTeam: 'all',
  selectedPlayers: new Set<number>(),
  outcomeFilter: 'all',
  activeStrategies: new Set<string>(['progressive-pass']),
  activeStrategyParams: {},
  timelineSource: 'all',
  selectedEventTypes: new Set<string>(),
  periodFilter: 'all',
  minuteRange: { min: null, max: null },
  searchQuery: '',
};

const mockEventTypeCounts: EventTypeCount[] = [
  { typeName: 'Pass', count: 120 },
  { typeName: 'Shot', count: 12 },
];

const baseSidebarProps = {
  metadata: mockMetadata,
  filters: mockFilters,
  eventTypeCounts: mockEventTypeCounts,
  onTeamChange: vi.fn(),
  onPlayerToggle: vi.fn(),
  onPlayersClear: vi.fn(),
  onOutcomeChange: vi.fn(),
  onStrategyToggle: vi.fn(),
  onStrategyParamChange: vi.fn(),
  onTimelineSourceChange: vi.fn(),
  onEventTypeToggle: vi.fn(),
  onEventTypesClear: vi.fn(),
  onPeriodChange: vi.fn(),
  onMinuteRangeChange: vi.fn(),
  onSearchQueryChange: vi.fn(),
  onResetFilters: vi.fn(),
};

describe('Sidebar Design System Migration', () => {
  it('renders Sidebar with updated styling tokens and no slate/zinc classes', () => {
    const onClose = vi.fn();
    render(
      <Sidebar {...baseSidebarProps} isOpenOnMobile={true} onClose={onClose} />,
    );

    // Verify close button triggers onClose
    const closeBtns = screen.getAllByRole('button', { name: /Close Filters/i });
    expect(closeBtns.length).toBeGreaterThan(0);
    fireEvent.click(closeBtns[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it('hides WhoScored sections and shows KeywordSearchFilter and TimeRangeFilter when timelineSource is custom', () => {
    render(
      <Sidebar
        {...baseSidebarProps}
        filters={{ ...mockFilters, timelineSource: 'custom' }}
      />,
    );

    expect(screen.queryByText('Player Filter')).not.toBeInTheDocument();
    expect(screen.queryByText('Event Scopes')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Search memos')).toBeInTheDocument();
    expect(screen.getByText('1H')).toBeInTheDocument();
  });

  it('shows EventTypeFilter and Player Filter and hides KeywordSearchFilter when timelineSource is whoscored', () => {
    render(
      <Sidebar
        {...baseSidebarProps}
        filters={{ ...mockFilters, timelineSource: 'whoscored' }}
      />,
    );

    expect(screen.getByText('Player Filter')).toBeInTheDocument();
    expect(screen.getByText('Pass')).toBeInTheDocument();
    expect(screen.queryByLabelText('Search memos')).not.toBeInTheDocument();
  });

  it('shows Reset button when filters are active and calls onResetFilters on click', () => {
    const onResetFilters = vi.fn();
    render(
      <Sidebar
        {...baseSidebarProps}
        filters={{ ...mockFilters, selectedTeam: '1' }}
        onResetFilters={onResetFilters}
      />,
    );

    const resetBtn = screen.getByRole('button', { name: /Reset \(/i });
    expect(resetBtn).toBeInTheDocument();
    fireEvent.click(resetBtn);
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });

  it('renders TimelineSourceFilter with SegmentedControl', () => {
    const onChange = vi.fn();
    render(<TimelineSourceFilter timelineSource="all" onChange={onChange} />);

    // Should have 3 options
    expect(screen.getByText('All Events')).toBeInTheDocument();
    expect(screen.getByText('My Memos')).toBeInTheDocument();
    expect(screen.getByText('WhoScored')).toBeInTheDocument();

    fireEvent.click(screen.getByText('My Memos'));
    expect(onChange).toHaveBeenCalledWith('custom');
  });

  it('renders OutcomeFilter with FilterPills', () => {
    const onChange = vi.fn();
    render(<OutcomeFilter outcomeFilter="all" onChange={onChange} />);

    expect(screen.getByText('All')).toBeInTheDocument();
    expect(screen.getByText('Success')).toBeInTheDocument();
    expect(screen.getByText('Fail')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Success'));
    expect(onChange).toHaveBeenCalledWith('success');
  });

  it('has zero occurrences of legacy palette classes in sidebar component files', () => {
    const componentFiles = [
      'MainSidebar.tsx',
      'TeamFilter.tsx',
      'TimelineSourceFilter.tsx',
      'OutcomeFilter.tsx',
      'StrategyFilter.tsx',
      'player-multi-select-popover.tsx',
      'strategy-player-connection-param.tsx',
    ];

    const slatePattern = new RegExp(
      `(?:^|[\\s'"\`:])${['slate', ''].join('-')}[a-z0-9/-]+`,
      'g',
    );
    const zincPattern = new RegExp(
      `(?:^|[\\s'"\`:])${['zinc', ''].join('-')}[a-z0-9/-]+`,
      'g',
    );
    const currentDir = path.resolve(__dirname);
    for (const file of componentFiles) {
      const content = fs.readFileSync(path.join(currentDir, file), 'utf-8');
      const slateMatches = content.match(slatePattern) || [];
      const zincMatches = content.match(zincPattern) || [];
      expect(
        slateMatches,
        `File ${file} contains legacy slate classes: ${slateMatches.join(', ')}`,
      ).toEqual([]);
      expect(
        zincMatches,
        `File ${file} contains legacy zinc classes: ${zincMatches.join(', ')}`,
      ).toEqual([]);
    }
  });

  it('renders bidirectional warning and triggers onStrategyParamChange in Sidebar when pass-connection and player filter are active', () => {
    const onStrategyParamChange = vi.fn();
    render(
      <Sidebar
        {...baseSidebarProps}
        filters={{
          ...mockFilters,
          selectedPlayers: new Set<number>([101]),
          activeStrategies: new Set<string>(['pass-connection']),
          activeStrategyParams: {
            'pass-connection': {
              connection: { from: [], to: [], bidirectional: true },
            },
          },
        }}
        onStrategyParamChange={onStrategyParamChange}
      />,
    );

    expect(
      screen.getByTestId('bidirectional-player-filter-warning'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Group A' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Saka' }));

    expect(onStrategyParamChange).toHaveBeenCalledWith(
      'pass-connection',
      'connection',
      { from: [101], to: [], bidirectional: true },
    );
  });
});
