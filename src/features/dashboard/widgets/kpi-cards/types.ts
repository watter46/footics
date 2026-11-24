import type { EventRow, Match } from '@/types';

export interface KpiCardsProps {
  events: EventRow[];
  totalCount: number;
  metadata: Match;
  className?: string;
}
