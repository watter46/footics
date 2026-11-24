import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Match } from '@/types';
import { PlayerMultiSelectPopover } from '../player-multi-select-popover';

const mockTeams: Match['teams'] = {
  home: {
    teamId: 100,
    name: 'Arsenal',
    players: [
      { playerId: 10, name: 'Saka', position: 'RW', isFirstEleven: true },
      { playerId: 11, name: 'Raya', position: 'GK', isFirstEleven: true },
      { playerId: 12, name: 'Rice', position: 'CM', isFirstEleven: true },
    ],
  },
  away: {
    teamId: 200,
    name: 'Chelsea',
    players: [
      { playerId: 20, name: 'Palmer', position: 'AM', isFirstEleven: true },
      { playerId: 21, name: 'James', position: 'RB', isFirstEleven: true },
    ],
  },
};

describe('PlayerMultiSelectPopover', () => {
  it('shows All Players and hides Clear when empty, and opens popover with position-sorted players', () => {
    const onChange = vi.fn();
    render(
      <PlayerMultiSelectPopover
        label="From (Passer)"
        selectedPlayerIds={[]}
        teamOptions={[mockTeams.home]}
        allTeams={mockTeams}
        onChange={onChange}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'From (Passer)' });
    expect(trigger).toHaveTextContent('All Players');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();

    fireEvent.click(trigger);

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.map((el) => el.textContent)).toEqual([
      'Raya',
      'Saka',
      'Rice',
    ]);
  });

  it('filters players by search input and toggles multiple players without closing popover', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PlayerMultiSelectPopover
        label="From (Passer)"
        selectedPlayerIds={[]}
        teamOptions={[mockTeams.home, mockTeams.away]}
        allTeams={mockTeams}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'From (Passer)' }));

    const searchInput = screen.getByLabelText('Search From (Passer)');
    fireEvent.change(searchInput, { target: { value: 'sa' } });

    const filtered = screen.getAllByRole('checkbox');
    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toHaveTextContent('Saka');

    fireEvent.click(filtered[0]);
    expect(onChange).toHaveBeenLastCalledWith([10]);
    // Popover stays open
    expect(screen.getByLabelText('Search From (Passer)')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: '' } });
    rerender(
      <PlayerMultiSelectPopover
        label="From (Passer)"
        selectedPlayerIds={[10]}
        teamOptions={[mockTeams.home, mockTeams.away]}
        allTeams={mockTeams}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: /Palmer/ }));
    expect(onChange).toHaveBeenLastCalledWith([10, 20]);
  });

  it('removes individual chip via Remove button and clears all via Clear button', () => {
    const onChange = vi.fn();
    render(
      <PlayerMultiSelectPopover
        label="From (Passer)"
        selectedPlayerIds={[10, 20]}
        teamOptions={[mockTeams.home, mockTeams.away]}
        allTeams={mockTeams}
        onChange={onChange}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'From (Passer)' }),
    ).toHaveTextContent('2 selected');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Saka' }));
    expect(onChange).toHaveBeenCalledWith([20]);

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('shows team headers only when multiple teams are provided', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PlayerMultiSelectPopover
        label="From (Passer)"
        selectedPlayerIds={[]}
        teamOptions={[mockTeams.home, mockTeams.away]}
        allTeams={mockTeams}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'From (Passer)' }));
    expect(screen.getByText('Arsenal')).toBeInTheDocument();
    expect(screen.getByText('Chelsea')).toBeInTheDocument();

    rerender(
      <PlayerMultiSelectPopover
        label="From (Passer)"
        selectedPlayerIds={[]}
        teamOptions={[mockTeams.home]}
        allTeams={mockTeams}
        onChange={onChange}
      />,
    );

    expect(screen.queryByText('Arsenal')).toBeNull();
    expect(screen.queryByText('Chelsea')).toBeNull();
  });
});
