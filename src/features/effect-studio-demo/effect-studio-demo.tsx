'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_EFFECT_CONFIG,
  INITIAL_EFFECTS,
  INITIAL_SLIDES,
} from './dummyData';
import { EffectInspectorPanel } from './effect-inspector-panel';
import { EffectPreviewCanvas } from './effect-preview-canvas';
import {
  createDemoEffectItem,
  getSlideTimeRange,
  interpolateObjects,
  resolveActiveEffectsAtTime,
  toggleSelection,
} from './effectUtils';
import { TimelineSeekBar } from './timeline-seek-bar';
import type {
  DemoEffectItem,
  DemoEffectType,
  DemoSlide,
  EffectConfig,
} from './types';

function getSlideStartTime(slides: DemoSlide[], targetIndex: number): number {
  let acc = 0;
  for (let i = 0; i < targetIndex && i < slides.length; i++) {
    acc += slides[i].durationSec;
  }
  return acc;
}

export function EffectStudioDemo() {
  const slides = INITIAL_SLIDES;
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoopCurrentSlide, setIsLoopCurrentSlide] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [effects, setEffects] = useState<DemoEffectItem[]>(INITIAL_EFFECTS);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [copiedConfig, setCopiedConfig] = useState<EffectConfig | null>(null);

  const effectIdCounterRef = useRef(1);

  const totalDurationSec = useMemo(
    () => slides.reduce((sum, slide) => sum + slide.durationSec, 0),
    [slides],
  );
  const { slideIndex, objects } = useMemo(
    () => interpolateObjects(slides, currentTimeSec),
    [slides, currentTimeSec],
  );
  const currentSlide = slides[slideIndex];
  const selectedObjects = useMemo(
    () => objects.filter((obj) => selectedIds.includes(obj.id)),
    [objects, selectedIds],
  );
  const effectsForSelection = useMemo(
    () =>
      effects.filter(
        (ef) =>
          selectedIds.includes(ef.targetObjectId) &&
          (!currentSlide || ef.slideId === currentSlide.id),
      ),
    [effects, selectedIds, currentSlide],
  );
  const selectedEffect = useMemo(
    () => effects.find((ef) => ef.id === selectedEffectId) ?? null,
    [effects, selectedEffectId],
  );
  const activeEffects = useMemo(
    () => resolveActiveEffectsAtTime(effects, currentTimeSec),
    [effects, currentTimeSec],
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
    setCurrentTimeSec(getSlideStartTime(slides, Math.max(0, slideIndex - 1)));
  }, [slideIndex, slides]);

  const handleNextSlide = useCallback(() => {
    setCurrentTimeSec(
      getSlideStartTime(slides, Math.min(slides.length - 1, slideIndex + 1)),
    );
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
      } else if (e.key === 'ArrowLeft' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handlePrevSlide();
      } else if (e.key === 'ArrowRight' || e.key === 'f' || e.key === 'F') {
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

  const handleAddEffect = useCallback(
    (type: DemoEffectType) => {
      if (!currentSlide || selectedObjects.length === 0) return;
      const slideRange = getSlideTimeRange(slides, currentSlide.id);
      const newItems = selectedObjects.map((targetObject) =>
        createDemoEffectItem({
          id: `effect-added-${effectIdCounterRef.current++}`,
          targetObject,
          slide: currentSlide,
          slideRange,
          type,
        }),
      );

      setEffects((prev) => [...prev, ...newItems]);
      const lastAdded = newItems[newItems.length - 1];
      if (lastAdded) {
        setSelectedEffectId(lastAdded.id);
      }
    },
    [currentSlide, selectedObjects, slides],
  );

  const handleSelectEffect = useCallback(
    (effectId: string) => {
      setSelectedEffectId(effectId);
      const target = effects.find((ef) => ef.id === effectId);
      if (target) {
        setSelectedIds([target.targetObjectId]);
      }
    },
    [effects],
  );

  const handleDeleteEffect = useCallback((effectId: string) => {
    setEffects((prev) => prev.filter((ef) => ef.id !== effectId));
    setSelectedEffectId((prev) => (prev === effectId ? null : prev));
  }, []);

  const handleUpdateEffectSpan = useCallback(
    (effectId: string, startSec: number, endSec: number) => {
      setEffects((prev) =>
        prev.map((ef) =>
          ef.id === effectId ? { ...ef, startSec, endSec } : ef,
        ),
      );
    },
    [],
  );

  const handleChangeEffectConfig = useCallback(
    (effectId: string, patch: Partial<EffectConfig>) => {
      setEffects((prev) =>
        prev.map((ef) =>
          ef.id === effectId
            ? { ...ef, config: { ...ef.config, ...patch } }
            : ef,
        ),
      );
    },
    [],
  );

  const handleCopyConfig = useCallback(() => {
    if (!selectedEffect) return;
    setCopiedConfig({ ...selectedEffect.config });
  }, [selectedEffect]);
  const handlePasteConfig = useCallback(() => {
    if (!copiedConfig || !selectedEffectId) return;
    handleChangeEffectConfig(selectedEffectId, copiedConfig);
  }, [copiedConfig, handleChangeEffectConfig, selectedEffectId]);
  const handleResetConfig = useCallback(() => {
    if (!selectedEffectId) return;
    handleChangeEffectConfig(selectedEffectId, DEFAULT_EFFECT_CONFIG);
  }, [handleChangeEffectConfig, selectedEffectId]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden p-6">
          <EffectPreviewCanvas
            objects={objects}
            activeEffects={activeEffects}
            currentTimeSec={currentTimeSec}
            selectedIds={selectedIds}
            onSelect={handleSelect}
          />
        </main>

        <EffectInspectorPanel
          selectedObjects={selectedObjects}
          currentSlide={currentSlide}
          effectsForSelection={effectsForSelection}
          selectedEffect={selectedEffect}
          copiedConfig={copiedConfig}
          onAddEffect={handleAddEffect}
          onSelectEffect={handleSelectEffect}
          onDeleteEffect={handleDeleteEffect}
          onChangeEffectConfig={handleChangeEffectConfig}
          onCopyConfig={handleCopyConfig}
          onPasteConfig={handlePasteConfig}
          onResetConfig={handleResetConfig}
        />
      </div>

      <TimelineSeekBar
        slides={slides}
        effects={effects}
        selectedEffectId={selectedEffectId}
        currentSlideIndex={slideIndex}
        currentTimeSec={currentTimeSec}
        totalDurationSec={totalDurationSec}
        isPlaying={isPlaying}
        isLoopCurrentSlide={isLoopCurrentSlide}
        onSeek={handleSeek}
        onSelectEffect={handleSelectEffect}
        onUpdateEffectSpan={handleUpdateEffectSpan}
        onDeleteEffect={handleDeleteEffect}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        onPrevSlide={handlePrevSlide}
        onNextSlide={handleNextSlide}
        onToggleLoopCurrentSlide={() => setIsLoopCurrentSlide((prev) => !prev)}
      />
    </div>
  );
}
