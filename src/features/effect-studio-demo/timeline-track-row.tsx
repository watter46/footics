'use client';

import { useItem, useRow, useTimelineContext } from 'dnd-timeline';
import { useMemo } from 'react';
import { EFFECT_TYPE_LABELS } from './dummyData';
import type { DemoEffectItem } from './types';

function EffectTrackItem({
  effect,
  isSelected,
  onSelect,
  onDelete,
}: {
  effect: DemoEffectItem;
  isSelected: boolean;
  onSelect: (effectId: string) => void;
  onDelete: (effectId: string) => void;
}) {
  const span = useMemo(
    () => ({ start: effect.startSec * 1000, end: effect.endSec * 1000 }),
    [effect.startSec, effect.endSec],
  );
  const { setNodeRef, attributes, listeners, itemStyle, itemContentStyle } =
    useItem({ id: effect.id, span, resizeHandleWidth: 12 });
  const label = `${effect.targetLabel} / ${EFFECT_TYPE_LABELS[effect.type]}`;

  return (
    <div
      ref={setNodeRef}
      style={itemStyle}
      {...attributes}
      {...listeners}
      data-testid={`effect-bar-${effect.id}`}
      data-selected={isSelected ? 'true' : 'false'}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(effect.id);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(effect.id);
        }
      }}
      aria-label={`${effect.targetLabel} ${EFFECT_TYPE_LABELS[effect.type]} 区間`}
      title={`${label} (${effect.startSec.toFixed(1)}s–${effect.endSec.toFixed(1)}s)`}
      className="group h-6 cursor-grab active:cursor-grabbing"
    >
      <div
        style={itemContentStyle}
        className={`relative flex h-full items-center justify-between gap-1 rounded border px-2 text-[10px] select-none ${
          isSelected
            ? 'border-sky-400 bg-sky-500/40 text-sky-100'
            : 'border-slate-600 bg-slate-700/80 text-slate-200 hover:border-slate-500'
        }`}
      >
        <span
          data-resize-handle="start"
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0.5 left-0.5 w-1 rounded-full bg-slate-400/50 transition-colors group-hover:bg-sky-300/80"
        />
        <span className="truncate font-medium">{label}</span>
        {isSelected && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(effect.id);
            }}
            aria-label={`${label} を削除`}
            className="relative z-10 shrink-0 rounded px-1 py-0.5 text-[10px] leading-none text-sky-100 hover:bg-rose-500/30 hover:text-rose-200"
          >
            削除
          </button>
        )}
        <span
          data-resize-handle="end"
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0.5 right-0.5 w-1 rounded-full bg-slate-400/50 transition-colors group-hover:bg-sky-300/80"
        />
      </div>
    </div>
  );
}

export interface EffectTrackRowProps {
  effect: DemoEffectItem;
  isSelected: boolean;
  slideMarkersMs: number[];
  currentTimeMs: number;
  onSelect: (effectId: string) => void;
  onDelete: (effectId: string) => void;
}

export function EffectTrackRow({
  effect,
  isSelected,
  slideMarkersMs,
  currentTimeMs,
  onSelect,
  onDelete,
}: EffectTrackRowProps) {
  const { setNodeRef, rowWrapperStyle, rowStyle } = useRow({
    id: effect.id,
  });
  const { range } = useTimelineContext();
  const visibleSpan = Math.max(1, range.end - range.start);

  return (
    <div
      ref={setNodeRef}
      style={rowWrapperStyle}
      onClick={() => onSelect(effect.id)}
      className={`flex items-center border-b border-slate-800/70 last:border-b-0 ${
        isSelected ? 'bg-sky-500/10' : 'hover:bg-slate-900/40'
      }`}
    >
      <div
        style={rowStyle}
        className="relative h-8 w-full flex-1 overflow-hidden"
      >
        {slideMarkersMs.map((markerMs) => {
          const leftPct = ((markerMs - range.start) / visibleSpan) * 100;
          if (leftPct < 0 || leftPct > 100) return null;
          return (
            <div
              key={markerMs}
              style={{ left: `${leftPct}%` }}
              className="pointer-events-none absolute inset-y-0 w-px bg-slate-700/70"
            />
          );
        })}
        {currentTimeMs >= range.start && currentTimeMs <= range.end && (
          <div
            style={{
              left: `${((currentTimeMs - range.start) / visibleSpan) * 100}%`,
            }}
            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-rose-500"
          />
        )}
        <EffectTrackItem
          effect={effect}
          isSelected={isSelected}
          onSelect={onSelect}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
}
