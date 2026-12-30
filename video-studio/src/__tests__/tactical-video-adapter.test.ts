import { describe, expect, it } from 'vitest';
import { calculateUnifiedTotalDuration } from '@/lib/tactical/engine/slide-timing';
import type { AnyCanvasRenderingContext2D } from '@/lib/tactical/export/renderers/renderer-context';
import type { TacticalExportSharePayload } from '@/lib/tactical/export/share-payload';
import { renderTacticalPhaseFrameToCanvas } from '@/lib/tactical/export/tactical-phase-frame-renderer';
import { toScreenNormCoord } from '@/lib/types/tactical/branded';
import {
  createXBoundaryBox,
  DEFAULT_BOUNDARY_BOX_16_9,
} from '@/lib/types/tactical/pitch-config';
import sampleProject25d from '../sample-project-25d.json';
import {
  MAX_RENDER_BASE_EDGE,
  resolveFramePitchTransformOverride,
  resolveTacticalVideoMetadata,
} from '../tactical-video-adapter';

function createBaseSharePayload(
  overrides: Partial<TacticalExportSharePayload> = {},
): TacticalExportSharePayload {
  return {
    version: 1,
    createdAt: 1700000000000,
    title: 'Test Share Tactical',
    orientation: 'horizontal',
    aspectRatio: '4:5',
    boundaryBox: null,
    pitchTransform: {
      panX: 0,
      panY: 0,
      zoom: 1.2,
      tilt: 15,
      yaw: 0,
      isLocked: false,
    },
    directorCamera: null,
    screenBackground: null,
    teamVisibility: 'home',
    resolution: '2k',
    exportFps: 60,
    photos: { 'p-1': 'data:image/png;base64,AAAA' },
    scenes: [
      {
        id: 's-1',
        name: 'Slide 1',
        players: [
          {
            id: 'p-1',
            name: 'Player 1',
            number: 10,
            team: 'home',
            x: toScreenNormCoord(50),
            y: toScreenNormCoord(50),
          },
        ],
        ball: {
          x: toScreenNormCoord(52),
          y: toScreenNormCoord(48),
          visible: true,
        },
        arrows: [],
        zones: [],
        texts: [],
        transitionDurationMs: 1000,
        pauseMs: 500,
        easing: 'ease-in-out',
      },
    ],
    ...overrides,
  };
}

function createRecordingCanvasContext(): {
  ctx: AnyCanvasRenderingContext2D;
  arcCalls: Array<{ x: number; y: number; r: number }>;
} {
  const arcCalls: Array<{ x: number; y: number; r: number }> = [];
  const noop = () => undefined;
  const gradient = { addColorStop: noop };
  const ctx = {
    canvas: { width: 1920, height: 1080 },
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: (x: number, y: number, r: number) => {
      arcCalls.push({ x, y, r });
    },
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    transform: noop,
    setTransform: noop,
    resetTransform: noop,
    setLineDash: noop,
    getLineDash: () => [],
    fillText: noop,
    strokeText: noop,
    measureText: () => ({ width: 0 }),
    drawImage: noop,
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
    getImageData: () => ({
      data: new Uint8ClampedArray(4),
      width: 1,
      height: 1,
    }),
    putImageData: noop,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
  } as unknown as AnyCanvasRenderingContext2D;
  return { ctx, arcCalls };
}

