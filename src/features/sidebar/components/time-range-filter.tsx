'use client';

import {
  SegmentedControl,
  type SegmentOption,
} from '@/components/ui/segmented-control';
import type { MinuteRange, PeriodFilter } from '@/types';

type PeriodOptionId = 'all' | '1' | '2';

const PERIOD_OPTIONS: SegmentOption<PeriodOptionId>[] = [
  { id: 'all', label: 'All' },
  { id: '1', label: '1H' },
  { id: '2', label: '2H' },
];

export interface TimeRangeFilterProps {
  periodFilter: PeriodFilter;
  minuteRange: MinuteRange;
  onPeriodChange: (period: PeriodFilter) => void;
  onMinuteRangeChange: (range: MinuteRange) => void;
}

function parseMinuteInput(raw: string): number | null {
  if (raw.trim() === '') return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.floor(parsed));
}

export function TimeRangeFilter({
  periodFilter,
  minuteRange,
  onPeriodChange,
  onMinuteRangeChange,
}: TimeRangeFilterProps) {
  const hasMinuteRange = minuteRange.min !== null || minuteRange.max !== null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
          Time Range
        </div>
        {hasMinuteRange && (
          <button
            type="button"
            onClick={() => onMinuteRangeChange({ min: null, max: null })}
            className="text-[11px] font-medium text-[#FF8100] hover:text-[#FFA033] transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      <SegmentedControl
        value={String(periodFilter) as PeriodOptionId}
        options={PERIOD_OPTIONS}
        onChange={(val) =>
          onPeriodChange(val === 'all' ? 'all' : (Number(val) as 1 | 2))
        }
      />

      <div className="flex items-center gap-2">
        <div className="flex-1">
          <input
            type="number"
            min={0}
            max={130}
            aria-label="Min minute"
            placeholder="Min"
            value={minuteRange.min ?? ''}
            onChange={(e) =>
              onMinuteRangeChange({
                min: parseMinuteInput(e.target.value),
                max: minuteRange.max,
              })
            }
            className="w-full rounded-md border border-white/[0.07] bg-[#18181B] px-2.5 py-1.5 text-xs text-[#EDEDED] placeholder:text-[#71717A] focus:border-[#FF8100]/50 focus:outline-none tabular-nums"
          />
        </div>
        <span className="text-xs text-[#71717A]">-</span>
        <div className="flex-1">
          <input
            type="number"
            min={0}
            max={130}
            aria-label="Max minute"
            placeholder="Max"
            value={minuteRange.max ?? ''}
            onChange={(e) =>
              onMinuteRangeChange({
                min: minuteRange.min,
                max: parseMinuteInput(e.target.value),
              })
            }
            className="w-full rounded-md border border-white/[0.07] bg-[#18181B] px-2.5 py-1.5 text-xs text-[#EDEDED] placeholder:text-[#71717A] focus:border-[#FF8100]/50 focus:outline-none tabular-nums"
          />
        </div>
      </div>
    </div>
  );
}
