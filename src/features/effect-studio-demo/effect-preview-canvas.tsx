'use client';

import type { DemoObject } from './types';

export interface EffectPreviewCanvasProps {
  objects: DemoObject[];
  selectedIds: string[];
  onSelect: (id: string, multi: boolean) => void;
}

export function EffectPreviewCanvas({
  objects,
  selectedIds,
  onSelect,
}: EffectPreviewCanvasProps) {
  const selectedSet = new Set(selectedIds);

  return (
    <div className="flex flex-1 items-center justify-center overflow-hidden bg-slate-950 p-6">
      <div
        role="region"
        aria-label="ピッチプレビュー"
        className="relative aspect-video w-full max-w-4xl overflow-hidden rounded-xl border border-emerald-700/60 bg-gradient-to-b from-emerald-900 to-emerald-950 shadow-2xl"
      >
        {/* ピッチライン (SVG) */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
          aria-hidden="true"
        >
          <rect
            x="4"
            y="6"
            width="92"
            height="88"
            fill="none"
            stroke="#ffffff"
            strokeWidth="0.4"
          />
          <line
            x1="50"
            y1="6"
            x2="50"
            y2="94"
            stroke="#ffffff"
            strokeWidth="0.4"
          />
          <circle
            cx="50"
            cy="50"
            r="10"
            fill="none"
            stroke="#ffffff"
            strokeWidth="0.4"
          />
          <rect
            x="4"
            y="26"
            width="14"
            height="48"
            fill="none"
            stroke="#ffffff"
            strokeWidth="0.4"
          />
          <rect
            x="82"
            y="26"
            width="14"
            height="48"
            fill="none"
            stroke="#ffffff"
            strokeWidth="0.4"
          />
        </svg>

        {/* 矢印・ゾーンレイヤー (SVG) */}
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
              const { highlight, color, scale, blink, opacity } = obj.effect;
              const width = (obj.width ?? 16) * scale;
              const height = (obj.height ?? 16) * scale;

              return (
                <g
                  key={obj.id}
                  onClick={(e) =>
                    onSelect(obj.id, e.ctrlKey || e.metaKey || e.shiftKey)
                  }
                  className={`cursor-pointer ${blink ? 'animate-pulse' : ''}`}
                  style={{ opacity }}
                  aria-label={obj.label}
                  data-object-id={obj.id}
                >
                  <rect
                    x={obj.x}
                    y={obj.y}
                    width={width}
                    height={height}
                    rx={1.5}
                    fill={highlight ? color : '#a78bfa'}
                    fillOpacity={highlight ? 0.35 : 0.2}
                    stroke={
                      isSelected ? '#38bdf8' : highlight ? color : '#c4b5fd'
                    }
                    strokeWidth={isSelected ? 0.9 : highlight ? 0.7 : 0.4}
                    strokeDasharray={isSelected ? undefined : '1.5 1'}
                  />
                </g>
              );
            })}

          {objects
            .filter((obj) => obj.kind === 'arrow')
            .map((obj) => {
              const isSelected = selectedSet.has(obj.id);
              const { highlight, color, scale, blink, opacity } = obj.effect;
              const strokeColor = highlight ? color : '#34d399';

              return (
                <g
                  key={obj.id}
                  onClick={(e) =>
                    onSelect(obj.id, e.ctrlKey || e.metaKey || e.shiftKey)
                  }
                  className={`cursor-pointer ${blink ? 'animate-pulse' : ''}`}
                  style={{ opacity, color: strokeColor }}
                  aria-label={obj.label}
                  data-object-id={obj.id}
                >
                  <line
                    x1={obj.x}
                    y1={obj.y}
                    x2={obj.endX ?? obj.x + 10}
                    y2={obj.endY ?? obj.y}
                    stroke={isSelected ? '#38bdf8' : strokeColor}
                    strokeWidth={1.1 * scale}
                    markerEnd="url(#demo-arrowhead)"
                  />
                  {/* クリック判定を広げる透明ライン */}
                  <line
                    x1={obj.x}
                    y1={obj.y}
                    x2={obj.endX ?? obj.x + 10}
                    y2={obj.endY ?? obj.y}
                    stroke="transparent"
                    strokeWidth={4}
                  />
                </g>
              );
            })}
        </svg>

        {/* 選手・ボールレイヤー (HTML) */}
        {objects
          .filter(
            (obj) =>
              obj.kind === 'ally' ||
              obj.kind === 'enemy' ||
              obj.kind === 'ball',
          )
          .map((obj) => {
            const isSelected = selectedSet.has(obj.id);
            const { highlight, color, scale, blink, opacity } = obj.effect;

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
              <button
                key={obj.id}
                type="button"
                aria-label={obj.label}
                aria-pressed={isSelected}
                data-object-id={obj.id}
                onClick={(e) =>
                  onSelect(obj.id, e.ctrlKey || e.metaKey || e.shiftKey)
                }
                style={{
                  left: `${obj.x}%`,
                  top: `${obj.y}%`,
                  opacity,
                  transform: `translate(-50%, -50%) scale(${scale})`,
                  boxShadow: highlight ? `0 0 18px 6px ${color}` : undefined,
                  borderColor: highlight ? color : undefined,
                }}
                className={`absolute flex items-center justify-center rounded-full border-2 font-bold transition-shadow ${sizeClass} ${baseBg} ${
                  blink ? 'animate-pulse' : ''
                } ${isSelected ? 'ring-4 ring-sky-400 ring-offset-2 ring-offset-emerald-950' : ''}`}
              >
                {shortText}
              </button>
            );
          })}
      </div>
    </div>
  );
}
