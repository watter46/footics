'use client';

import type { DemoSlide } from './types';

export interface TimelineSeekBarProps {
  slides: DemoSlide[];
  currentSlideIndex: number;
  currentTimeSec: number;
  totalDurationSec: number;
  isPlaying: boolean;
  isLoopCurrentSlide: boolean;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onToggleLoopCurrentSlide: () => void;
}

export function TimelineSeekBar({
  slides,
  currentSlideIndex,
  currentTimeSec,
  totalDurationSec,
  isPlaying,
  isLoopCurrentSlide,
  onSeek,
  onTogglePlay,
  onPrevSlide,
  onNextSlide,
  onToggleLoopCurrentSlide,
}: TimelineSeekBarProps) {
  const safeTotal = Math.max(totalDurationSec, 0.001);

  // スライド境界位置（%）を計算
  const markers: { id: string; title: string; leftPercent: number }[] = [];
  let acc = 0;
  for (const slide of slides) {
    markers.push({
      id: slide.id,
      title: slide.title,
      leftPercent: (acc / safeTotal) * 100,
    });
    acc += slide.durationSec;
  }

  return (
    <section
      aria-label="タイムライン＆シークバー"
      className="flex w-full shrink-0 flex-col gap-2 border-t border-slate-800 bg-slate-900 px-4 py-3 text-slate-100"
    >
      {/* スライド区切りマーカー付きシークバー */}
      <div className="relative flex flex-col gap-1">
        <div className="relative h-4 w-full">
          {markers.map((marker) => (
            <div
              key={marker.id}
              style={{ left: `${marker.leftPercent}%` }}
              className="absolute top-0 flex -translate-x-0.5 items-center gap-1"
            >
              <span className="h-3 w-0.5 bg-amber-400/70" />
              <span className="hidden text-[10px] whitespace-nowrap text-slate-400 sm:inline">
                {marker.title}
              </span>
            </div>
          ))}
        </div>

        <input
          type="range"
          aria-label="シークバー"
          min={0}
          max={safeTotal}
          step={0.05}
          value={Math.min(currentTimeSec, safeTotal)}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="w-full cursor-pointer accent-sky-400"
        />
      </div>

      {/* コントロール行 */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrevSlide}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-medium hover:bg-slate-700"
          >
            前シーン (d)
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="rounded bg-sky-500 px-4 py-1.5 font-semibold text-slate-950 hover:bg-sky-400"
          >
            {isPlaying ? '停止 (Space)' : '再生 (Space)'}
          </button>
          <button
            type="button"
            onClick={onNextSlide}
            className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-medium hover:bg-slate-700"
          >
            次シーン (f)
          </button>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={isLoopCurrentSlide}
              onChange={onToggleLoopCurrentSlide}
              className="h-3.5 w-3.5 accent-sky-400"
            />
            <span>現スライドループ再生</span>
          </label>

          <span className="font-mono text-slate-300">
            Scene {currentSlideIndex + 1}/{slides.length} ·{' '}
            {currentTimeSec.toFixed(1)}s / {totalDurationSec.toFixed(1)}s
          </span>
        </div>
      </div>
    </section>
  );
}
