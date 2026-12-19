'use client';

import { useMemo, useState } from 'react';
import type { EventRow, Match } from '@/types';
import { EventDetailPanel } from './event-detail-panel';
import { EventPitchMap } from './event-pitch-map';

export interface EventPitchSectionProps {
  events: EventRow[];
  metadata: Match;
  selectedTeam: string;
  selectedEventId: string | null;
  onSelectEvent: (eventId: string | null) => void;
}

export function EventPitchSection({
  events,
  metadata,
  selectedTeam,
  selectedEventId,
  onSelectEvent,
}: EventPitchSectionProps) {
  const [isOpen, setIsOpen] = useState(true);

  const selectedEvent = useMemo(
    () => events.find((e) => String(e.id) === selectedEventId) ?? null,
    [events, selectedEventId],
  );

  return (
    <section className="rounded-lg border border-slate-700 bg-slate-900/60 p-3 sm:p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-100">Pitch Map</h2>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
        >
          {isOpen ? '折りたたむ' : '展開する'}
        </button>
      </div>

      {isOpen && (
        <div className="mt-3 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)]">
          <EventPitchMap
            events={events}
            metadata={metadata}
            selectedTeam={selectedTeam}
            selectedEventId={selectedEventId}
            onSelectEvent={onSelectEvent}
          />
          <EventDetailPanel
            event={selectedEvent}
            metadata={metadata}
            onClearSelection={() => onSelectEvent(null)}
          />
        </div>
      )}
    </section>
  );
}
