import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import type { BoundaryBox } from '@/lib/types/tactical-unified';
import {
  _resetPitchCache,
  _resetSharedOffscreenCanvas,
  renderTacticalPhaseFrameToCanvas,
} from '../tactical-phase-frame-renderer';

function createMockCtx() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    clip: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn(() => ({ width: 20 })),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    transform: vi.fn(),
    setTransform: vi.fn(),
    setLineDash: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    drawImage: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createPattern: vi.fn(() => null),
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
  } as unknown as CanvasRenderingContext2D;
}

const minimalPhase: DomainTacticalPhase = {
  id: 'phase-1',
  name: 'Phase 1',
  aspectRatio: '4:5',
  slides: [
    {
      id: 'slide-1',
      name: 'Slide 1',
      duration: 2000,
      players: [],
      arrows: [],
      zones: [],
      texts: [],
      ball: { x: 50, y: 50 },
    },
  ],
} as unknown as DomainTacticalPhase;

describe('renderTacticalPhaseFrameToCanvas boundaryBox scaling', () => {
  beforeEach(() => {
    _resetPitchCache();
    _resetSharedOffscreenCanvas();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() =>
      createMockCtx(),
    );
  });

  afterEach(() => {
    _resetPitchCache();
    _resetSharedOffscreenCanvas();
    vi.restoreAllMocks();
  });

  it('derives canonicalW/canonicalH from boundaryBox percentages when baseWidth/baseHeight are omitted', () => {
    const ctx = createMockCtx();
    const boundaryBox: BoundaryBox = {
      x: 10,
      y: 10,
      width: 50,
      height: 50,
      enabled: true,
    };

    renderTacticalPhaseFrameToCanvas({
      ctx,
      phase: minimalPhase,
      timeMs: 0,
      width: 540,
      height: 675,
      boundaryBox,
    });

    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    const drawCall = (ctx.drawImage as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(drawCall.slice(1)).toEqual([108, 135, 540, 675, 0, 0, 540, 675]);
  });

  it('uses explicit baseWidth/baseHeight when provided instead of reverse-calculating', () => {
    const ctx = createMockCtx();
    const boundaryBox: BoundaryBox = {
      x: 10,
      y: 10,
      width: 50,
      height: 50,
      enabled: true,
    };

    renderTacticalPhaseFrameToCanvas({
      ctx,
      phase: minimalPhase,
      timeMs: 0,
      width: 540,
      height: 675,
      baseWidth: 1440,
      baseHeight: 1800,
      boundaryBox,
    });

    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    const drawCall = (ctx.drawImage as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(drawCall.slice(1)).toEqual([144, 180, 720, 900, 0, 0, 540, 675]);
  });
});
