'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_EFFECT, INITIAL_SLIDES } from './dummyData';
import { EffectInspectorPanel } from './effect-inspector-panel';
import { EffectPreviewCanvas } from './effect-preview-canvas';
import {
  applyEffectPatch,
  interpolateObjects,
  toggleSelection,
} from './effectUtils';
import { ObjectListPanel } from './object-list-panel';
import { TimelineSeekBar } from './timeline-seek-bar';
import type { DemoSlide, EffectConfig } from './types';

function getSlideStartTime(slides: DemoSlide[], targetIndex: number): number {
  let acc = 0;
  for (let i = 0; i < targetIndex && i < slides.length; i++) {
    acc += slides[i].durationSec;
  }
  return acc;
}

export function EffectStudioDemo() {
  const [slides, setSlides] = useState<DemoSlide[]>(INITIAL_SLIDES);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoopCurrentSlide, setIsLoopCurrentSlide] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedEffect, setCopiedEffect] = useState<EffectConfig | null>(null);

  const totalDurationSec = useMemo(
    () => slides.reduce((sum, slide) => sum + slide.durationSec, 0),
    [slides],
  );

  const { slideIndex, objects } = useMemo(
    () => interpolateObjects(slides, currentTimeSec),
    [slides, currentTimeSec],
  );

  const selectedObjects = useMemo(
    () => objects.filter((obj) => selectedIds.includes(obj.id)),
    [objects, selectedIds],
  );

  const lastFrameTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      lastFrameTimeRef.current = null;
      return;
    }

    let animationFrameId = 0;

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const deltaSec = (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;

      setCurrentTimeSec((prevTime) => {
        const nextTime = prevTime + deltaSec;
        if (isLoopCurrentSlide) {
          const { slideIndex: currentIdx } = interpolateObjects(
            slides,
            prevTime,
          );
          const slideStart = getSlideStartTime(slides, currentIdx);
          const slideEnd = slideStart + (slides[currentIdx]?.durationSec ?? 0);
          if (nextTime >= slideEnd) {
            return slideStart;
          }
          return nextTime;
        }

        if (nextTime >= totalDurationSec) {
          setIsPlaying(false);
          return 0;
        }
        return nextTime;
      });

      animationFrameId = requestAnimationFrame(tick);
    };

    animationFrameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationFrameId);
  }, [isPlaying, isLoopCurrentSlide, slides, totalDurationSec]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      setCurrentTimeSec(Math.max(0, Math.min(totalDurationSec, timeSec)));
    },
    [totalDurationSec],
  );

  const handlePrevSlide = useCallback(() => {
    const targetIndex = Math.max(0, slideIndex - 1);
    setCurrentTimeSec(getSlideStartTime(slides, targetIndex));
  }, [slideIndex, slides]);

  const handleNextSlide = useCallback(() => {
    const targetIndex = Math.min(slides.length - 1, slideIndex + 1);
    setCurrentTimeSec(getSlideStartTime(slides, targetIndex));
  }, [slideIndex, slides]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handlePrevSlide();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        handleNextSlide();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePrevSlide, handleNextSlide]);

  const handleSelect = useCallback((id: string, multi: boolean) => {
    setSelectedIds((prev) => toggleSelection(prev, id, multi));
  }, []);

  const handleChangeEffect = useCallback(
    (patch: Partial<EffectConfig>) => {
      if (selectedIds.length === 0) return;
      setSlides((prevSlides) =>
        prevSlides.map((slide, idx) =>
          idx === slideIndex
            ? {
                ...slide,
                objects: applyEffectPatch(slide.objects, selectedIds, patch),
              }
            : slide,
        ),
      );
    },
    [selectedIds, slideIndex],
  );

  const handleCopy = useCallback(() => {
    if (selectedObjects.length === 0) return;
    setCopiedEffect({ ...selectedObjects[0].effect });
  }, [selectedObjects]);

  const handlePaste = useCallback(() => {
    if (!copiedEffect || selectedIds.length === 0) return;
    handleChangeEffect(copiedEffect);
  }, [copiedEffect, handleChangeEffect, selectedIds.length]);

  const handleReset = useCallback(() => {
    if (selectedIds.length === 0) return;
    handleChangeEffect(DEFAULT_EFFECT);
  }, [handleChangeEffect, selectedIds.length]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ObjectListPanel
          objects={objects}
          selectedIds={selectedIds}
          onSelect={handleSelect}
        />

        <main className="flex min-w-0 flex-1 items-center justify-center p-6">
          <EffectPreviewCanvas
            objects={objects}
            selectedIds={selectedIds}
            onSelect={handleSelect}
          />
        </main>

        <EffectInspectorPanel
          selectedObjects={selectedObjects}
          copiedEffect={copiedEffect}
          onChangeEffect={handleChangeEffect}
          onCopy={handleCopy}
          onPaste={handlePaste}
          onReset={handleReset}
        />
      </div>

      <TimelineSeekBar
        slides={slides}
        currentSlideIndex={slideIndex}
        currentTimeSec={currentTimeSec}
        totalDurationSec={totalDurationSec}
        isPlaying={isPlaying}
        isLoopCurrentSlide={isLoopCurrentSlide}
        onSeek={handleSeek}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        onPrevSlide={handlePrevSlide}
        onNextSlide={handleNextSlide}
        onToggleLoopCurrentSlide={() => setIsLoopCurrentSlide((prev) => !prev)}
      />
    </div>
  );
}
