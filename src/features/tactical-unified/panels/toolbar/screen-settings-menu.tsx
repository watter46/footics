'use client';

import {
  Check,
  ChevronDown,
  Crop,
  RectangleHorizontal,
  RectangleVertical,
  Square,
} from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { selectDomainActiveBoundaryBox } from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import {
  type BoundaryBox,
  createXBoundaryBox,
} from '@/lib/types/tactical/pitch-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';

const STAGE_ASPECT_RATIO = 16 / 9;
const RATIO_MATCH_TOLERANCE = 0.05;

const BOUNDARY_PRESETS: Array<{
  ratio: AspectRatio;
  label: string;
  numericRatio: number;
  icon: React.ElementType;
}> = [
  { ratio: '4:5', label: '4:5', numericRatio: 4 / 5, icon: RectangleVertical },
  {
    ratio: '16:9',
    label: '16:9',
    numericRatio: 16 / 9,
    icon: RectangleHorizontal,
  },
  {
    ratio: '9:16',
    label: '9:16',
    numericRatio: 9 / 16,
    icon: RectangleVertical,
  },
  { ratio: '1:1', label: '1:1', numericRatio: 1, icon: Square },
];

const BACKGROUND_OPTIONS: Array<{
  type: 'cinematic' | 'dark';
  label: string;
}> = [
  { type: 'cinematic', label: 'ダークシネマティック' },
  { type: 'dark', label: '単色ダーク' },
];

export function detectBoundaryPresetRatio(
  boundaryBox: BoundaryBox | undefined,
): AspectRatio | 'custom' | null {
  if (!boundaryBox?.enabled || boundaryBox.visible === false) {
    return null;
  }
  if (boundaryBox.height <= 0) {
    return 'custom';
  }
  const currentAspect =
    (boundaryBox.width / boundaryBox.height) * STAGE_ASPECT_RATIO;

  for (const preset of BOUNDARY_PRESETS) {
    if (Math.abs(currentAspect - preset.numericRatio) < RATIO_MATCH_TOLERANCE) {
      return preset.ratio;
    }
  }
  return 'custom';
}

export function ScreenSettingsMenu(): React.ReactElement {
  const [isOpen, setIsOpen] = useState(false);

  const activePhaseId = useSessionStore((s) => s.activePhaseId);
  const project = useDocumentStore((s) => s.project);
  const dispatch = useDocumentStore((s) => s.dispatch);

  const boundaryBox = selectDomainActiveBoundaryBox(project, activePhaseId);
  const detectedRatio = detectBoundaryPresetRatio(boundaryBox);
  const isBoundaryVisible =
    Boolean(boundaryBox?.enabled) && boundaryBox?.visible !== false;
  const backgroundType = project.screenBackground?.type ?? 'cinematic';

  const triggerLabel =
    detectedRatio === null
      ? 'OFF'
      : detectedRatio === 'custom'
        ? 'Custom'
        : detectedRatio;

  const handleToggleBoundary = () => {
    const next = !isBoundaryVisible;
    const baseBox = boundaryBox ?? createXBoundaryBox('4:5');
    dispatch({
      type: 'UPDATE_PHASE',
      phaseId: activePhaseId,
      patch: {
        boundaryBox: {
          ...baseBox,
          enabled: next,
          visible: next,
        },
      },
    });
  };

  const handleSelectPreset = (ratio: AspectRatio) => {
    dispatch({
      type: 'UPDATE_PHASE',
      phaseId: activePhaseId,
      patch: {
        boundaryBox: {
          ...createXBoundaryBox(ratio),
          enabled: true,
          visible: true,
        },
      },
    });
  };

  const handleSelectBackground = (type: 'cinematic' | 'dark') => {
    dispatch({
      type: 'UPDATE_PROJECT_META',
      patch: {
        screenBackground: { type },
      },
    });
  };

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label="Screen設定"
            title="Screen設定（境界線・外周背景）"
            className="h-7 px-2 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-white/90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer data-[popup-open]:bg-white/[0.1] data-[popup-open]:border-white/[0.18]"
          >
            <Crop size={13} className="text-[#A1A1AA] shrink-0" />
            <span>{triggerLabel}</span>
            <ChevronDown size={12} className="text-[#71717A] shrink-0" />
          </button>
        }
      />

      <DropdownMenuContent align="center" sideOffset={6} className="w-56 p-1.5">
        <div className="flex items-center justify-between px-2 py-1.5">
          <span className="text-xs font-medium text-white/90">境界線表示</span>
          <button
            type="button"
            role="switch"
            aria-checked={isBoundaryVisible}
            aria-label="境界線表示"
            onClick={handleToggleBoundary}
            className={[
              'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer',
              isBoundaryVisible ? 'bg-[#FF8100]' : 'bg-white/[0.15]',
            ].join(' ')}
          >
            <span
              className={[
                'inline-block size-3.5 rounded-full bg-white transition-transform',
                isBoundaryVisible ? 'translate-x-4.5' : 'translate-x-1',
              ].join(' ')}
            />
          </button>
        </div>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuLabel>境界線比率</DropdownMenuLabel>
          <div className="grid grid-cols-2 gap-1 px-1 pb-1">
            {BOUNDARY_PRESETS.map(({ ratio, label, icon: Icon }) => {
              const isActive = detectedRatio === ratio;
              return (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => handleSelectPreset(ratio)}
                  className={[
                    'flex items-center justify-between px-2 py-1.5 rounded-[6px] text-xs font-mono transition-colors cursor-pointer',
                    isActive
                      ? 'bg-white/[0.12] text-white'
                      : 'text-white/80 hover:bg-white/[0.06] hover:text-white',
                  ].join(' ')}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Icon size={12} className="text-[#A1A1AA] shrink-0" />
                    <span>{label}</span>
                  </span>
                  {isActive && (
                    <Check size={12} className="text-[#FF8100] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuLabel>ピッチ外周背景</DropdownMenuLabel>
          <div className="flex flex-col gap-0.5 px-1 pb-0.5">
            {BACKGROUND_OPTIONS.map(({ type, label }) => {
              const isActive = backgroundType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleSelectBackground(type)}
                  className={[
                    'flex items-center justify-between px-2 py-1.5 rounded-[6px] text-xs transition-colors cursor-pointer text-left',
                    isActive
                      ? 'bg-white/[0.12] text-white'
                      : 'text-white/80 hover:bg-white/[0.06] hover:text-white',
                  ].join(' ')}
                >
                  <span>{label}</span>
                  {isActive && (
                    <Check size={12} className="text-[#FF8100] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
