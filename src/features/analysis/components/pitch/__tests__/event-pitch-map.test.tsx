import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EventRow, Match } from '@/types';
import { EventDetailPanel } from '../event-detail-panel';
import { EventPitchMap } from '../event-pitch-map';
import { EventPitchSection } from '../event-pitch-section';

const mockMatch: Match = {
  id: 'match-1',
  date: '2026-01-01',
  score: '2-1',
  matchType: 'club',
  homeTeam: { id: 10, name: 'Arsenal' },
  awayTeam: { id: 20, name: 'Chelsea' },
  playerIdNameDictionary: {
    '101': 'Bukayo Saka',
    '102': 'Martin Odegaard',
  },
  teams: {
    home: { teamId: 10, name: 'Arsenal', players: [] },
    away: { teamId: 20, name: 'Chelsea', players: [] },
  },
};

function makeEvent(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'ev-1',
    match_id: 'match-1',
    event_id: 1,
    team_id: 10,
    player_id: 101,
    period: 1,
    minute: 12,
    second: 34,
    expanded_minute: 12,
    x: 40,
    y: 60,
    end_x: 70,
    end_y: 80,
    type_value: 1,
    type_name: 'Pass',
    outcome: true,
    is_touch: true,
    qualifiers: [{ type: { displayName: 'Longball', value: 1 } }],
    source: 'whoscored',
    receiver_player_id: 102,
    ...overrides,
  };
}

describe('EventPitchMap', () => {
  it('selects pass event on arrow click and clears selection on blank click', () => {
    const onSelectEvent = vi.fn();
    const passEvent = makeEvent({ id: 'pass-1' });

    render(
      <EventPitchMap
        events={[passEvent]}
        metadata={mockMatch}
        selectedTeam="all"
        selectedEventId={null}
        onSelectEvent={onSelectEvent}
      />,
    );

    const canvas = screen.getByRole('img', { name: 'Event Pitch Map' });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 600,
      height: 390,
      right: 600,
      bottom: 390,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // start of (x:40, y:60) on 600x390 pitch => (242, 158)
    fireEvent.click(canvas, { clientX: 242, clientY: 158 });
    expect(onSelectEvent).toHaveBeenCalledWith('pass-1');

    // blank area
    fireEvent.click(canvas, { clientX: 20, clientY: 20 });
    expect(onSelectEvent).toHaveBeenLastCalledWith(null);
  });

  it('toggles off selection when clicking already selected arrow', () => {
    const onSelectEvent = vi.fn();
    const passEvent = makeEvent({ id: 'pass-1' });

    render(
      <EventPitchMap
        events={[passEvent]}
        metadata={mockMatch}
        selectedTeam="all"
        selectedEventId="pass-1"
        onSelectEvent={onSelectEvent}
      />,
    );

    const canvas = screen.getByRole('img', { name: 'Event Pitch Map' });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 600,
      height: 390,
      right: 600,
      bottom: 390,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.click(canvas, { clientX: 242, clientY: 158 });
    expect(onSelectEvent).toHaveBeenCalledWith(null);
  });

  it('caps rendering at 300 events initially and expands to all 305 on button click', () => {
    const manyEvents = Array.from({ length: 305 }, (_, i) =>
      makeEvent({ id: `ev-${i + 1}`, event_id: i + 1 }),
    );

    render(
      <EventPitchMap
        events={manyEvents}
        metadata={mockMatch}
        selectedTeam="all"
        selectedEventId={null}
        onSelectEvent={vi.fn()}
      />,
    );

    const canvas = screen.getByRole('img', { name: 'Event Pitch Map' });
    expect(screen.getByText(/305件中 300件を表示中/)).toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-rendered-count', '300');

    fireEvent.click(screen.getByRole('button', { name: 'すべて表示' }));
    expect(canvas).toHaveAttribute('data-rendered-count', '305');
  });
});

describe('EventDetailPanel', () => {
  it('shows guide when event is null', () => {
    render(
      <EventDetailPanel
        event={null}
        metadata={mockMatch}
        onClearSelection={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        'ピッチ上のマーカーまたはタイムライン行をクリックすると詳細を表示します',
      ),
    ).toBeInTheDocument();
  });

  it('shows player, receiver, qualifiers, coordinates, and tactical board link when selected', () => {
    const event = makeEvent();

    render(
      <EventDetailPanel
        event={event}
        metadata={mockMatch}
        onClearSelection={vi.fn()}
      />,
    );

    expect(screen.getByText('Bukayo Saka')).toBeInTheDocument();
    expect(screen.getByText(/Martin Odegaard/)).toBeInTheDocument();
    expect(screen.getByText('Longball')).toBeInTheDocument();
    expect(screen.getByText(/\(40, 60\)/)).toBeInTheDocument();
    expect(screen.getByText(/\(70, 80\)/)).toBeInTheDocument();

    const link = screen.getByRole('link', { name: '戦術ボードで開く' });
    expect(link).toHaveAttribute('href', '/tactical?matchId=match-1&minute=12');
    expect(link).toHaveAttribute('target', '_blank');
  });
});

describe('EventPitchSection', () => {
  it('toggles pitch body visibility on collapse button click', () => {
    render(
      <EventPitchSection
        events={[makeEvent()]}
        metadata={mockMatch}
        selectedTeam="all"
        selectedEventId={null}
        onSelectEvent={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('img', { name: 'Event Pitch Map' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '折りたたむ' }));
    expect(
      screen.queryByRole('img', { name: 'Event Pitch Map' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '展開する' }));
    expect(
      screen.getByRole('img', { name: 'Event Pitch Map' }),
    ).toBeInTheDocument();
  });
});
