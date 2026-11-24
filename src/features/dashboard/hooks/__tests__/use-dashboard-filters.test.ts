import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  clearPlayerStrategyParams,
  useDashboardFilters,
} from '../use-dashboard-filters';

describe('clearPlayerStrategyParams', () => {
  it('removes player-type params while preserving non-player params and not mutating input', () => {
    const input: Record<string, Record<string, unknown>> = {
      'pass-connection': { passer: 10, receiver: 20 },
      'targeted-pass': { length: 'long', zone: 'box' },
    };

    const result = clearPlayerStrategyParams(input);

    expect(result).toEqual({
      'pass-connection': {},
      'targeted-pass': { length: 'long', zone: 'box' },
    });
    expect(result).not.toBe(input);
    expect(input['pass-connection']).toEqual({ passer: 10, receiver: 20 });
  });
});

describe('useDashboardFilters', () => {
  it('clears player strategy params on handleTeamChange while preserving non-player params', () => {
    const { result } = renderHook(() => useDashboardFilters());

    act(() => {
      result.current.handleStrategyParamChange('pass-connection', 'passer', 10);
      result.current.handleStrategyParamChange(
        'pass-connection',
        'receiver',
        20,
      );
      result.current.handleStrategyParamChange(
        'targeted-pass',
        'length',
        'long',
      );
    });

    act(() => {
      result.current.handleTeamChange('1');
    });

    expect(result.current.filters.selectedTeam).toBe('1');
    expect(result.current.filters.selectedPlayers.size).toBe(0);
    expect(result.current.filters.activeStrategyParams).toEqual({
      'pass-connection': {},
      'targeted-pass': { length: 'long' },
    });
  });
});
