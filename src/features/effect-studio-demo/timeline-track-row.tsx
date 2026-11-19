'use client';

import { useItem, useRow, useTimelineContext } from 'dnd-timeline';
import { useMemo } from 'react';
import { EFFECT_TYPE_LABELS } from './dummyData';
import type { DemoEffectItem } from './types';

function EffectTrackItem({
  effect,
  isSelected,
  onSelect,
}: {
  effect: DemoEffectItem;
  isSelected: boolean;
  onSelect: (effectId: string) => void;
}) {
  const span = useMemo(
    () => ({ start: effect.startSec * 1000, end: effect.endSec * 1000 }),
    [effect.startSec, effect.endSec],
  );
  const { setNodeRef, attributes, listeners, itemStyle, itemContentStyle } =
    useItem({ id: effect.id, span });
  const durationSec = Math.max(0, effect.endSec - effect.startSec);

  return (
    <div
      ref={setNodeRef}
      style={itemStyle}
      {...attributes}
      {...listeners}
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
      className="h-6 cursor-grab active:cursor-grabbing"
    >
      <div
        style={itemContentStyle}
        className={`flex h-full items-center justify-between rounded border px-1.5 text-[10px] select-none ${
          isSelected
            ? 'border-sky-400 bg-sky-500/40 text-sky-100'
            : 'border-slate-600 bg-slate-700/80 text-slate-200 hover:border-slate-500'
        }`}
      >
        <span className="truncate font-mono">
          {effect.startSec.toFixed(1)}s–{effect.endSec.toFixed(1)}s (
          {durationSec.toFixed(1)}s)
        </span>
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
  const { setNodeRef, rowWrapperStyle, rowStyle, rowSidebarStyle } = useRow({
    id: effect.id,
  });
  const { range } = useTimelineContext();
  const visibleSpan = Math.max(1, range.end - range.start);
  const label = `${effect.targetLabel} / ${EFFECT_TYPE_LABELS[effect.type]}`;

  return (
    <div
      ref={setNodeRef}
      style={rowWrapperStyle}
      onClick={() => onSelect(effect.id)}
      className={`flex items-center border-b border-slate-800/70 last:border-b-0 ${
        isSelected ? 'bg-sky-500/10' : 'hover:bg-slate-900/60'
      }`}
    >
      <div
        style={rowSidebarStyle}
        className="flex shrink-0 items-center justify-between gap-1.5 px-2 py-1.5"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(effect.id);
          }}
          aria-pressed={isSelected}
          title={label}
          className={`min-w-0 flex-1 truncate rounded px-1.5 py-0.5 text-left text-xs transition-colors ${
            isSelected
              ? 'bg-sky-500/20 font-semibold text-sky-300'
              : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          {label}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(effect.id);
          }}
          aria-label={`${label} を削除`}
          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
        >
          削除
        </button>
      </div>
      <div
        style={rowStyle}
        className="relative h-8 flex-1 overflow-hidden bg-slate-900/70"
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
        />
      </div>
    </div>
  );
}
