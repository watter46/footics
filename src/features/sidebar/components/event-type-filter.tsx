'use client';

import { useState } from 'react';
import type { EventTypeCount } from '@/services/pass-receiver';

const INITIAL_VISIBLE_COUNT = 8;

export interface EventTypeFilterProps {
  eventTypeCounts: EventTypeCount[];
  selectedEventTypes: Set<string>;
  onToggle: (typeName: string) => void;
  onClear: () => void;
}

export function EventTypeFilter({
  eventTypeCounts,
  selectedEventTypes,
  onToggle,
  onClear,
}: EventTypeFilterProps) {
  const [showAll, setShowAll] = useState(false);

  if (eventTypeCounts.length === 0) {
    return null;
  }

  const hasMore = eventTypeCounts.length > INITIAL_VISIBLE_COUNT;
  const visibleItems =
    showAll || !hasMore
      ? eventTypeCounts
      : eventTypeCounts.filter(
          (item, index) =>
            index < INITIAL_VISIBLE_COUNT ||
            selectedEventTypes.has(item.typeName),
        );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
          Event Type
        </div>
        {selectedEventTypes.size > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-[11px] font-medium text-[#FF8100] hover:text-[#FFA033] transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {visibleItems.map((item) => {
          const isSelected = selectedEventTypes.has(item.typeName);
          return (
            <button
              key={item.typeName}
              type="button"
              onClick={() => onToggle(item.typeName)}
              aria-pressed={isSelected}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                isSelected
                  ? 'border-[#FF8100]/50 bg-[#FF8100]/15 text-[#FF8100]'
                  : 'border-white/[0.07] bg-[#18181B] text-[#EDEDED] hover:border-white/[0.15] hover:bg-white/[0.04]'
              }`}
            >
              <span>{item.typeName}</span>
              <span
                className={`text-[10px] tabular-nums ${
                  isSelected ? 'text-[#FF8100]/80' : 'text-[#71717A]'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {hasMore && (
        <button
          type="button"
          onClick={() => setShowAll((prev) => !prev)}
          className="text-[11px] font-medium text-[#71717A] hover:text-[#EDEDED] transition-colors"
        >
          {showAll ? 'Show less' : `Show all (${eventTypeCounts.length})`}
        </button>
      )}
    </div>
  );
}
