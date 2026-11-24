import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  clearPlayerStrategyParams,
  useDashboardFilters,
} from '../use-dashboard-filters';

describe('clearPlayerStrategyParams', () => {
  it('clears from/to while preserving bidirectional=true and non-connection params without mutating input', () => {
    const input: Record<string, Record<string, unknown>> = {
      'pass-connection': {
        connection: { from: [10], to: [20, 21], bidirectional: true },
      },
      'targeted-pass': { length: 'long', zone: 'box' },
    };

    const result = clearPlayerStrategyParams(input);

    expect(result).toEqual({
      'pass-connection': {
        connection: { from: [], to: [], bidirectional: true },
      },
      'targeted-pass': { length: 'long', zone: 'box' },
    });
    expect(result).not.toBe(input);
    expect(input['pass-connection']).toEqual({
      connection: { from: [10], to: [20, 21], bidirectional: true },
    });
  });

  it('clears from/to while preserving bidirectional=false', () => {
    const input: Record<string, Record<string, unknown>> = {
      'pass-connection': {
        connection: { from: [10], to: [20], bidirectional: false },
      },
    };

    const result = clearPlayerStrategyParams(input);

    expect(result).toEqual({
      'pass-connection': {
        connection: { from: [], to: [], bidirectional: false },
      },
    });
  });
});

describe('useDashboardFilters', () => {
  it('clears player-connection from/to on handleTeamChange while preserving bidirectional and non-connection params', () => {
    const { result } = renderHook(() => useDashboardFilters());

    act(() => {
      result.current.handleStrategyParamChange(
        'pass-connection',
        'connection',
        {
          from: [10],
          to: [20],
          bidirectional: true,
        },
      );
      result.current.handleStrategyParamChange(
        'targeted-pass',
        'length',
        'long',
      );
    });

    act(() => {
      result.current.handleTeamChange('200');
    });

    expect(result.current.filters.selectedTeam).toBe('200');
    expect(result.current.filters.selectedPlayers.size).toBe(0);
    expect(result.current.filters.activeStrategyParams).toEqual({
      'pass-connection': {
        connection: { from: [], to: [], bidirectional: true },
      },
      'targeted-pass': { length: 'long' },
    });
  });
});
