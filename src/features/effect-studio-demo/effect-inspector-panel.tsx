'use client';

import { ALLOWED_EFFECT_TYPES_BY_KIND, EFFECT_TYPE_LABELS } from './dummyData';
import { EffectConfigEditor } from './effect-config-editor';
import type {
  DemoEffectItem,
  DemoEffectType,
  DemoObject,
  DemoSlide,
  EffectConfig,
} from './types';

export interface EffectInspectorPanelProps {
  selectedObjects: DemoObject[];
  currentSlide: DemoSlide | undefined;
  effectsForSelection: DemoEffectItem[];
  selectedEffect: DemoEffectItem | null;
  copiedConfig: EffectConfig | null;
  onAddEffect: (type: DemoEffectType) => void;
  onSelectEffect: (effectId: string) => void;
  onDeleteEffect: (effectId: string) => void;
  onChangeEffectConfig: (
    effectId: string,
    patch: Partial<EffectConfig>,
  ) => void;
  onCopyConfig: () => void;
  onPasteConfig: () => void;
  onResetConfig: () => void;
}

export function EffectInspectorPanel({
  selectedObjects,
  currentSlide,
  effectsForSelection,
  selectedEffect,
  copiedConfig,
  onAddEffect,
  onSelectEffect,
  onDeleteEffect,
  onChangeEffectConfig,
  onCopyConfig,
  onPasteConfig,
  onResetConfig,
}: EffectInspectorPanelProps) {
  const hasSelection = selectedObjects.length > 0;
  const primary = selectedObjects[0];
  const allowedTypes = primary
    ? ALLOWED_EFFECT_TYPES_BY_KIND[primary.kind]
    : [];

  return (
    <aside
      aria-label="エフェクト・インスペクター"
      className="flex h-full w-[340px] shrink-0 flex-col border-l border-slate-800 bg-slate-900 text-slate-100"
    >
      <div className="border-b border-slate-800 px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            エフェクト・インスペクター
          </h2>
          {selectedObjects.length > 1 && (
            <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
              {selectedObjects.length}件選択中
            </span>
          )}
        </div>

        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            disabled={!selectedEffect}
            onClick={onCopyConfig}
            className="flex-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            コピー
          </button>
          <button
            type="button"
            disabled={!selectedEffect || copiedConfig === null}
            onClick={onPasteConfig}
            className="flex-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ペースト
          </button>
          <button
            type="button"
            disabled={!selectedEffect}
            onClick={onResetConfig}
            className="flex-1 rounded border border-rose-800/60 bg-rose-950/40 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-900/50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            リセット
          </button>
        </div>
      </div>

      {!hasSelection || !primary ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-400">
          中央のプレビューまたは下のタイムラインからオブジェクトを選択してください
        </div>
      ) : (
        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
          <div className="flex items-center justify-between rounded-md bg-slate-800/60 px-3 py-2">
            <div>
              <span className="text-slate-400">対象: </span>
              <span className="font-semibold text-white">
                {selectedObjects.length === 1
                  ? primary.label
                  : `${primary.label} ほか ${selectedObjects.length - 1}件`}
              </span>
            </div>
            {currentSlide && (
              <span className="text-[11px] text-slate-400">
                {currentSlide.title}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <span className="block font-medium text-slate-200">
              エフェクトを追加
            </span>
            <div className="flex flex-wrap gap-2">
              {allowedTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => onAddEffect(type)}
                  className="rounded border border-sky-700/70 bg-sky-950/60 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-900/70"
                >
                  + {EFFECT_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block font-medium text-slate-200">
              適用中エフェクト ({effectsForSelection.length})
            </span>
            {effectsForSelection.length === 0 ? (
              <p className="rounded border border-dashed border-slate-700 px-3 py-2 text-[11px] text-slate-400">
                エフェクトはまだありません。上のボタンから追加してください。
              </p>
            ) : (
              <ul className="space-y-1.5">
                {effectsForSelection.map((effect) => {
                  const isSelected = selectedEffect?.id === effect.id;
                  return (
                    <li
                      key={effect.id}
                      className={`flex items-center justify-between rounded border px-2.5 py-1.5 ${
                        isSelected
                          ? 'border-sky-400 bg-sky-950/60 text-white'
                          : 'border-slate-700 bg-slate-800/60 text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectEffect(effect.id)}
                        className="flex flex-1 items-center justify-between text-left"
                      >
                        <span className="font-medium">
                          {EFFECT_TYPE_LABELS[effect.type]}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {effect.startSec.toFixed(1)}s -{' '}
                          {effect.endSec.toFixed(1)}s
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`${EFFECT_TYPE_LABELS[effect.type]}を削除`}
                        onClick={() => onDeleteEffect(effect.id)}
                        className="ml-2 rounded px-1.5 py-0.5 text-[11px] text-rose-400 hover:bg-rose-950/60 hover:text-rose-300"
                      >
                        削除
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selectedEffect && (
            <EffectConfigEditor
              effect={selectedEffect}
              onChangeConfig={onChangeEffectConfig}
            />
          )}
        </div>
      )}
    </aside>
  );
}
