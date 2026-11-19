'use client';

import type { DemoEffectItem, DemoObject } from './types';

export interface EffectPreviewCanvasProps {
  objects: DemoObject[];
  activeEffects: DemoEffectItem[];
  currentTimeSec: number;
  selectedIds: string[];
  onSelect: (id: string, multi: boolean) => void;
}

export function EffectPreviewCanvas({
  objects,
  activeEffects,
  currentTimeSec,
  selectedIds,
  onSelect,
}: EffectPreviewCanvasProps) {
  const selectedSet = new Set(selectedIds);
  const effectsByTarget = new Map<string, DemoEffectItem[]>();
  for (const effect of activeEffects) {
    const list = effectsByTarget.get(effect.targetObjectId);
    if (list) list.push(effect);
    else effectsByTarget.set(effect.targetObjectId, [effect]);
  }

  return (
    <div className="@container flex h-full w-full items-center justify-center overflow-hidden bg-slate-950">
      <div
        role="region"
        aria-label="ピッチプレビュー"
        className="relative aspect-video w-[min(100%,calc(100cqh*16/9))] max-w-5xl overflow-hidden rounded-xl border border-slate-800 bg-black p-3 shadow-2xl"
      >
        <div className="relative h-full w-full overflow-hidden rounded-lg border border-emerald-700/60 bg-gradient-to-b from-emerald-900 to-emerald-950">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
            aria-hidden="true"
            fill="none"
            stroke="#ffffff"
            strokeWidth="0.4"
          >
            <rect x="4" y="6" width="92" height="88" />
            <line x1="50" y1="6" x2="50" y2="94" />
            <circle cx="50" cy="50" r="10" />
            <rect x="4" y="26" width="14" height="48" />
            <rect x="82" y="26" width="14" height="48" />
          </svg>

          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            <defs>
              <marker
                id="demo-arrowhead"
                markerWidth="6"
                markerHeight="6"
                refX="5"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 6 3, 0 6" fill="currentColor" />
              </marker>
            </defs>

            {objects
              .filter((obj) => obj.kind === 'zone')
              .map((obj) => {
                const isSelected = selectedSet.has(obj.id);
                const objEffects = effectsByTarget.get(obj.id) ?? [];
                const width = obj.width ?? 16;
                const height = obj.height ?? 16;

                return (
                  <g
                    key={obj.id}
                    onClick={(e) =>
                      onSelect(obj.id, e.ctrlKey || e.metaKey || e.shiftKey)
                    }
                    className="cursor-pointer"
                    aria-label={obj.label}
                    data-object-id={obj.id}
                  >
                    <rect
                      x={obj.x}
                      y={obj.y}
                      width={width}
                      height={height}
                      rx={1.5}
                      fill="#a78bfa"
                      fillOpacity={0.2}
                      stroke={isSelected ? '#38bdf8' : '#c4b5fd'}
                      strokeWidth={isSelected ? 0.9 : 0.4}
                      strokeDasharray={isSelected ? undefined : '1.5 1'}
                    />
                    {objEffects.map((effect) => {
                      const scaledW = width * effect.config.scale;
                      const scaledH = height * effect.config.scale;
                      return (
                        <rect
                          key={effect.id}
                          data-effect-type={effect.type}
                          data-effect-target={effect.targetObjectId}
                          x={obj.x - (scaledW - width) / 2}
                          y={obj.y - (scaledH - height) / 2}
                          width={scaledW}
                          height={scaledH}
                          rx={1.5}
                          fill={effect.config.color}
                          fillOpacity={0.35 * effect.config.opacity}
                          stroke={effect.config.color}
                          strokeWidth={0.8}
                          className={
                            effect.type === 'zone-pulse' || effect.config.blink
                              ? 'animate-pulse'
                              : undefined
                          }
                          style={{ opacity: effect.config.opacity }}
                        />
                      );
                    })}
                  </g>
                );
              })}

            {objects
              .filter((obj) => obj.kind === 'arrow')
              .map((obj) => {
                const isSelected = selectedSet.has(obj.id);
                const objEffects = effectsByTarget.get(obj.id) ?? [];
                const x2 = obj.endX ?? obj.x + 10;
                const y2 = obj.endY ?? obj.y;
                const length = Math.hypot(x2 - obj.x, y2 - obj.y) || 1;

                return (
                  <g
                    key={obj.id}
                    onClick={(e) =>
                      onSelect(obj.id, e.ctrlKey || e.metaKey || e.shiftKey)
                    }
                    className="cursor-pointer"
                    style={{ color: '#34d399' }}
                    aria-label={obj.label}
                    data-object-id={obj.id}
                  >
                    <line
                      x1={obj.x}
                      y1={obj.y}
                      x2={x2}
                      y2={y2}
                      stroke={isSelected ? '#38bdf8' : '#34d399'}
                      strokeWidth={1.1}
                      markerEnd="url(#demo-arrowhead)"
                    />
                    {objEffects.map((effect) => {
                      const progress =
                        effect.type === 'arrow-grow'
                          ? Math.min(
                              1,
                              Math.max(
                                0,
                                (currentTimeSec - effect.startSec) /
                                  Math.max(
                                    0.01,
                                    effect.endSec - effect.startSec,
                                  ),
                              ),
                            )
                          : 1;
                      return (
                        <line
                          key={effect.id}
                          data-effect-type={effect.type}
                          data-effect-target={effect.targetObjectId}
                          x1={obj.x}
                          y1={obj.y}
                          x2={x2}
                          y2={y2}
                          stroke={effect.config.color}
                          strokeWidth={1.3 * effect.config.scale}
                          strokeDasharray={
                            effect.type === 'arrow-grow'
                              ? `${length * progress} ${length}`
                              : undefined
                          }
                          className={
                            effect.config.blink ? 'animate-pulse' : undefined
                          }
                          style={{ opacity: effect.config.opacity }}
                        />
                      );
                    })}
                    <line
                      x1={obj.x}
                      y1={obj.y}
                      x2={x2}
                      y2={y2}
                      stroke="transparent"
                      strokeWidth={4}
                    />
                  </g>
                );
              })}
          </svg>

          {objects
            .filter(
              (obj) =>
                obj.kind === 'ally' ||
                obj.kind === 'enemy' ||
                obj.kind === 'ball',
            )
            .map((obj) => {
              const isSelected = selectedSet.has(obj.id);
              const objEffects = effectsByTarget.get(obj.id) ?? [];
              const baseBg =
                obj.kind === 'ally'
                  ? 'bg-sky-500 border-white text-white'
                  : obj.kind === 'enemy'
                    ? 'bg-rose-500 border-white text-white'
                    : 'bg-amber-300 border-slate-900 text-slate-900';
              const sizeClass =
                obj.kind === 'ball'
                  ? 'h-5 w-5 text-[9px]'
                  : 'h-8 w-8 text-[11px]';
              const shortText =
                obj.kind === 'ball'
                  ? '●'
                  : (obj.label.match(/#\d+/)?.[0] ?? obj.label.slice(0, 2));

              return (
                <div
                  key={obj.id}
                  style={{
                    left: `${obj.x}%`,
                    top: `${obj.y}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute flex items-center justify-center"
                >
                  {objEffects.map((effect) => (
                    <span
                      key={effect.id}
                      data-effect-type={effect.type}
                      data-effect-target={effect.targetObjectId}
                      aria-hidden="true"
                      style={{
                        opacity: effect.config.opacity,
                        borderColor: effect.config.color,
                        boxShadow:
                          effect.type === 'highlight'
                            ? `0 0 18px 6px ${effect.config.color}`
                            : undefined,
                        transform: `scale(${effect.config.scale})`,
                      }}
                      className={`pointer-events-none absolute inset-0 rounded-full border-2 ${
                        effect.type === 'ripple'
                          ? 'animate-ping'
                          : effect.config.blink
                            ? 'animate-pulse'
                            : ''
                      }`}
                    />
                  ))}
                  <button
                    type="button"
                    aria-label={obj.label}
                    aria-pressed={isSelected}
                    data-object-id={obj.id}
                    onClick={(e) =>
                      onSelect(obj.id, e.ctrlKey || e.metaKey || e.shiftKey)
                    }
                    className={`relative flex items-center justify-center rounded-full border-2 font-bold transition-shadow ${sizeClass} ${baseBg} ${
                      isSelected
                        ? 'ring-4 ring-sky-400 ring-offset-2 ring-offset-emerald-950'
                        : ''
                    }`}
                  >
                    {shortText}
                  </button>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
