'use client';

import { hasActiveEffect } from './effectUtils';
import type { DemoObject, DemoObjectKind } from './types';

export interface ObjectListPanelProps {
  objects: DemoObject[];
  selectedIds: string[];
  onSelect: (id: string, multi: boolean) => void;
}

const KIND_BADGE: Record<DemoObjectKind, { label: string; className: string }> =
  {
    ally: { label: '味方', className: 'bg-sky-500/20 text-sky-300' },
    enemy: { label: '敵', className: 'bg-rose-500/20 text-rose-300' },
    ball: { label: '球', className: 'bg-amber-500/20 text-amber-300' },
    arrow: { label: '矢印', className: 'bg-emerald-500/20 text-emerald-300' },
    zone: { label: '領域', className: 'bg-violet-500/20 text-violet-300' },
  };

export function ObjectListPanel({
  objects,
  selectedIds,
  onSelect,
}: ObjectListPanelProps) {
  const selectedSet = new Set(selectedIds);

  return (
    <aside
      aria-label="オブジェクト一覧"
      className="flex h-full w-[260px] shrink-0 flex-col border-r border-slate-800 bg-slate-900/90 text-slate-100"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
        <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
          オブジェクト一覧
        </h2>
        <span className="text-xs text-slate-400">{objects.length}件</span>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {objects.map((obj) => {
          const isSelected = selectedSet.has(obj.id);
          const effectActive = hasActiveEffect(obj.effect);
          const kindInfo = KIND_BADGE[obj.kind];

          return (
            <button
              key={obj.id}
              type="button"
              onClick={(e) =>
                onSelect(obj.id, e.ctrlKey || e.metaKey || e.shiftKey)
              }
              aria-pressed={isSelected}
              className={`flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-left text-xs transition-colors ${
                isSelected
                  ? 'border-sky-400 bg-sky-500/20 text-white'
                  : 'border-transparent bg-slate-800/50 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${kindInfo.className}`}
                >
                  {kindInfo.label}
                </span>
                <span className="truncate font-medium">{obj.label}</span>
              </div>

              {effectActive && (
                <span className="ml-2 shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  Effect
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="border-t border-slate-800 px-3 py-2 text-[11px] text-slate-400">
        Ctrl / Shift + クリックで複数選択
      </div>
    </aside>
  );
}
