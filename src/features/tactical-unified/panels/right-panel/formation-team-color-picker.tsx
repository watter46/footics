'use client';

import { ColorInput } from './color-input';

export interface FormationTeamColorPickerProps {
  activeTeam: 'home' | 'away' | 'both';
  homeColor: string;
  awayColor: string;
  onColorChange: (team: 'home' | 'away', color: string) => void;
  labelPrefix?: string;
  homeIsNone?: boolean;
  awayIsNone?: boolean;
  onSelectNone?: (team: 'home' | 'away') => void;
  noneLabel?: string;
}

export const NONE_DOT_STYLE = {
  backgroundImage:
    'linear-gradient(135deg, transparent 42%, rgba(255,255,255,0.7) 45%, rgba(255,255,255,0.7) 55%, transparent 58%)',
} as const;

export function TeamColorDots({
  team,
  homeColor,
  awayColor,
  homeIsNone = false,
  awayIsNone = false,
}: {
  team: 'home' | 'away' | 'both';
  homeColor: string;
  awayColor: string;
  homeIsNone?: boolean;
  awayIsNone?: boolean;
}) {
  const renderDot = (color: string, isNone: boolean, extra = '') => (
    <span
      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
        isNone
          ? 'border border-dashed border-white/60'
          : 'border border-white/30'
      } ${extra}`}
      style={isNone ? NONE_DOT_STYLE : { backgroundColor: color }}
    />
  );

  if (team === 'both') {
    return (
      <span className="flex items-center -space-x-0.5 shrink-0">
        {renderDot(homeColor, homeIsNone, 'z-10')}
        {renderDot(awayColor, awayIsNone)}
      </span>
    );
  }
  return renderDot(
    team === 'home' ? homeColor : awayColor,
    team === 'home' ? homeIsNone : awayIsNone,
  );
}

export function FormationTeamColorPicker({
  activeTeam,
  homeColor,
  awayColor,
  onColorChange,
  labelPrefix = 'Team Color',
  homeIsNone = false,
  awayIsNone = false,
  onSelectNone,
  noneLabel = 'なし',
}: FormationTeamColorPickerProps) {
  return (
    <div className="p-2 rounded-lg bg-black/40 border border-white/[0.08] space-y-2 animate-in fade-in duration-150">
      {(activeTeam === 'home' || activeTeam === 'both') && (
        <div
          className="space-y-1.5"
          role="group"
          aria-label={`Home ${labelPrefix}`}
        >
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span className="flex items-center gap-1 text-blue-400 font-medium">
              <span
                className={`w-1.5 h-1.5 rounded-full inline-block ${
                  homeIsNone ? 'border border-dashed border-white/60' : ''
                }`}
                style={
                  homeIsNone ? NONE_DOT_STYLE : { backgroundColor: homeColor }
                }
              />
              Home {labelPrefix}
            </span>
            <span className="font-mono text-white/40">
              {homeIsNone ? 'NONE' : homeColor}
            </span>
          </div>
          {onSelectNone && (
            <button
              type="button"
              onClick={() => onSelectNone('home')}
              aria-label={`Home ${noneLabel}`}
              className={`w-full py-1 px-2 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                homeIsNone
                  ? 'bg-[#FF8100]/24 text-[#FFA336] border-[#FF8100]/80'
                  : 'bg-white/5 text-white/70 border-white/[0.08] hover:bg-white/10 hover:text-white'
              }`}
            >
              {noneLabel}
            </button>
          )}
          <ColorInput
            value={homeColor}
            onChange={(c) => onColorChange('home', c)}
            className="w-full"
          />
        </div>
      )}

      {(activeTeam === 'away' || activeTeam === 'both') && (
        <div
          className="space-y-1.5"
          role="group"
          aria-label={`Away ${labelPrefix}`}
        >
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span className="flex items-center gap-1 text-red-400 font-medium">
              <span
                className={`w-1.5 h-1.5 rounded-full inline-block ${
                  awayIsNone ? 'border border-dashed border-white/60' : ''
                }`}
                style={
                  awayIsNone ? NONE_DOT_STYLE : { backgroundColor: awayColor }
                }
              />
              Away {labelPrefix}
            </span>
            <span className="font-mono text-white/40">
              {awayIsNone ? 'NONE' : awayColor}
            </span>
          </div>
          {onSelectNone && (
            <button
              type="button"
              onClick={() => onSelectNone('away')}
              aria-label={`Away ${noneLabel}`}
              className={`w-full py-1 px-2 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                awayIsNone
                  ? 'bg-[#FF8100]/24 text-[#FFA336] border-[#FF8100]/80'
                  : 'bg-white/5 text-white/70 border-white/[0.08] hover:bg-white/10 hover:text-white'
              }`}
            >
              {noneLabel}
            </button>
          )}
          <ColorInput
            value={awayColor}
            onChange={(c) => onColorChange('away', c)}
            className="w-full"
          />
        </div>
      )}
    </div>
  );
}
