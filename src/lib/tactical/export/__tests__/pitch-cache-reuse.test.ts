import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toMilliseconds } from '@/lib/types/tactical/branded';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import type { PitchTransform } from '@/lib/types/tactical-unified';
import type { AnyCanvasRenderingContext2D } from '../renderers/renderer-context';
import {
  _resetPitchCache,
  renderTacticalPhaseFrameToCanvas,
} from '../tactical-phase-frame-renderer';

interface FakeCanvasInstance {
  width: number;
  height: number;
  clearRectCalls: number;
  drawImageCalls: number;
  getContext: () => AnyCanvasRenderingContext2D;
}

function createFake2DContext(onEvent?: {
  onClearRect?: () => void;
  onDrawImage?: () => void;
}): AnyCanvasRenderingContext2D {
  const ctx: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
    clearRect: () => onEvent?.onClearRect?.(),
    fillRect: () => {},
    strokeRect: () => {},
    drawImage: () => onEvent?.onDrawImage?.(),
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    rect: () => {},
    clip: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    fill: () => {},
    stroke: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    setTransform: () => {},
    setLineDash: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: () => ({ width: 0 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createPattern: () => null,
    roundRect: () => {},
  };
  return ctx as unknown as AnyCanvasRenderingContext2D;
}

function createMinimalPhase(): DomainTacticalPhase {
  return {
    id: 'phase-pitch-cache-test',
    title: 'Pitch Cache Test',
    aspectRatio: '16:9',
    slides: [
      {
        id: 'slide-1',
        name: 'Slide 1',
        durationMs: toMilliseconds(1000),
        pauseDurationMs: toMilliseconds(0),
        players: [],
        arrows: [],
        zones: [],
        texts: [],
        images: [],
        ball: { x: 0.5, y: 0.5 },
        showBall: false,
      },
    ],
  } as unknown as DomainTacticalPhase;
}

function makeTransform(zoom: number): PitchTransform {
  return {
    zoom,
    panX: 0,
    panY: 0,
    tilt: 0,
    yaw: 90,
    isLocked: false,
  };
}

describe('pitchCache canvas reuse and release', () => {
  let createdCanvases: FakeCanvasInstance[] = [];
  const originalOffscreenCanvas = globalThis.OffscreenCanvas;

  beforeEach(() => {
    createdCanvases = [];
    _resetPitchCache();

    class FakeOffscreenCanvas {
      width: number;
      height: number;
      clearRectCalls = 0;
      drawImageCalls = 0;
      private ctx: AnyCanvasRenderingContext2D;

      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.ctx = createFake2DContext({
          onClearRect: () => {
            this.clearRectCalls += 1;
          },
          onDrawImage: () => {
            this.drawImageCalls += 1;
          },
        });
        createdCanvases.push(this);
      }

      getContext() {
        return this.ctx;
      }
    }

    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  });

  afterEach(() => {
    _resetPitchCache();
    vi.stubGlobal('OffscreenCanvas', originalOffscreenCanvas);
  });

  it('case 1: reuses a single canvas with clearRect when zoom changes at the same resolution', () => {
    const phase = createMinimalPhase();
    const targetCtx = createFake2DContext();

    for (let i = 0; i < 5; i += 1) {
      renderTacticalPhaseFrameToCanvas({
        ctx: targetCtx,
        phase,
        timeMs: 0,
        width: 1920,
        height: 1080,
        pitchTransform: makeTransform(1 + i * 0.1),
      });
    }

    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0].clearRectCalls).toBe(4);
    expect(createdCanvases[0].width).toBe(1920);
    expect(createdCanvases[0].height).toBe(1080);
  });

  it('case 2: hits cache via drawImage without clearRect for identical cacheKey', () => {
    const phase = createMinimalPhase();
    let targetDrawImageCalls = 0;
    const targetCtx = createFake2DContext({
      onDrawImage: () => {
        targetDrawImageCalls += 1;
      },
    });
    const transform = makeTransform(1.2);

    renderTacticalPhaseFrameToCanvas({
      ctx: targetCtx,
      phase,
      timeMs: 0,
      width: 1920,
      height: 1080,
      pitchTransform: transform,
    });
    renderTacticalPhaseFrameToCanvas({
      ctx: targetCtx,
      phase,
      timeMs: 0,
      width: 1920,
      height: 1080,
      pitchTransform: transform,
    });

    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0].clearRectCalls).toBe(0);
    expect(targetDrawImageCalls).toBeGreaterThanOrEqual(2);
  });

  it('case 3: releases old canvas (width/height = 0) and creates a new canvas on resolution change', () => {
    const phase = createMinimalPhase();
    const targetCtx = createFake2DContext();

    renderTacticalPhaseFrameToCanvas({
      ctx: targetCtx,
      phase,
      timeMs: 0,
      width: 1920,
      height: 1080,
    });
    renderTacticalPhaseFrameToCanvas({
      ctx: targetCtx,
      phase,
      timeMs: 0,
      width: 1080,
      height: 1920,
    });

    expect(createdCanvases).toHaveLength(2);
    expect(createdCanvases[0].width).toBe(0);
    expect(createdCanvases[0].height).toBe(0);
    expect(createdCanvases[1].width).toBe(1080);
    expect(createdCanvases[1].height).toBe(1920);
  });

  it('case 4: _resetPitchCache zeroes held canvas dimensions and forces recreation on next draw', () => {
    const phase = createMinimalPhase();
    const targetCtx = createFake2DContext();

    renderTacticalPhaseFrameToCanvas({
      ctx: targetCtx,
      phase,
      timeMs: 0,
      width: 1920,
      height: 1080,
    });
    expect(createdCanvases).toHaveLength(1);

    _resetPitchCache();
    expect(createdCanvases[0].width).toBe(0);
    expect(createdCanvases[0].height).toBe(0);

    renderTacticalPhaseFrameToCanvas({
      ctx: targetCtx,
      phase,
      timeMs: 0,
      width: 1920,
      height: 1080,
    });
    expect(createdCanvases).toHaveLength(2);
    expect(createdCanvases[1].width).toBe(1920);
    expect(createdCanvases[1].height).toBe(1080);
  });
});
