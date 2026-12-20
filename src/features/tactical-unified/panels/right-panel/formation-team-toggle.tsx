'use client';

import { Circle, Hash, ImageIcon, Layers, Palette } from 'lucide-react';
import { useState } from 'react';
import {
  FormationTeamColorPicker,
  TeamColorDots,
} from './formation-team-color-picker';
import { ScaleSlider } from './scale-slider';

export interface FormationTeamToggleProps {
  activeTeam: 'home' | 'away' | 'both';
  onTeamChange: (team: 'home' | 'away' | 'both') => void;
  homeColor: string;
  awayColor: string;
  onColorChange: (team: 'home' | 'away', color: string) => void;
  homeIsTransparent?: boolean;
  awayIsTransparent?: boolean;
  onSelectTransparent?: (team: 'home' | 'away') => void;
  homeStrokeColor?: string;
  awayStrokeColor?: string;
  homeStrokeOff?: boolean;
  awayStrokeOff?: boolean;
  onBorderColorChange?: (team: 'home' | 'away', color: string) => void;
  onSelectBorderOff?: (team: 'home' | 'away') => void;
  teamPlayersCount: { home: number; away: number };
  currentInsideContent: 'number' | 'photo' | 'none';
  onDisplayModeChange: (mode: 'number' | 'photo' | 'none') => void;
  currentBottomLabel: 'name' | 'number' | 'none';
  onBottomLabelChange: (label: 'name' | 'number' | 'none') => void;
  currentMarkerScale: number;
  onMarkerScaleChange: (scale: number) => void;
  currentBallScale: number;
  onBallScaleChange: (scale: number) => void;
  onApplyToPhaseSlides?: () => void;
}

const PICKER_BTN_BASE =
  'flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors cursor-pointer shrink-0';
const pickerBtnClass = (active: boolean) =>
  `${PICKER_BTN_BASE} ${
    active
      ? 'bg-white/15 border-blue-500/60 text-white'
      : 'bg-white/5 hover:bg-white/10 border-white/[0.08] text-white/70 hover:text-white'
  }`;

const chipBtnClass = (selected: boolean) =>
  `flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] uppercase font-medium cursor-pointer transition-colors ${
    selected
      ? 'bg-[#FF8100]/24 text-[#FFA336] border border-[#FF8100]/80'
      : 'text-white/70 hover:text-white hover:bg-white/10 border border-transparent'
  }`;

const TEAMS = [
  ['home', 'HOME', 'bg-blue-600 text-white shadow-sm font-semibold'],
  ['away', 'AWAY', 'bg-red-600 text-white shadow-sm font-semibold'],
  ['both', 'BOTH', 'bg-purple-600 text-white shadow-sm font-semibold'],
] as const;

const DISPLAY_MODES = [
  ['number', 'Num', Hash, 'Set Number', 'Display Mode Number'],
  ['photo', 'Photo', ImageIcon, 'Set Photo', 'Display Mode Photo'],
  ['none', 'Empty', Circle, 'Set Empty', 'Display Mode Empty'],
] as const;

const BOTTOM_LABELS = [
  ['name', 'Name', 'Set Name label', 'Bottom Label Name'],
  ['number', 'Num', 'Set Number label', 'Bottom Label Number'],
  ['none', 'None', 'Hide bottom label', 'Bottom Label None'],
] as const;

