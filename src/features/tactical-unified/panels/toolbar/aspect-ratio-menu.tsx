'use client';

import {
  Check,
  ChevronDown,
  RectangleHorizontal,
  RectangleVertical,
  Square,
} from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { selectDomainActivePhaseAspectRatio } from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import type { AspectRatio } from '@/lib/types/tactical/primitives';

interface AspectOption {
  value: AspectRatio;
  label: string;
  icon: React.ElementType;
}

const ASPECT_OPTIONS: AspectOption[] = [
  { value: '4:5', label: '4:5', icon: RectangleVertical },
  { value: '16:9', label: '16:9', icon: RectangleHorizontal },
  { value: '9:16', label: '9:16', icon: RectangleVertical },
  { value: '1:1', label: '1:1', icon: Square },
];

function getAspectIcon(ratio: AspectRatio): React.ElementType {
  if (ratio === '16:9') return RectangleHorizontal;
  if (ratio === '1:1') return Square;
  return RectangleVertical;
}

export function AspectRatioMenu(): React.ReactElement {
  const [isOpen, setIsOpen] = useState(false);

  const activePhaseId = useSessionStore((s) => s.activePhaseId);
  const aspectRatio = useDocumentStore((s) =>
    selectDomainActivePhaseAspectRatio(s.project, activePhaseId),
  );
  const dispatch = useDocumentStore((s) => s.dispatch);

  const CurrentIcon = getAspectIcon(aspectRatio);

  const handleSelect = (next: AspectRatio) => {
    dispatch({
      type: 'CHANGE_PHASE_ASPECT_RATIO',
      phaseId: activePhaseId,
      aspectRatio: next,
    });
    setIsOpen(false);
  };

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label="ピッチ比率"
            title="ピッチ比率"
            className="h-7 px-2 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-white/90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer data-[popup-open]:bg-white/[0.1] data-[popup-open]:border-white/[0.18]"
          >
            <CurrentIcon size={13} className="text-[#A1A1AA] shrink-0" />
            <span>{aspectRatio}</span>
            <ChevronDown size={12} className="text-[#71717A] shrink-0" />
          </button>
        }
      />

      <DropdownMenuContent align="center" sideOffset={6} className="w-32">
        {ASPECT_OPTIONS.map(({ value, label, icon: Icon }) => {
          const isActive = aspectRatio === value;
          return (
            <DropdownMenuItem
              key={value}
              onClick={() => handleSelect(value)}
              className="justify-between font-mono"
            >
              <span className="inline-flex items-center gap-2">
                <Icon size={13} className="text-[#A1A1AA] shrink-0" />
                <span>{label}</span>
              </span>
              {isActive && (
                <Check size={13} className="text-[#FF8100] shrink-0" />
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
