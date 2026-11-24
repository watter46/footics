import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Match } from '@/types';
import {
  findPlayerTeamId,
  resolveConnectionTeams,
  StrategyPlayerConnectionParam,
} from '../strategy-player-connection-param';

const mockTeams = {
  home: {
    teamId: 100,
    name: 'Home FC',
    formation: '4-3-3',
    players: [
      {
        playerId: 10,
        name: 'Home Mid',
        shirtNo: 8,
        position: 'MC',
        isFirstEleven: true,
      },
      {
        playerId: 11,
        name: 'Home Fwd',
        shirtNo: 9,
        position: 'FW',
        isFirstEleven: true,
      },
    ],
  },
  away: {
    teamId: 200,
    name: 'Away FC',
    formation: '4-4-2',
    players: [
      {
        playerId: 20,
        name: 'Away Mid',
        shirtNo: 6,
        position: 'MC',
        isFirstEleven: true,
      },
    ],
  },
} as unknown as Match['teams'];

describe('findPlayerTeamId & resolveConnectionTeams', () => {
  it('resolves player team id and returns null for unknown player', () => {
    expect(findPlayerTeamId(mockTeams, 10)).toBe(100);
    expect(findPlayerTeamId(mockTeams, 20)).toBe(200);
    expect(findPlayerTeamId(mockTeams, 999)).toBeNull();
  });

  it('returns both teams when selectedTeam is all and no players selected', () => {
    expect(resolveConnectionTeams(mockTeams, 'all', [])).toEqual([
      mockTeams.home,
      mockTeams.away,
    ]);
  });

  it('narrows to home team when a home player is selected under selectedTeam=all', () => {
    expect(resolveConnectionTeams(mockTeams, 'all', [10])).toEqual([
      mockTeams.home,
    ]);
  });

  it('narrows to away team when selectedTeam is awayId', () => {
    expect(resolveConnectionTeams(mockTeams, '200', [])).toEqual([
      mockTeams.away,
    ]);
  });
});

describe('StrategyPlayerConnectionParam', () => {
  it('renders One-way labels and Swap button (disabled when empty, swaps on click when non-empty)', () => {
    const onParamChange = vi.fn();
    const { rerender } = render(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [], to: [], bidirectional: false }}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={onParamChange}
      />,
    );

    expect(screen.getByText('From (Passer)')).toBeInTheDocument();
    expect(screen.getByText('To (Receiver)')).toBeInTheDocument();
    const swapButton = screen.getByRole('button', { name: 'Swap From and To' });
    expect(swapButton).toBeDisabled();

    rerender(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [10], to: [11], bidirectional: false }}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={onParamChange}
      />,
    );

    const enabledSwap = screen.getByRole('button', {
      name: 'Swap From and To',
    });
    expect(enabledSwap).not.toBeDisabled();
    fireEvent.click(enabledSwap);

    expect(onParamChange).toHaveBeenCalledTimes(1);
    expect(onParamChange).toHaveBeenCalledWith(
      'pass-connection',
      'connection',
      {
        from: [11],
        to: [10],
        bidirectional: false,
      },
    );
  });

  it('switches to Both mode, updates labels to Group A / Group B, and hides Swap', () => {
    const onParamChange = vi.fn();
    const { rerender } = render(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [10], to: [], bidirectional: false }}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={onParamChange}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Both' }));
    expect(onParamChange).toHaveBeenCalledWith(
      'pass-connection',
      'connection',
      {
        from: [10],
        to: [],
        bidirectional: true,
      },
    );

    rerender(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [10], to: [], bidirectional: true }}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={onParamChange}
      />,
    );

    expect(screen.getByText('Group A')).toBeInTheDocument();
    expect(screen.getByText('Group B')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Swap From and To' }),
    ).not.toBeInTheDocument();
  });

  it('auto-narrows To (Receiver) popover options to home team when from has a home player', () => {
    render(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [10], to: [], bidirectional: false }}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'To (Receiver)' }));
    const popup = screen
      .getByRole('textbox', { name: 'Search To (Receiver)' })
      .closest('div')?.parentElement;
    expect(popup).not.toBeNull();
    if (popup) {
      expect(within(popup).getByText('Home Fwd')).toBeInTheDocument();
      expect(within(popup).queryByText('Away Mid')).not.toBeInTheDocument();
    }
  });

  it('shows warning icon only when hasActivePlayerFilter and bidirectional are both true', () => {
    const { rerender } = render(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [10], to: [11], bidirectional: true }}
        teams={mockTeams}
        selectedTeam="all"
        hasActivePlayerFilter={true}
        onParamChange={vi.fn()}
      />,
    );
    expect(
      screen.getByTestId('bidirectional-player-filter-warning'),
    ).toBeInTheDocument();

    rerender(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [10], to: [11], bidirectional: true }}
        teams={mockTeams}
        selectedTeam="all"
        hasActivePlayerFilter={false}
        onParamChange={vi.fn()}
      />,
    );
    expect(
      screen.queryByTestId('bidirectional-player-filter-warning'),
    ).not.toBeInTheDocument();

    rerender(
      <StrategyPlayerConnectionParam
        strategyId="pass-connection"
        paramId="connection"
        value={{ from: [10], to: [11], bidirectional: false }}
        teams={mockTeams}
        selectedTeam="all"
        hasActivePlayerFilter={true}
        onParamChange={vi.fn()}
      />,
    );
    expect(
      screen.queryByTestId('bidirectional-player-filter-warning'),
    ).not.toBeInTheDocument();
  });
});
