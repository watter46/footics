import type { EventRow } from '@/types';
import {
  type EventStrategy,
  normalizePlayerConnectionParam,
} from '../event-strategy';

const matchDir = (
  passerId: number | null,
  receiverId: number | null,
  fromIds: number[],
  toIds: number[],
): boolean =>
  (fromIds.length === 0 || (passerId !== null && fromIds.includes(passerId))) &&
  (toIds.length === 0 || (receiverId !== null && toIds.includes(receiverId)));

export const PassConnectionStrategy: EventStrategy = {
  id: 'pass-connection',
  label: 'Pass Connection',
  description:
    'Filter completed passes by passer/receiver players and direction',
  color:
    'bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(8,145,178,0.5)]',
  params: [
    { id: 'connection', type: 'player-connection', label: 'Pass Connection' },
  ],
  predicate: (event: EventRow, params: Record<string, unknown>): boolean => {
    if (event.type_value !== 1 || event.outcome !== true) {
      return false;
    }

    const { from, to, bidirectional } = normalizePlayerConnectionParam(
      params.connection,
    );
    const p = event.player_id ?? null;
    const r = event.receiver_player_id ?? null;

    return bidirectional
      ? matchDir(p, r, from, to) || matchDir(p, r, to, from)
      : matchDir(p, r, from, to);
  },
};
