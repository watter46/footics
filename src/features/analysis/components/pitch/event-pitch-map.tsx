'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { EventRow, Match } from '@/types';
import {
  buildPitchDrawItems,
  DEFAULT_HIT_RADIUS,
  drawPitchCanvas,
  hitTestPitchEvent,
  PITCH_HEIGHT,
  PITCH_WIDTH,
} from './pitch-canvas-renderer';

export const DEFAULT_MAX_PITCH_EVENTS = 300;

export interface EventPitchMapProps {
  events: EventRow[];
  metadata: Match;
  selectedTeam: string;
  selectedEventId: string | null;
  onSelectEvent: (eventId: string | null) => void;
}

function getPitchCoordsFromPointer(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  return {
    x: ((clientX - rect.left) / rect.width) * PITCH_WIDTH,
    y: ((clientY - rect.top) / rect.height) * PITCH_HEIGHT,
  };
}

export function EventPitchMap({
  events,
  metadata,
  selectedTeam,
  selectedEventId,
  onSelectEvent,
}: EventPitchMapProps) {
  const [showAll, setShowAll] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const whoscoredEvents = useMemo(
    () => events.filter((e) => e.source === 'whoscored'),
    [events],
  );

  const isTruncated =
    whoscoredEvents.length > DEFAULT_MAX_PITCH_EVENTS && !showAll;

  const visibleEvents = useMemo(() => {
    const base = isTruncated
      ? whoscoredEvents.slice(0, DEFAULT_MAX_PITCH_EVENTS)
      : whoscoredEvents;

    if (!selectedEventId || !isTruncated) {
      return base;
    }

    const selectedInBase = base.some((e) => String(e.id) === selectedEventId);
    if (selectedInBase) {
      return base;
    }

    const selectedEvent = whoscoredEvents.find(
      (e) => String(e.id) === selectedEventId,
    );
    return selectedEvent ? [...base, selectedEvent] : base;
  }, [whoscoredEvents, isTruncated, selectedEventId]);

  const drawItems = useMemo(
    () =>
      buildPitchDrawItems(visibleEvents, metadata.homeTeam.id, selectedTeam),
    [visibleEvents, metadata.homeTeam.id, selectedTeam],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.strokeRect !== 'function') {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = PITCH_WIDTH * dpr;
    canvas.height = PITCH_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawPitchCanvas(ctx, drawItems, selectedEventId);
  }, [drawItems, selectedEventId]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const pt = getPitchCoordsFromPointer(canvas, e.clientX, e.clientY);
    if (!pt) {
      onSelectEvent(null);
      return;
    }
    const hitId = hitTestPitchEvent(
      drawItems,
      pt.x,
      pt.y,
      DEFAULT_HIT_RADIUS,
      selectedEventId,
    );
    onSelectEvent(
      hitId === null ? null : hitId === selectedEventId ? null : hitId,
    );
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const pt = getPitchCoordsFromPointer(canvas, e.clientX, e.clientY);
    if (!pt) {
      canvas.style.cursor = 'default';
      return;
    }
    const hitId = hitTestPitchEvent(
      drawItems,
      pt.x,
      pt.y,
      DEFAULT_HIT_RADIUS,
      selectedEventId,
    );
    canvas.style.cursor = hitId ? 'pointer' : 'default';
  };

  const handleCanvasMouseLeave = () => {
    if (canvasRef.current) {
      canvasRef.current.style.cursor = 'default';
    }
  };

  const directionLabel =
    selectedTeam === 'all'
      ? `← ${metadata.awayTeam.name} | ${metadata.homeTeam.name} →`
      : '攻撃方向 →';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <span className="font-medium text-slate-200">{directionLabel}</span>
        {whoscoredEvents.length > DEFAULT_MAX_PITCH_EVENTS && (
          <div className="flex items-center gap-2">
            {isTruncated && (
              <span className="text-amber-300">
                {whoscoredEvents.length}件中 {DEFAULT_MAX_PITCH_EVENTS}
                件を表示中（選手や種別で絞り込むと見やすくなります）
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              {showAll ? `${DEFAULT_MAX_PITCH_EVENTS}件に戻す` : 'すべて表示'}
            </button>
          </div>
        )}
      </div>

      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Event Pitch Map"
        data-rendered-count={visibleEvents.length}
        data-selected-event-id={selectedEventId ?? ''}
        className="block w-full aspect-[600/390] rounded-md border border-slate-700 bg-[#132A1C]"
        onClick={handleCanvasClick}
        onMouseMove={handleCanvasMouseMove}
        onMouseLeave={handleCanvasMouseLeave}
      />
    </div>
  );
}
