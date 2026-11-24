import type { EventRow } from '@/types';
import type { EventStrategy } from '../event-strategy';

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export const PassConnectionStrategy: EventStrategy = {
  id: 'pass-connection',
  label: 'Pass Connection',
  description: 'Filter completed passes by passer and/or receiver player',
  color:
    'bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(8,145,178,0.5)]',
  params: [
    { id: 'passer', type: 'player', label: 'From (Passer)' },
    { id: 'receiver', type: 'player', label: 'To (Receiver)' },
  ],
  predicate: (event: EventRow, params: Record<string, unknown>): boolean => {
    if (event.type_value !== 1 || event.outcome !== true) {
      return false;
    }

    if (isFiniteNumber(params.passer) && event.player_id !== params.passer) {
      return false;
    }

    if (
      isFiniteNumber(params.receiver) &&
      event.receiver_player_id !== params.receiver
    ) {
      return false;
    }

    return true;
  },
};
