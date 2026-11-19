'use client';

import type { DemoObject, EffectConfig } from './types';

export interface EffectInspectorPanelProps {
  selectedObjects: DemoObject[];
  copiedEffect: EffectConfig | null;
  onChangeEffect: (patch: Partial<EffectConfig>) => void;
  onCopy: () => void;
  onPaste: () => void;
  onReset: () => void;
}

const PRESET_COLORS = [
  '#facc15',
  '#38bdf8',
  '#f43f5e',
  '#34d399',
  '#a78bfa',
  '#ffffff',
];

export function EffectInspectorPanel({
  selectedObjects,
  copiedEffect,
  onChangeEffect,
  onCopy,
  onPaste,
  onReset,
}: EffectInspectorPanelProps) {
  const hasSelection = selectedObjects.length > 0;
  const primary = selectedObjects[0];

  return (
    <aside
      aria-label="エフェクト・インスペクター"
      className="flex h-full w-[380px] shrink-0 flex-col border-l border-slate-800 bg-slate-900/90 text-slate-100"
    >
      <div className="border-b border-slate-800 px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            エフェクト・インスペクター
          </h2>
          {selectedObjects.length > 1 && (
            <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
              {selectedObjects.length}件選択中（一括適用）
            </span>
          )}
        </div>

        {/* 常駐アクションボタン */}
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            disabled={!hasSelection}
            onClick={onCopy}
            className="flex-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            コピー
          </button>
          <button
            type="button"
            disabled={!hasSelection || copiedEffect === null}
            onClick={onPaste}
            className="flex-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ペースト
          </button>
          <button
            type="button"
            disabled={!hasSelection}
            onClick={onReset}
            className="flex-1 rounded border border-rose-800/60 bg-rose-950/40 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-900/50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            リセット
          </button>
        </div>
      </div>

      {!hasSelection || !primary ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-400">
          左のリストまたは中央のプレビューからオブジェクトを選択してください
        </div>
      ) : (
        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
          <div className="rounded-md bg-slate-800/60 px-3 py-2">
            <span className="text-slate-400">対象: </span>
            <span className="font-semibold text-white">
              {selectedObjects.length === 1
                ? primary.label
                : `${primary.label} ほか ${selectedObjects.length - 1}件`}
            </span>
          </div>

          {/* 強調トグル */}
          <div className="flex items-center justify-between">
            <label
              htmlFor="effect-highlight"
              className="font-medium text-slate-200"
            >
              強調（発光リング）
            </label>
            <input
              id="effect-highlight"
              type="checkbox"
              checked={primary.effect.highlight}
              onChange={(e) => onChangeEffect({ highlight: e.target.checked })}
              className="h-4 w-4 accent-sky-400"
            />
          </div>

          {/* カラー選択 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-200">
                エフェクトカラー
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {primary.effect.color}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {PRESET_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`カラー ${hex}`}
                  onClick={() => onChangeEffect({ color: hex })}
                  style={{ backgroundColor: hex }}
                  className={`h-6 w-6 rounded-full border-2 ${
                    primary.effect.color === hex
                      ? 'border-white ring-2 ring-sky-400'
                      : 'border-slate-700'
                  }`}
                />
              ))}
              <input
                type="color"
                aria-label="カスタムカラー"
                value={primary.effect.color}
                onChange={(e) => onChangeEffect({ color: e.target.value })}
                className="ml-auto h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent"
              />
            </div>
          </div>

          {/* サイズ倍率スライダー */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="effect-scale"
                className="font-medium text-slate-200"
              >
                サイズ倍率
              </label>
              <span className="font-mono text-slate-300">
                {primary.effect.scale.toFixed(1)}x
              </span>
            </div>
            <input
              id="effect-scale"
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={primary.effect.scale}
              onChange={(e) =>
                onChangeEffect({ scale: Number(e.target.value) })
              }
              className="w-full accent-sky-400"
            />
          </div>

          {/* 点滅トグル */}
          <div className="flex items-center justify-between">
            <label
              htmlFor="effect-blink"
              className="font-medium text-slate-200"
            >
              点滅アニメーション
            </label>
            <input
              id="effect-blink"
              type="checkbox"
              checked={primary.effect.blink}
              onChange={(e) => onChangeEffect({ blink: e.target.checked })}
              className="h-4 w-4 accent-sky-400"
            />
          </div>

          {/* 不透明度スライダー */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="effect-opacity"
                className="font-medium text-slate-200"
              >
                不透明度
              </label>
              <span className="font-mono text-slate-300">
                {Math.round(primary.effect.opacity * 100)}%
              </span>
            </div>
            <input
              id="effect-opacity"
              type="range"
              min={0.1}
              max={1.0}
              step={0.1}
              value={primary.effect.opacity}
              onChange={(e) =>
                onChangeEffect({ opacity: Number(e.target.value) })
              }
              className="w-full accent-sky-400"
            />
          </div>
        </div>
      )}
    </aside>
  );
}