export function FormationTeamToggle({
  activeTeam,
  onTeamChange,
  homeColor,
  awayColor,
  onColorChange,
  homeIsTransparent = false,
  awayIsTransparent = false,
  onSelectTransparent,
  homeStrokeColor = '#ffffff',
  awayStrokeColor = '#ffffff',
  homeStrokeOff = true,
  awayStrokeOff = true,
  onBorderColorChange,
  onSelectBorderOff,
  teamPlayersCount,
  currentInsideContent,
  onDisplayModeChange,
  currentBottomLabel,
  onBottomLabelChange,
  currentMarkerScale,
  onMarkerScaleChange,
  currentBallScale,
  onBallScaleChange,
  onApplyToPhaseSlides,
}: FormationTeamToggleProps) {
  const [activePicker, setActivePicker] = useState<'none' | 'color' | 'border'>(
    'none',
  );

  const getTeamCount = (team: 'home' | 'away' | 'both') =>
    team === 'home'
      ? teamPlayersCount.home
      : team === 'away'
        ? teamPlayersCount.away
        : teamPlayersCount.home + teamPlayersCount.away;

  return (
    <div className="p-2.5 space-y-2.5">
      {/* 1段目: 独立したチーム選択ボタン (Home | Away | Both) */}
      <div className="grid grid-cols-3 gap-1.5 p-0.5 rounded-lg bg-white/5 border border-white/[0.08]">
        {TEAMS.map(([id, label, activeClass]) => (
          <button
            key={id}
            type="button"
            onClick={() => onTeamChange(id)}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md font-medium text-xs transition-all cursor-pointer ${
              activeTeam === id
                ? activeClass
                : 'text-white/60 hover:text-white hover:bg-white/5'
            }`}
          >
            <TeamColorDots
              team={id}
              homeColor={homeColor}
              awayColor={awayColor}
              homeIsNone={homeIsTransparent}
              awayIsNone={awayIsTransparent}
            />
            <span>{label}</span>
            <span className="text-[10px] opacity-75">({getTeamCount(id)})</span>
          </button>
        ))}
      </div>

      {/* 2段目: チーム色・枠線色 */}
      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() =>
            setActivePicker((v) => (v === 'color' ? 'none' : 'color'))
          }
          className={pickerBtnClass(activePicker === 'color')}
          title={
            activeTeam === 'both'
              ? 'Home & Away Colors'
              : `${activeTeam === 'home' ? 'Home' : 'Away'} Color`
          }
        >
          <Palette size={13} className="text-blue-400" />
          <span className="text-[11px] font-medium text-white/60">Color</span>
          <TeamColorDots
            team={activeTeam}
            homeColor={homeColor}
            awayColor={awayColor}
            homeIsNone={homeIsTransparent}
            awayIsNone={awayIsTransparent}
          />
        </button>

        <button
          type="button"
          onClick={() =>
            setActivePicker((v) => (v === 'border' ? 'none' : 'border'))
          }
          aria-label="Border Color"
          className={pickerBtnClass(activePicker === 'border')}
          title={
            activeTeam === 'both'
              ? 'Home & Away Border Colors'
              : `${activeTeam === 'home' ? 'Home' : 'Away'} Border Color`
          }
        >
          <Circle size={13} className="text-amber-400" />
          <span className="text-[11px] font-medium text-white/60">Border</span>
          <TeamColorDots
            team={activeTeam}
            homeColor={homeStrokeColor}
            awayColor={awayStrokeColor}
            homeIsNone={homeStrokeOff}
            awayIsNone={awayStrokeOff}
          />
        </button>
      </div>

      {/* Inline Color / Border Picker Accordion */}
      {activePicker !== 'none' && (
        <FormationTeamColorPicker
          activeTeam={activeTeam}
          homeColor={activePicker === 'color' ? homeColor : homeStrokeColor}
          awayColor={activePicker === 'color' ? awayColor : awayStrokeColor}
          onColorChange={
            activePicker === 'color'
              ? onColorChange
              : (team, color) => onBorderColorChange?.(team, color)
          }
          labelPrefix={activePicker === 'color' ? 'Team Color' : 'Border Color'}
          homeIsNone={
            activePicker === 'color' ? homeIsTransparent : homeStrokeOff
          }
          awayIsNone={
            activePicker === 'color' ? awayIsTransparent : awayStrokeOff
          }
          onSelectNone={
            activePicker === 'color' ? onSelectTransparent : onSelectBorderOff
          }
          noneLabel={
            activePicker === 'color' ? 'カラー無し (透明)' : '枠線なし (OFF)'
          }
        />
      )}

      {/* Display Mode Batch Toggle (Num / Photo / Empty) */}
      <div className="flex items-center justify-between text-[11px] px-0.5">
        <span className="text-white/60 font-medium">Display Mode</span>
        <div className="flex items-center gap-0.5 bg-black/50 rounded border border-white/[0.08] p-0.5">
          {DISPLAY_MODES.map(([id, label, Icon, title, ariaLabel]) => (
            <button
              key={id}
              type="button"
              onClick={() => onDisplayModeChange(id)}
              aria-label={ariaLabel}
              className={chipBtnClass(currentInsideContent === id)}
              title={`${title} for selected team`}
            >
              <Icon size={9} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Label Batch Toggle (Name / Num / None) */}
      <div className="flex items-center justify-between text-[11px] px-0.5">
        <span className="text-white/60 font-medium">Bottom Label</span>
        <div className="flex items-center gap-0.5 bg-black/50 rounded border border-white/[0.08] p-0.5">
          {BOTTOM_LABELS.map(([id, label, title, ariaLabel]) => (
            <button
              key={id}
              type="button"
              onClick={() => onBottomLabelChange(id)}
              aria-label={ariaLabel}
              className={chipBtnClass(currentBottomLabel === id)}
              title={`${title} for selected team`}
            >
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Marker Size & Ball Size Sliders */}
      <ScaleSlider
        id="marker-size-slider"
        label="Marker Size"
        value={currentMarkerScale}
        onChange={onMarkerScaleChange}
      />
      <ScaleSlider
        id="ball-size-slider"
        label="Ball Size"
        value={currentBallScale}
        onChange={onBallScaleChange}
      />
      {onApplyToPhaseSlides && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onApplyToPhaseSlides}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-white/10 hover:bg-white/15 border border-white/10 text-white/90 hover:text-white text-[11px] font-medium transition-colors cursor-pointer"
            title="Apply marker styles and ball size to all slides in current phase"
          >
            <Layers size={13} className="text-[#FFA336]" />
            <span>Apply to All Slides in Phase</span>
          </button>
        </div>
      )}
    </div>
  );
}
