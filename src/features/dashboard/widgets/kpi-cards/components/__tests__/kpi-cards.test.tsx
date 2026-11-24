import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { EventRow, Match } from '@/types';
import { computeEventKpis } from '../../lib/compute-event-kpis';
import { KpiCards } from '../kpi-cards';

function makeEvent(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: '1',
    match_id: 'match-1',
    event_id: 1,
    team_id: 10,
    player_id: 100,
    period: 1,
    minute: 10,
    second: 0,
    expanded_minute: 10,
    x: 50,
    y: 50,
    end_x: null,
    end_y: null,
    type_value: 1,
    type_name: 'Pass',
    outcome: true,
    is_touch: true,
    qualifiers: [],
    source: 'whoscored',
    ...overrides,
  };
}

const mockMatch: Match = {
  id: 'match-1',
  date: '2026-01-01',
  score: '1-0',
  matchType: 'club',
  homeTeam: { id: 10, name: 'Arsenal' },
  awayTeam: { id: 20, name: 'Chelsea' },
  playerIdNameDictionary: {},
  teams: {
    home: { teamId: 10, name: 'Arsenal', players: [] },
    away: { teamId: 20, name: 'Chelsea', players: [] },
  },
};

describe('computeEventKpis', () => {
  it('computes successRate, shotCount, goalCount, and team counts for whoscored events', () => {
    const events: EventRow[] = [
      makeEvent({
        id: '1',
        team_id: 10,
        outcome: true,
        is_shot: true,
        is_goal: true,
      }),
      makeEvent({
        id: '2',
        team_id: 10,
        outcome: true,
        is_shot: true,
        is_goal: false,
      }),
      makeEvent({ id: '3', team_id: 10, outcome: true }),
      makeEvent({ id: '4', team_id: 20, outcome: false }),
      makeEvent({ id: '5', team_id: 10, source: 'custom', outcome: false }),
    ];

    const result = computeEventKpis(events, 100, 10, 20);

    expect(result).toEqual({
      filteredCount: 5,
      totalCount: 100,
      successCount: 3,
      successRate: 75,
      homeCount: 3,
      awayCount: 1,
      shotCount: 2,
      goalCount: 1,
    });
  });

  it('returns successRate: null when there are 0 whoscored events', () => {
    const result = computeEventKpis([], 50, 10, 20);

    expect(result).toEqual({
      filteredCount: 0,
      totalCount: 50,
      successCount: 0,
      successRate: null,
      homeCount: 0,
      awayCount: 0,
      shotCount: 0,
      goalCount: 0,
    });
  });

  it('excludes custom events from successRate and team counts while including them in filteredCount', () => {
    const events: EventRow[] = [
      makeEvent({ id: '1', team_id: 10, outcome: true, source: 'whoscored' }),
      makeEvent({ id: '2', team_id: 20, outcome: false, source: 'whoscored' }),
      makeEvent({ id: '3', team_id: 10, outcome: true, source: 'custom' }),
    ];

    const result = computeEventKpis(events, 10, 10, 20);

    expect(result).toEqual({
      filteredCount: 3,
      totalCount: 10,
      successCount: 1,
      successRate: 50,
      homeCount: 1,
      awayCount: 1,
      shotCount: 0,
      goalCount: 0,
    });
  });
});

describe('KpiCards', () => {
  it('renders aggregated KPI values and team names', () => {
    const events: EventRow[] = [
      makeEvent({
        id: '1',
        team_id: 10,
        outcome: true,
        is_shot: true,
        is_goal: true,
      }),
      makeEvent({
        id: '2',
        team_id: 10,
        outcome: true,
        is_shot: true,
        is_goal: false,
      }),
      makeEvent({ id: '3', team_id: 10, outcome: true }),
      makeEvent({ id: '4', team_id: 20, outcome: false }),
    ];

    render(<KpiCards events={events} totalCount={200} metadata={mockMatch} />);

    expect(screen.getByText('Events')).toBeTruthy();
    expect(screen.getByText('/ 200')).toBeTruthy();
    expect(screen.getByText('75.0%')).toBeTruthy();
    expect(screen.getByText('Arsenal 3')).toBeTruthy();
    expect(screen.getByText('Chelsea 1')).toBeTruthy();
    expect(screen.getByText('(1 Goals)')).toBeTruthy();
  });

  it('renders "-" for Success Rate when events are empty', () => {
    render(<KpiCards events={[]} totalCount={0} metadata={mockMatch} />);

    expect(screen.getByText('-')).toBeTruthy();
  });
});
