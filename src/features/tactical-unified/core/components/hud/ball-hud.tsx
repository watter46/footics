'use client';

import type React from 'react';
import { selectDomainActiveSlide } from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
} from '@/features/tactical-unified/stores/tactical-store-provider';

export function BallHud(): React.ReactElement | null {
  const activePhaseId = useSessionStore((s) => s.activePhaseId);
  const activeSlideId = useSessionStore((s) => s.activeSlideId);
  const activeSlide = useDocumentStore((s) =>
    selectDomainActiveSlide(s.project, activePhaseId, activeSlideId),
  );
  const dispatchSlide = useDocumentStore((s) => s.dispatchSlide);

  const scale = activeSlide?.ball?.sizeScale ?? 1.0;
  const isLofted = activeSlide?.ball?.trajectory?.lofted === true;

  return (
    <div className="flex items-center gap-1.5 px-1">
      <span className="text-[11px] text-white/70 select-none">サイズ</span>
      <input
        type="range"
        min="0.5"
        max="2.0"
        step="0.1"
        value={scale}
        onChange={(e) => {
          const next = Number.parseFloat(e.target.value);
          if (!Number.isNaN(next) && activePhaseId && activeSlideId) {
            dispatchSlide(activePhaseId, activeSlideId, {
              type: 'UPDATE_BALL',
              patch: { sizeScale: next },
            });
          }
        }}
        aria-label="ボールサイズ"
        className="w-16 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-blue-500"
      />
      <span className="text-[11px] font-mono text-white/90 min-w-[28px] text-right">
        {scale.toFixed(1)}x
      </span>
      <div className="h-3.5 w-px bg-white/15 mx-0.5" />
      <button
        type="button"
        aria-pressed={isLofted}
        aria-label="浮き球パス"
        onClick={() => {
          if (!activePhaseId || !activeSlideId) return;
          dispatchSlide(activePhaseId, activeSlideId, {
            type: 'UPDATE_BALL',
            patch: {
              trajectory: {
                ...(activeSlide?.ball?.trajectory ?? { type: 'straight' }),
                lofted: !isLofted,
              },
            },
          });
        }}
        className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
          isLofted
            ? 'bg-amber-500/30 text-amber-200 ring-1 ring-amber-400/50'
            : 'bg-white/10 text-white/70 hover:bg-white/15 hover:text-white'
        }`}
      >
        {isLofted ? '浮き球' : 'グラウンダー'}
      </button>
    </div>
  );
}
