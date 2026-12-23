'use client';

import type React from 'react';

const MAX_AI_DIRECTION_LENGTH = 4000;

export interface ExportAiDirectionPanelProps {
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (nextValue: string) => void;
}

export function ExportAiDirectionPanel({
  value,
  disabled,
  onChange,
}: ExportAiDirectionPanelProps): React.JSX.Element {
  return (
    <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor="export-ai-direction-input"
          className="text-xs font-medium text-white/80"
        >
          AI 2.5D 演出指示（空欄なら通常 2D）
        </label>
        <div className="flex items-center gap-2 text-[11px] text-white/50 tabular-nums">
          <span>
            {value.length} / {MAX_AI_DIRECTION_LENGTH}
          </span>
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => onChange('')}
              disabled={disabled}
              className="rounded px-1.5 py-0.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              クリア
            </button>
          )}
        </div>
      </div>
      <textarea
        id="export-ai-direction-input"
        rows={2}
        maxLength={MAX_AI_DIRECTION_LENGTH}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        placeholder="例: スライド1で4-4-2ブロックを強調、スライド2でハーフスペース侵入とパス矢印を追加"
        aria-label="AI 2.5D 演出指示"
        className="w-full resize-none rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-blue-500/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 select-text"
      />
    </div>
  );
}
