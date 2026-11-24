'use client';

import type { EventStrategy } from '@/registry/event-strategy';
import type { EventRow, Match } from '@/types';
import { TimelineRowCustom } from './TimelineRowCustom';
import { TimelineRowStandard } from './TimelineRowStandard';

export interface TimelineRowProps {
  event: EventRow;
  index: number;
  virtualRow: {
    size: number;
    start: number;
  };
  metadata: Match;
  activeStrategyList: EventStrategy[];
  activeStrategyParams: Record<string, Record<string, unknown>>;
  selectedEventId?: string | null;
  onSelect?: (eventId: string) => void;
  onEdit?: (event: EventRow) => void;
  onDelete?: (eventId: string) => void;
}

export function TimelineRow({
  event,
  index,
  virtualRow,
  metadata,
  activeStrategyList,
  activeStrategyParams,
  selectedEventId,
  onSelect,
  onEdit,
  onDelete,
}: TimelineRowProps) {
  const isHighlighted = selectedEventId === event.id.toString();

  if (event.source === 'custom') {
    return (
      <TimelineRowCustom
        event={event}
        index={index}
        virtualRow={virtualRow}
        matchId={metadata.id}
        isHighlighted={isHighlighted}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    );
  }

  return (
    <TimelineRowStandard
      event={event}
      index={index}
      virtualRow={virtualRow}
      metadata={metadata}
      activeStrategyList={activeStrategyList}
      activeStrategyParams={activeStrategyParams}
      isHighlighted={isHighlighted}
      onSelect={onSelect}
    />
  );
}
