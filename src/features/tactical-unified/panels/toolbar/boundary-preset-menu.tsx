'use client';

/**
 * boundary-preset-menu.tsx
 * Popover menu for selecting X (Twitter) optimized aspect ratios:
 *  - 📸 1 Image: 4:5 (1080×1350px / TL max height & dwell time)
 *  - 🖼️ 2 Carousel Images: 9:16 (1080×1920px / Full screen takeover)
 *  - 🎬 1 Video: 9:16 (1080×1920px / Vertical feed recommendation)
 *  - 🏟️ Full Pitch Overview: 16:9 (1200×675px / 22 players safe zone)
 *  - 🎯 Pitch Fit: Reset boundary to pitch lines
 */

import {
  Check,
  Columns2,
  Crop,
  Film,
  Image as ImageIcon,
  Maximize2,
  Monitor,
  Square,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import {
  selectDomainActiveBoundaryBox,
  selectDomainActivePhaseAspectRatio,
} from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import {
  type BoundaryBox,
  X_MEDIA_PRESETS,
} from '@/lib/types/tactical/pitch-config';
import type {
  AspectRatio,
  XMediaPresetKey,
} from '@/lib/types/tactical/primitives';

interface PresetItem {
  id: XMediaPresetKey | 'pitch_fit';
  name: string;
  badge: string;
  desc: string;
  icon: React.ElementType;
  iconColor: string;
}

const PRESET_ITEMS: PresetItem[] = [
  {
    id: 'single_image_4_5',
    name: '画像1枚 (4:5)',
    badge: '1080×1350',
    desc: 'TL最大高さ・Dwell Time最大化',
    icon: ImageIcon,
    iconColor: 'text-sky-400',
  },
  {
    id: 'square_1_1',
    name: '正方形 (1:1)',
    badge: '1080×1080',
    desc: 'スクエア・グリッド投稿最適化',
    icon: Square,
    iconColor: 'text-indigo-400',
  },
  {
    id: 'carousel_image_9_16',
    name: '画像2枚カルーセル (9:16)',
    badge: '1080×1920',
    desc: '横スワイプ・スマホ全画面ジャック',
    icon: Columns2,
    iconColor: 'text-purple-400',
  },
  {
    id: 'feed_video_9_16',
    name: '動画1本 (9:16)',
    badge: '1080×1920',
    desc: 'おすすめ全画面縦フィード',
    icon: Film,
    iconColor: 'text-emerald-400',
  },
  {
    id: 'pitch_overview_16_9',
    name: 'ピッチ全体横画像 (16:9)',
    badge: '1200×675',
    desc: '22人配置・ピッチ俯瞰の安全圏',
    icon: Monitor,
    iconColor: 'text-amber-400',
  },
];

function detectActivePreset(
  boundaryBox: BoundaryBox | undefined,
  _canvasAspect: AspectRatio,
): XMediaPresetKey | 'pitch_fit' | null {
  if (!boundaryBox?.enabled) return null;
  const stageAspect = 16 / 9;
  const currentAspect = (boundaryBox.width / boundaryBox.height) * stageAspect;

  for (const item of PRESET_ITEMS) {
    if (item.id === 'pitch_fit') continue;
    const targetAspect = X_MEDIA_PRESETS[item.id].numericRatio;
    if (Math.abs(currentAspect - targetAspect) < 0.05) {
      return item.id;
    }
  }
  return null;
}

export function BoundaryPresetMenu() {
  const [isOpen, setIsOpen] = useState(false);

  const dispatch = useDocumentStore((s) => s.dispatch);
  const activePhaseId = useSessionStore((s) => s.activePhaseId);
  const project = useDocumentStore((s) => s.project);

  const activeBoundaryBox = selectDomainActiveBoundaryBox(
    project,
    activePhaseId,
  );
  const activeAspect = selectDomainActivePhaseAspectRatio(
    project,
    activePhaseId,
  );
  const activePresetKey = detectActivePreset(activeBoundaryBox, activeAspect);

  const handleSelectPreset = useCallback(
    (presetKey: XMediaPresetKey | 'pitch_fit') => {
      dispatch({
        type: 'APPLY_X_MEDIA_PRESET',
        phaseId: activePhaseId,
        presetKey,
      });
      setIsOpen(false);
    },
    [dispatch, activePhaseId],
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return (
    <div className="relative flex items-center">
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              title="Xメディア最適化比率 (4:5 / 9:16 / 16:9)"
              aria-label="Xメディア最適化比率メニュー"
              className={[
                'p-2 rounded-lg transition-all cursor-pointer flex items-center gap-1',
                isOpen
                  ? 'bg-sky-600 text-white shadow-md shadow-sky-500/30 ring-1 ring-sky-400'
                  : 'text-white/60 hover:text-white hover:bg-white/10',
              ].join(' ')}
            >
              <Crop size={15} />
            </button>
          }
        />

        {isOpen && (
          <DropdownMenuContent
            side="top"
            align="end"
            sideOffset={10}
            role="dialog"
            aria-label="Xメディア最適化比率メニュー"
            className="w-76 p-2 rounded-xl bg-surface-l3 backdrop-blur-md border border-white/[0.08] shadow-2xl z-50 flex flex-col gap-1 text-white select-none"
          >
            {/* Menu Header */}
            <div className="px-2 py-1.5 border-b border-white/[0.08] flex items-center justify-between">
              <span className="font-semibold text-xs tracking-wide text-white/90">
                X メディア最適化比率
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-medium">
                チートシート準拠
              </span>
            </div>

            {/* Preset Options */}
            <div className="flex flex-col gap-0.5 mt-0.5">
              {PRESET_ITEMS.map(
                ({ id, name, badge, desc, icon: Icon, iconColor }) => {
                  const isActive = activePresetKey === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectPreset(id)}
                      className={[
                        'w-full flex items-start gap-2.5 px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer',
                        isActive
                          ? 'bg-white/15 text-white'
                          : 'text-white/80 hover:bg-white/10 hover:text-white',
                      ].join(' ')}
                    >
                      <div className="mt-0.5 shrink-0">
                        <Icon size={16} className={iconColor} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-white truncate">
                            {name}
                          </span>
                          <span className="text-[10px] text-white/50 font-mono">
                            {badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-white/50 truncate leading-tight mt-0.5">
                          {desc}
                        </p>
                      </div>
                      {isActive && (
                        <Check
                          size={14}
                          className="text-sky-400 shrink-0 mt-1"
                        />
                      )}
                    </button>
                  );
                },
              )}

              {/* Divider */}
              <div className="border-t border-white/[0.08] my-1" />

              {/* Pitch White Line Fit */}
              <button
                type="button"
                onClick={() => handleSelectPreset('pitch_fit')}
                className="w-full flex items-start gap-2.5 px-2 py-1.5 rounded-lg text-left text-white/80 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <div className="mt-0.5 shrink-0">
                  <Maximize2 size={16} className="text-blue-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-white truncate">
                      ピッチ白線フィット
                    </span>
                    <span className="text-[10px] text-white/50">リセット</span>
                  </div>
                  <p className="text-[11px] text-white/50 truncate leading-tight mt-0.5">
                    白線境界・ピッチ全体にリセット
                  </p>
                </div>
              </button>
            </div>
          </DropdownMenuContent>
        )}
      </DropdownMenu>
    </div>
  );
}