describe('resolveTacticalVideoMetadata', () => {
  it('resolves Studio/Share payload with native 2.5D 4:5 canvas for 2k resolution, 60fps, photos, teamVisibility, and pitchTransform', () => {
    const payload = createBaseSharePayload();
    const meta = resolveTacticalVideoMetadata(payload);

    expect(meta.width).toBe(1440);
    expect(meta.height).toBe(1800);
    expect(meta.renderBaseWidth).toBe(1440);
    expect(meta.renderBaseHeight).toBe(1800);
    expect(meta.fps).toBe(60);
    expect(meta.resolution).toBe('2k');
    expect(meta.teamVisibility).toBe('home');
    expect(meta.photos).toEqual({ 'p-1': 'data:image/png;base64,AAAA' });
    expect(meta.pitchTransform).toEqual(payload.pitchTransform);
  });

  it('uses canonical 16:9 dimensions when uncropped in classic_2d mode regardless of aspectRatio', () => {
    for (const aspectRatio of ['4:5', '16:9', '9:16', '1:1'] as const) {
      for (const boundaryBox of [null, DEFAULT_BOUNDARY_BOX_16_9]) {
        const meta1080 = resolveTacticalVideoMetadata(
          createBaseSharePayload({
            aspectRatio,
            resolution: '1080p',
            boundaryBox,
            videoPreset: {
              renderMode: 'classic_2d',
              theme: 'blue_charcoal_v2',
              cameraPreset: 'auto_cinematic',
              autoSlideLabelCard: false,
            },
          }),
        );
        expect([meta1080.width, meta1080.height]).toEqual([1920, 1080]);
        expect(meta1080.renderBaseWidth).toBe(meta1080.width);
        expect(meta1080.renderBaseHeight).toBe(meta1080.height);

        const meta2k = resolveTacticalVideoMetadata(
          createBaseSharePayload({
            aspectRatio,
            resolution: '2k',
            boundaryBox,
            videoPreset: {
              renderMode: 'classic_2d',
              theme: 'blue_charcoal_v2',
              cameraPreset: 'auto_cinematic',
              autoSlideLabelCard: false,
            },
          }),
        );
        expect([meta2k.width, meta2k.height]).toEqual([2560, 1440]);
        expect(meta2k.renderBaseWidth).toBe(meta2k.width);
        expect(meta2k.renderBaseHeight).toBe(meta2k.height);
      }
    }
  });

  it('computes preset boundary crops and scaled 16:9 crops while keeping renderBase at 16:9', () => {
    const cases: Array<{
      name: string;
      boundaryBox: NonNullable<TacticalExportSharePayload['boundaryBox']>;
      expected1080: [number, number];
      expected2k: [number, number];
    }> = [
      {
        name: '4:5 preset',
        boundaryBox: createXBoundaryBox('4:5'),
        expected1080: [1080, 1352],
        expected2k: [1440, 1800],
      },
      {
        name: '9:16 preset',
        boundaryBox: createXBoundaryBox('9:16'),
        expected1080: [1080, 1920],
        expected2k: [1440, 2560],
      },
      {
        name: '1:1 preset',
        boundaryBox: createXBoundaryBox('1:1'),
        expected1080: [1080, 1080],
        expected2k: [1440, 1440],
      },
      {
        name: 'scaled 16:9',
        boundaryBox: { x: 10, y: 10, width: 80, height: 80, enabled: true },
        expected1080: [1920, 1080],
        expected2k: [2560, 1440],
      },
    ];

    for (const c of cases) {
      const meta1080 = resolveTacticalVideoMetadata(
        createBaseSharePayload({
          resolution: '1080p',
          boundaryBox: c.boundaryBox,
        }),
      );
      expect([meta1080.width, meta1080.height], c.name).toEqual(c.expected1080);
      expect(
        Math.abs(meta1080.renderBaseWidth / meta1080.renderBaseHeight - 16 / 9),
        c.name,
      ).toBeLessThan(0.02);

      const meta2k = resolveTacticalVideoMetadata(
        createBaseSharePayload({
          resolution: '2k',
          boundaryBox: c.boundaryBox,
        }),
      );
      expect([meta2k.width, meta2k.height], c.name).toEqual(c.expected2k);
      expect(
        Math.abs(meta2k.renderBaseWidth / meta2k.renderBaseHeight - 16 / 9),
        c.name,
      ).toBeLessThan(0.02);
    }
  });

  it('supports free crop (60% x 70%) with 8px alignment and preserved aspect ratio', () => {
    const boundaryBox = { x: 20, y: 15, width: 60, height: 70, enabled: true };

    const meta1080 = resolveTacticalVideoMetadata(
      createBaseSharePayload({ resolution: '1080p', boundaryBox }),
    );
    expect([meta1080.width, meta1080.height]).toEqual([1648, 1080]);
    expect(meta1080.width % 8).toBe(0);
    expect(meta1080.height % 8).toBe(0);
    expect(
      Math.abs(meta1080.renderBaseWidth / meta1080.renderBaseHeight - 16 / 9),
    ).toBeLessThan(0.02);

    const meta2k = resolveTacticalVideoMetadata(
      createBaseSharePayload({ resolution: '2k', boundaryBox }),
    );
    expect([meta2k.width, meta2k.height]).toEqual([2192, 1440]);
    expect(meta2k.width % 8).toBe(0);
    expect(meta2k.height % 8).toBe(0);
    expect(
      Math.abs(meta2k.renderBaseWidth / meta2k.renderBaseHeight - 16 / 9),
    ).toBeLessThan(0.02);
  });

  it('clamps renderBase edges to MAX_RENDER_BASE_EDGE for tiny crops while preserving 16:9', () => {
    const meta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        resolution: '1080p',
        boundaryBox: { x: 45, y: 45, width: 10, height: 10, enabled: true },
      }),
    );

    expect(
      Math.max(meta.renderBaseWidth, meta.renderBaseHeight),
    ).toBeLessThanOrEqual(MAX_RENDER_BASE_EDGE);
    expect(
      Math.abs(meta.renderBaseWidth / meta.renderBaseHeight - 16 / 9),
    ).toBeLessThan(0.02);
  });

  it('treats disabled custom boundaryBox as uncropped and uses native 2.5D dimensions', () => {
    const meta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        resolution: '1080p',
        boundaryBox: { x: 27.5, y: 0, width: 45, height: 100, enabled: false },
      }),
    );

    expect(meta.boundaryBox).toBeNull();
    expect([meta.width, meta.height]).toEqual([1080, 1350]);
  });

  it('supports DomainTacticalProject format (sample-project-25d.json) at native 4:5 1080x1350', () => {
    const meta = resolveTacticalVideoMetadata(sampleProject25d);

    expect(meta.width).toBe(1080);
    expect(meta.height).toBe(1350);
    expect(meta.renderBaseWidth).toBe(1080);
    expect(meta.renderBaseHeight).toBe(1350);
    expect(meta.fps).toBe(60);
    expect(meta.resolution).toBe('1080p');
    expect(meta.teamVisibility).toBe('both');
    expect(meta.photos).toEqual({});
  });

  it('computes durationInFrames including directorCamera globalKeyframes', () => {
    const payload = createBaseSharePayload({
      directorCamera: {
        enabled: true,
        globalKeyframes: [
          { id: 'k1', timeMs: 0, tilt: 0, yaw: 0 },
          { id: 'k2', timeMs: 4000, tilt: 20, yaw: 0 },
        ],
        actionCues: [],
      },
    });
    const meta = resolveTacticalVideoMetadata(payload);
    const expectedMs = Math.max(
      calculateUnifiedTotalDuration(meta.phase.slides),
      4000,
    );
    expect(meta.durationInFrames).toBe(
      Math.max(1, Math.ceil((expectedMs / 1000) * meta.fps)),
    );
  });

  it('preserves pitchTransform without overwriting it with undefined', () => {
    const slideTransform = {
      panX: 10,
      panY: -5,
      zoom: 1.4,
      tilt: 25,
      yaw: 5,
      isLocked: false,
    };
    const meta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        pitchTransform: slideTransform,
      }),
    );

    expect(meta.pitchTransform).toEqual(slideTransform);
  });

  it('resolves frame pitchTransform override prioritizing slide transforms and directorCamera', () => {
    const fallback = {
      panX: 0,
      panY: 0,
      zoom: 1.2,
      tilt: 15,
      yaw: 0,
      isLocked: false,
    };

    const metaWithSlideTransform = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        pitchTransform: fallback,
      }),
    );
    const phaseWithSlideTransform = {
      ...metaWithSlideTransform.phase,
      slides: metaWithSlideTransform.phase.slides.map((s) => ({
        ...s,
        pitchTransform: { ...fallback, zoom: 1.5 },
      })),
      directorCamera: undefined,
    };
    expect(
      resolveFramePitchTransformOverride(phaseWithSlideTransform, fallback),
    ).toBeNull();

    const phaseWithDirectorCamera = {
      ...metaWithSlideTransform.phase,
      slides: metaWithSlideTransform.phase.slides.map((s) => ({
        ...s,
        pitchTransform: undefined,
      })),
      directorCamera: {
        enabled: true,
        globalKeyframes: [{ id: 'k1', timeMs: 0, tilt: 0, yaw: 0 }],
        actionCues: [],
      },
    };
    expect(
      resolveFramePitchTransformOverride(phaseWithDirectorCamera, fallback),
    ).toBeNull();

    const phaseFallbackOnly = {
      ...metaWithSlideTransform.phase,
      slides: metaWithSlideTransform.phase.slides.map((s) => ({
        ...s,
        pitchTransform: undefined,
      })),
      directorCamera: undefined,
    };
    expect(
      resolveFramePitchTransformOverride(phaseFallbackOnly, fallback),
    ).toEqual(fallback);
  });

  it('matches Footics 16:9 preview player X coordinate for 4:5 aspectRatio with default 16:9 boundary', () => {
    const payload = createBaseSharePayload({
      aspectRatio: '4:5',
      resolution: '1080p',
      boundaryBox: DEFAULT_BOUNDARY_BOX_16_9,
      pitchTransform: null,
      videoPreset: {
        renderMode: 'classic_2d',
        theme: 'blue_charcoal_v2',
        cameraPreset: 'auto_cinematic',
        autoSlideLabelCard: false,
      },
      scenes: [
        {
          id: 's-1',
          name: 'Slide 1',
          players: [
            {
              id: 'p-1',
              name: 'Left Player',
              number: 7,
              team: 'home',
              x: toScreenNormCoord(30),
              y: toScreenNormCoord(50),
            },
          ],
          ball: {
            x: toScreenNormCoord(50),
            y: toScreenNormCoord(50),
            visible: false,
          },
          arrows: [],
          zones: [],
          texts: [],
          transitionDurationMs: 1000,
          pauseMs: 500,
          easing: 'ease-in-out',
        },
      ],
    });
    const meta = resolveTacticalVideoMetadata(payload);
    const { ctx, arcCalls } = createRecordingCanvasContext();

    renderTacticalPhaseFrameToCanvas({
      ctx,
      phase: meta.phase,
      timeMs: 0,
      width: meta.width,
      height: meta.height,
      baseWidth: meta.renderBaseWidth,
      baseHeight: meta.renderBaseHeight,
      aspectRatio: meta.phase.aspectRatio,
      boundaryBox: meta.boundaryBox,
      pitchAppearance: meta.pitchAppearance,
      screenBackground: meta.screenBackground ?? undefined,
      teamVisibility: meta.teamVisibility,
      pitchTransform: null,
      applyEffects: false,
    });

    const expectedX = 1920 * 0.3;
    const matched = arcCalls.some((call) => Math.abs(call.x - expectedX) < 1);
    expect(matched).toBe(true);
  });

  it('defaults videoPreset to tactical_25d for unspecified Share payload and sample-project-25d.json', () => {
    const shareMeta = resolveTacticalVideoMetadata(
      createBaseSharePayload({ resolution: '1080p' }),
    );
    expect(shareMeta.renderMode).toBe('tactical_25d');
    expect(shareMeta.visualTheme).toBe('blue_charcoal_v2');
    expect(shareMeta.cameraPreset).toBe('auto_cinematic');
    expect(shareMeta.brand).toEqual({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: true,
      showPitchWatermark: false,
    });
    expect(shareMeta.autoSlideLabelCard).toBe(false);
    expect(shareMeta.overlayOverrides).toBeNull();
    expect([shareMeta.width, shareMeta.height]).toEqual([1080, 1350]);

    const projectMeta = resolveTacticalVideoMetadata(sampleProject25d);
    expect(projectMeta.renderMode).toBe('tactical_25d');
    expect(projectMeta.overlayOverrides).toBeNull();
    expect([projectMeta.width, projectMeta.height]).toEqual([1080, 1350]);
  });

  it('resolves native 2.5D dimensions across all aspect ratios and resolutions when uncropped', () => {
    const expected: Array<{
      aspectRatio: '4:5' | '9:16' | '16:9' | '1:1';
      resolution: '1080p' | '2k';
      dims: [number, number];
    }> = [
      { aspectRatio: '4:5', resolution: '1080p', dims: [1080, 1350] },
      { aspectRatio: '4:5', resolution: '2k', dims: [1440, 1800] },
      { aspectRatio: '9:16', resolution: '1080p', dims: [1080, 1920] },
      { aspectRatio: '9:16', resolution: '2k', dims: [1440, 2560] },
      { aspectRatio: '16:9', resolution: '1080p', dims: [1920, 1080] },
      { aspectRatio: '16:9', resolution: '2k', dims: [2560, 1440] },
      { aspectRatio: '1:1', resolution: '1080p', dims: [1080, 1080] },
      { aspectRatio: '1:1', resolution: '2k', dims: [1440, 1440] },
    ];

    for (const c of expected) {
      const meta = resolveTacticalVideoMetadata(
        createBaseSharePayload({
          aspectRatio: c.aspectRatio,
          resolution: c.resolution,
          boundaryBox: null,
          videoPreset: {
            renderMode: 'tactical_25d',
            theme: 'blue_charcoal_v2',
            cameraPreset: 'auto_cinematic',
            autoSlideLabelCard: false,
          },
        }),
      );
      expect(meta.renderMode).toBe('tactical_25d');
      expect(
        [meta.width, meta.height],
        `${c.aspectRatio} ${c.resolution}`,
      ).toEqual(c.dims);
      expect(meta.renderBaseWidth).toBe(c.dims[0]);
      expect(meta.renderBaseHeight).toBe(c.dims[1]);
    }
  });

  it('prefers explicit custom boundaryBox crop over native 2.5D dimensions', () => {
    const meta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        aspectRatio: '4:5',
        resolution: '1080p',
        boundaryBox: { x: 20, y: 15, width: 60, height: 70, enabled: true },
        videoPreset: {
          renderMode: 'tactical_25d',
          theme: 'blue_charcoal_v2',
          cameraPreset: 'auto_cinematic',
          autoSlideLabelCard: false,
        },
      }),
    );

    expect(meta.renderMode).toBe('tactical_25d');
    expect(meta.boundaryBox).not.toBeNull();
    expect([meta.width, meta.height]).toEqual([1648, 1080]);
  });

  it('overrides project.videoPreset with phase.videoPreset and propagates brand, autoSlideLabelCard, and overlayOverrides', () => {
    const basePhase = sampleProject25d.phases[0];
    if (!basePhase) {
      throw new Error('sample-project-25d.json must contain a phase');
    }
    const projectWithOverride = {
      ...sampleProject25d,
      videoPreset: {
        renderMode: 'classic_2d' as const,
        theme: 'blue_charcoal_v2' as const,
        cameraPreset: 'static_tilt' as const,
        brand: { prefix: 'ol', rest: 'd', visible: false },
        autoSlideLabelCard: false,
      },
      phases: [
        {
          ...basePhase,
          aspectRatio: '4:5' as const,
          boundaryBox: DEFAULT_BOUNDARY_BOX_16_9,
          videoPreset: {
            renderMode: 'tactical_25d' as const,
            theme: 'blue_charcoal_v2' as const,
            cameraPreset: 'director_track' as const,
            brand: { prefix: 'ne', rest: 'w', visible: true },
            autoSlideLabelCard: true,
          },
        },
      ],
    };

    const projectMeta = resolveTacticalVideoMetadata(projectWithOverride);
    expect(projectMeta.renderMode).toBe('tactical_25d');
    expect(projectMeta.cameraPreset).toBe('director_track');
    expect(projectMeta.brand).toEqual({
      prefix: 'ne',
      rest: 'w',
      visible: true,
      showCornerLogo: true,
      showPitchWatermark: false,
    });
    expect(projectMeta.autoSlideLabelCard).toBe(true);
    expect([projectMeta.width, projectMeta.height]).toEqual([1080, 1350]);
    expect(projectMeta.overlayOverrides).toBeNull();

    const overlayOverrides = {
      camera: [{ timeSec: 0, rotateX: 30, rotateZ: 0, scale: 1, tx: 0, ty: 0 }],
    };
    const shareMeta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        videoPreset: {
          renderMode: 'tactical_25d',
          theme: 'blue_charcoal_v2',
          cameraPreset: 'static_tilt',
          brand: { prefix: 'wa', rest: 'ta', visible: true },
          autoSlideLabelCard: true,
        },
        overlayOverrides,
      }),
    );
    expect(shareMeta.overlayOverrides).toEqual(overlayOverrides);
    expect(shareMeta.autoSlideLabelCard).toBe(true);
    expect(shareMeta.brand).toEqual({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: true,
      showPitchWatermark: false,
    });
  });

  it('resolves brand showCornerLogo and showPitchWatermark with visible=false backward compatibility', () => {
    const defaultMeta = resolveTacticalVideoMetadata(createBaseSharePayload());
    expect(defaultMeta.brand).toEqual({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: true,
      showPitchWatermark: false,
    });

    const hiddenMeta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        videoPreset: {
          renderMode: 'tactical_25d',
          theme: 'blue_charcoal_v2',
          cameraPreset: 'static_tilt',
          brand: {
            prefix: 'wa',
            rest: 'ta',
            visible: false,
            showCornerLogo: true,
            showPitchWatermark: true,
          },
          autoSlideLabelCard: false,
        },
      }),
    );
    expect(hiddenMeta.brand).toEqual({
      prefix: 'wa',
      rest: 'ta',
      visible: false,
      showCornerLogo: false,
      showPitchWatermark: false,
    });

    const splitMeta = resolveTacticalVideoMetadata(
      createBaseSharePayload({
        videoPreset: {
          renderMode: 'tactical_25d',
          theme: 'blue_charcoal_v2',
          cameraPreset: 'static_tilt',
          brand: {
            prefix: 'wa',
            rest: 'ta',
            visible: true,
            showCornerLogo: false,
            showPitchWatermark: true,
          },
          autoSlideLabelCard: false,
        },
      }),
    );
    expect(splitMeta.brand).toEqual({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: false,
      showPitchWatermark: true,
    });
  });
});
