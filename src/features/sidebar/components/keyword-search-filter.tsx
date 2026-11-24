'use client';

import { Search, X } from 'lucide-react';

export interface KeywordSearchFilterProps {
  value: string;
  onChange: (query: string) => void;
  placeholder?: string;
}

export function KeywordSearchFilter({
  value,
  onChange,
  placeholder = 'Search memos...',
}: KeywordSearchFilterProps) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
        Keyword Search
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
        <input
          type="text"
          aria-label="Search memos"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-md border border-white/[0.07] bg-[#18181B] py-1.5 pl-8 pr-8 text-xs text-[#EDEDED] placeholder:text-[#71717A] focus:border-[#FF8100]/50 focus:outline-none"
        />
        {value.length > 0 && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onChange('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#71717A] hover:text-[#EDEDED] transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
