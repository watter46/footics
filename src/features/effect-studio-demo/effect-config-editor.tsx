'use client';

import { EFFECT_TYPE_LABELS } from './dummyData';
import type { DemoEffectItem, EffectConfig } from './types';

const PRESET_COLORS = [
  '#facc15',
  '#38bdf8',
  '#f43f5e',
  '#34d399',
  '#a78bfa',
  '#ffffff',
];

function SliderRow({
  id,
  label,
  display,
  min,
  max,
  value,
  onChange,
}: {
  id: string;
  label: string;
  display: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="font-medium text-slate-200">
          {label}
        </label>
        <span className="font-mono text-slate-300">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={0.1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-sky-400"
      />
    </div>
  );
}

export function EffectConfigEditor({
  effect,
  onChangeConfig,
}: {
  effect: DemoEffectItem;
  onChangeConfig: (effectId: string, patch: Partial<EffectConfig>) => void;
}) {
  return (
    <div className="space-y-4 border-t border-slate-800 pt-4">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-sky-300">
          設定: {EFFECT_TYPE_LABELS[effect.type]}
        </span>
        <span className="font-mono text-[11px] text-slate-400">
          {effect.targetLabel}
        </span>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-medium text-slate-200">エフェクトカラー</span>
          <span className="font-mono text-[11px] text-slate-400">
            {effect.config.color}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {PRESET_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`カラー ${hex}`}
              onClick={() => onChangeConfig(effect.id, { color: hex })}
              style={{ backgroundColor: hex }}
              className={`h-6 w-6 rounded-full border-2 ${
                effect.config.color === hex
                  ? 'border-white ring-2 ring-sky-400'
                  : 'border-slate-700'
              }`}
            />
          ))}
          <input
            type="color"
            aria-label="カスタムカラー"
            value={effect.config.color}
            onChange={(e) =>
              onChangeConfig(effect.id, { color: e.target.value })
            }
            className="ml-auto h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent"
          />
        </div>
      </div>

      <SliderRow
        id="effect-scale"
        label="サイズ倍率"
        display={`${effect.config.scale.toFixed(1)}x`}
        min={0.5}
        max={2.0}
        value={effect.config.scale}
        onChange={(v) => onChangeConfig(effect.id, { scale: v })}
      />
      <div className="flex items-center justify-between">
        <label htmlFor="effect-blink" className="font-medium text-slate-200">
          点滅アニメーション
        </label>
        <input
          id="effect-blink"
          type="checkbox"
          checked={effect.config.blink}
          onChange={(e) =>
            onChangeConfig(effect.id, { blink: e.target.checked })
          }
          className="h-4 w-4 accent-sky-400"
        />
      </div>
      <SliderRow
        id="effect-opacity"
        label="不透明度"
        display={`${Math.round(effect.config.opacity * 100)}%`}
        min={0.1}
        max={1.0}
        value={effect.config.opacity}
        onChange={(v) => onChangeConfig(effect.id, { opacity: v })}
      />
    </div>
  );
}
