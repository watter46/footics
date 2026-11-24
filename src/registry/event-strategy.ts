import type { EventRow } from '@/types';

export interface PlayerConnectionParam {
  from: number[];
  to: number[];
  bidirectional: boolean;
}

export interface StrategyParameter {
  id: string;
  type: 'player-connection' | 'length' | 'zone';
  label: string;
  required?: boolean;
}

function normalizePlayerIds(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const uniqueIds = new Set<number>();
  for (const item of value) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      uniqueIds.add(item);
    }
  }
  return Array.from(uniqueIds);
}

export function normalizePlayerConnectionParam(
  value: unknown,
): PlayerConnectionParam {
  if (typeof value !== 'object' || value === null) {
    return { from: [], to: [], bidirectional: false };
  }
  const record = value as Record<string, unknown>;
  return {
    from: normalizePlayerIds(record.from),
    to: normalizePlayerIds(record.to),
    bidirectional: record.bidirectional === true,
  };
}

export interface EventStrategy {
  id: string;
  label: string;
  description: string;
  color: string;
  params?: StrategyParameter[];
  predicate: (event: EventRow, params: Record<string, any>) => boolean;
}
