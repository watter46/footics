import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StrategyParameter } from '@/registry/event-strategy';
import type { Match } from '@/types';
import { StrategyFilter } from '../StrategyFilter';
import {
  resolvePlayerParamTeams,
  StrategyPlayerParams,
} from '../strategy-player-params';

const mockTeams: Match['teams'] = {
  home: {
    teamId: 1,
    name: 'Home FC',
    players: [
      {
        playerId: 10,
        name: 'Home Player A',
        position: 'MF',
        isFirstEleven: true,
      },
      {
        playerId: 11,
        name: 'Home Player B',
        position: 'FW',
        isFirstEleven: true,
      },
    ],
  },
  away: {
    teamId: 2,
    name: 'Away United',
    players: [
      {
        playerId: 20,
        name: 'Away Player X',
        position: 'MF',
        isFirstEleven: true,
      },
      {
        playerId: 21,
        name: 'Away Player Y',
        position: 'FW',
        isFirstEleven: true,
      },
    ],
  },
};

const playerParams: StrategyParameter[] = [
  { id: 'passer', type: 'player', label: 'From (Passer)' },
  { id: 'receiver', type: 'player', label: 'To (Receiver)' },
];

describe('resolvePlayerParamTeams', () => {
  it('returns [home, away] when selectedTeam is all and no other player is selected', () => {
    const result = resolvePlayerParamTeams(mockTeams, 'all', []);
    expect(result).toEqual([mockTeams.home, mockTeams.away]);
  });

  it('returns [home] when selectedTeam is all and a home player is selected in the other param', () => {
    const result = resolvePlayerParamTeams(mockTeams, 'all', [10]);
    expect(result).toEqual([mockTeams.home]);
  });

  it('returns [away] when selectedTeam is away teamId', () => {
    const result = resolvePlayerParamTeams(mockTeams, '2', []);
    expect(result).toEqual([mockTeams.away]);
  });
});

describe('StrategyPlayerParams', () => {
  it('disables Swap button when both params are unselected and passes numeric id or null on change', () => {
    const onParamChange = vi.fn();

    render(
      <StrategyPlayerParams
        strategyId="pass-connection"
        params={playerParams}
        strategyParams={{}}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={onParamChange}
      />,
    );

    const swapButton = screen.getByRole('button', {
      name: 'Swap passer and receiver',
    }) as HTMLButtonElement;
    expect(swapButton.disabled).toBe(true);

    const passerSelect = screen.getByLabelText('From (Passer)');
    fireEvent.change(passerSelect, { target: { value: '10' } });
    expect(onParamChange).toHaveBeenCalledWith('pass-connection', 'passer', 10);

    fireEvent.change(passerSelect, { target: { value: '' } });
    expect(onParamChange).toHaveBeenCalledWith(
      'pass-connection',
      'passer',
      null,
    );
  });

  it('restricts the other select options to home players when a home player is selected', () => {
    render(
      <StrategyPlayerParams
        strategyId="pass-connection"
        params={playerParams}
        strategyParams={{ passer: 10 }}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={vi.fn()}
      />,
    );

    const receiverSelect = screen.getByLabelText('To (Receiver)');
    expect(
      within(receiverSelect).getByRole('option', { name: 'Home Player A' }),
    ).toBeTruthy();
    expect(
      within(receiverSelect).getByRole('option', { name: 'Home Player B' }),
    ).toBeTruthy();
    expect(
      within(receiverSelect).queryByRole('option', { name: 'Away Player X' }),
    ).toBeNull();
  });

  it('swaps values including null when Swap button is clicked', () => {
    const onParamChange = vi.fn();

    render(
      <StrategyPlayerParams
        strategyId="pass-connection"
        params={playerParams}
        strategyParams={{ passer: 10 }}
        teams={mockTeams}
        selectedTeam="all"
        onParamChange={onParamChange}
      />,
    );

    const swapButton = screen.getByRole('button', {
      name: 'Swap passer and receiver',
    }) as HTMLButtonElement;
    expect(swapButton.disabled).toBe(false);

    fireEvent.click(swapButton);

    expect(onParamChange).toHaveBeenNthCalledWith(
      1,
      'pass-connection',
      'passer',
      null,
    );
    expect(onParamChange).toHaveBeenNthCalledWith(
      2,
      'pass-connection',
      'receiver',
      10,
    );
  });
});

describe('StrategyFilter integration', () => {
  it('renders Pass Connection controls and calls onStrategyParamChange when interacted', () => {
    const onStrategyParamChange = vi.fn();

    render(
      <StrategyFilter
        activeStrategies={new Set(['pass-connection'])}
        activeStrategyParams={{ 'pass-connection': { passer: 10 } }}
        teams={mockTeams}
        selectedTeam="all"
        onStrategyToggle={vi.fn()}
        onStrategyParamChange={onStrategyParamChange}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Pass Connection' }),
    ).toBeTruthy();

    const receiverSelect = screen.getByLabelText('To (Receiver)');
    fireEvent.change(receiverSelect, { target: { value: '11' } });
    expect(onStrategyParamChange).toHaveBeenCalledWith(
      'pass-connection',
      'receiver',
      11,
    );

    const swapButton = screen.getByRole('button', {
      name: 'Swap passer and receiver',
    });
    fireEvent.click(swapButton);
    expect(onStrategyParamChange).toHaveBeenCalledWith(
      'pass-connection',
      'passer',
      null,
    );
    expect(onStrategyParamChange).toHaveBeenCalledWith(
      'pass-connection',
      'receiver',
      10,
    );
  });
});
