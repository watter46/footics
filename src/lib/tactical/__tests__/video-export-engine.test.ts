import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportPngBlob } from '@/features/tactical-unified/hooks/konva-export-helpers';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { DomainSlide } from '@/lib/types/tactical/domain-hierarchy';
import { normalizePhases } from '../acl/slide-normalizer';
import type { AnyCanvasRenderingContext2D } from '../export/renderers/renderer-context';
import { isPauseFrame } from '../export/tactical-frame-effects';
import { renderTacticalPhaseFrameToCanvas } from '../export/tactical-phase-frame-renderer';
import {
  calculateBoundaryCrop,
  createVideoExportWorker,
  exportTacticalVideo,
  exportVideoDirect,
  exportVideoWithMediabunny,
  exportVideoWithWorker,
  getSupportedH264Codec,
  getSupportedH264EncoderConfig,
  getSupportedVP9Codec,
  getSupportedVP9EncoderConfig,
} from '../export/video-export-engine';

const mediabunnySpies = vi.hoisted(() => ({
  canvasSourceConfigs: [] as Array<Record<string, unknown>>,
  addVideoTrackCalls: [] as Array<{ track: unknown; options?: unknown }>,
  canvasSourceCanvases: [] as unknown[],
}));

vi.mock('mediabunny', () => {
  class MockBufferTarget {
    buffer: ArrayBuffer | null = null;
  }

  class MockOutput {
    options: any;
    tracks: any[] = [];
    state = 'pending';

    constructor(options: any) {
      this.options = options;
    }

    addVideoTrack(track: any, options?: any) {
      this.tracks.push(track);
      mediabunnySpies.addVideoTrackCalls.push({ track, options });
      return track;
    }

    async start() {
      this.state = 'started';
      return Promise.resolve();
    }

    async finalize() {
      this.state = 'finalized';
      this.options.target.buffer = new Uint8Array([0, 1, 2, 3]).buffer;
      return Promise.resolve();
    }

    async cancel() {
      this.state = 'canceled';
      return Promise.resolve();
    }
  }

  class MockCanvasSource {
    canvas: any;
    config: any;
    frames: Array<{ timestamp: number; duration?: number }> = [];

    constructor(canvas: any, config: any) {
      this.canvas = canvas;
      this.config = config;
      mediabunnySpies.canvasSourceConfigs.push(config);
      mediabunnySpies.canvasSourceCanvases.push(canvas);
    }

    async add(timestamp: number, duration?: number) {
      this.frames.push({ timestamp, duration });
      return Promise.resolve();
    }
  }

  class MockMp4OutputFormat {}
  class MockWebMOutputFormat {}

  return {
    BufferTarget: MockBufferTarget,
    Output: MockOutput,
    CanvasSource: MockCanvasSource,
    Mp4OutputFormat: MockMp4OutputFormat,
    WebMOutputFormat: MockWebMOutputFormat,
  };
});

describe('video-export-engine & pipeline', () => {
  beforeEach(() => {
    mediabunnySpies.canvasSourceConfigs.length = 0;
    mediabunnySpies.addVideoTrackCalls.length = 0;
    mediabunnySpies.canvasSourceCanvases.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => {
        return createMockCanvasContext() as unknown as RenderingContext;
      },
    );
    if (typeof OffscreenCanvas !== 'undefined') {
      vi.spyOn(OffscreenCanvas.prototype, 'getContext').mockImplementation(
        () => {
          return createMockCanvasContext() as unknown as OffscreenCanvasRenderingContext2D;
        },
      );
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('calculateBoundaryCrop', () => {
    it('returns full stage dimensions snapped to even numbers when boundary box is disabled', () => {
      const crop = calculateBoundaryCrop(null, 2560, 1440, 1);
      expect(crop.isCropped).toBe(false);
      expect(crop.exportWidth).toBe(2560);
      expect(crop.exportHeight).toBe(1440);
      expect(crop.exportWidth % 2).toBe(0);
      expect(crop.exportHeight % 2).toBe(0);
    });

    it('calculates cropped dimensions and snaps odd numbers to even integers', () => {
      const crop = calculateBoundaryCrop(
        {
          enabled: true,
          x: 10,
          y: 20,
          width: 50,
          height: 33,
        },
        2560,
        1441,
        1,
      );

      expect(crop.isCropped).toBe(true);
      expect(crop.cropX).toBe(256);
      expect(crop.exportWidth % 2).toBe(0);
      expect(crop.exportHeight % 2).toBe(0);
      expect(crop.exportHeight).toBe(480);
    });

    it('enforces minimum dimension safeguard of 64px even', () => {
      const crop = calculateBoundaryCrop(
        {
          enabled: true,
          x: 0,
          y: 0,
          width: 1,
          height: 1,
        },
        100,
        100,
        1,
      );
      expect(crop.exportWidth).toBe(64);
      expect(crop.exportHeight).toBe(64);
    });

    it('maintains 4:5 aspect ratio dimensions without stretching to 9:16', () => {
      // 4:5 with stageWidth=1080, stageHeight=1350, scale=2
      const crop = calculateBoundaryCrop(null, 1080, 1350, 2);
      expect(crop.exportWidth).toBe(2160);
      expect(crop.exportHeight).toBe(2704);
      expect(crop.exportWidth / crop.exportHeight).toBeCloseTo(4 / 5, 2);

      // small stage 540x675: baseline guarantees 1080x1352 (snapped to 8px) for scale=1 and scale=1.5, 1440x1800 for scale=2.5
      const cropSmall1 = calculateBoundaryCrop(null, 540, 675, 1);
      expect(cropSmall1.exportWidth).toBe(1080);
      expect(cropSmall1.exportHeight).toBe(1352);

      const cropSmall15 = calculateBoundaryCrop(null, 540, 675, 1.5);
      expect(cropSmall15.exportWidth).toBe(1080);
      expect(cropSmall15.exportHeight).toBe(1352);

      const cropSmall25 = calculateBoundaryCrop(null, 540, 675, 2.5);
      expect(cropSmall25.exportWidth).toBe(1440);
      expect(cropSmall25.exportHeight).toBe(1800);
    });
  });

  describe('getSupportedH264EncoderConfig', () => {
    it('returns null in non-browser or non-WebCodecs environment', async () => {
      const config = await getSupportedH264EncoderConfig(
        1920,
        1080,
        60,
        16_000_000,
      );
      expect(config).toBeNull();
    });

    it('prioritizes prefer-hardware acceleration when VideoEncoder is available', async () => {
      const mockIsConfigSupported = vi
        .fn()
        .mockImplementation((cfg: VideoEncoderConfig) => {
          if (cfg.hardwareAcceleration === 'prefer-hardware') {
            return Promise.resolve({ supported: true, config: cfg });
          }
          return Promise.resolve({ supported: false });
        });

      (globalThis as unknown as { VideoEncoder: unknown }).VideoEncoder = {
        isConfigSupported: mockIsConfigSupported,
      };

      const result = await getSupportedH264EncoderConfig(
        1920,
        1080,
        60,
        16_000_000,
      );

      expect(result).not.toBeNull();
      expect(result?.hardwareAcceleration).toBe('prefer-hardware');
      expect(result?.latencyMode).toBe('quality');
      expect(result?.bitrateMode).toBe('variable');

      delete (globalThis as unknown as { VideoEncoder?: unknown }).VideoEncoder;
    });

    it('returns default fallback codec string when WebCodecs is not supported', async () => {
      const codec = await getSupportedH264Codec(1920, 1080, 60, 16_000_000);
      expect(codec).toBe('avc1.64002a');
    });
  });

  describe('getSupportedVP9EncoderConfig', () => {
    it('returns null when VideoEncoder is not available', async () => {
      delete (globalThis as any).VideoEncoder;
      const config = await getSupportedVP9EncoderConfig(
        1920,
        1080,
        60,
        16_000_000,
        true,
      );
      expect(config).toBeNull();
    });

    it('detects VP9 encoder configuration and preserves alpha: keep when requested', async () => {
      const mockIsConfigSupported = vi
        .fn()
        .mockImplementation((cfg: VideoEncoderConfig) => {
          if (cfg.hardwareAcceleration === 'prefer-hardware') {
            return Promise.resolve({ supported: true, config: cfg });
          }
          return Promise.resolve({ supported: false });
        });

      (globalThis as unknown as { VideoEncoder: unknown }).VideoEncoder = {
        isConfigSupported: mockIsConfigSupported,
      };

      const result = await getSupportedVP9EncoderConfig(
        1920,
        1080,
        60,
        16_000_000,
        true,
      );

      expect(result).not.toBeNull();
      expect(result?.alpha).toBe('keep');
      expect(result?.hardwareAcceleration).toBe('prefer-hardware');

      delete (globalThis as unknown as { VideoEncoder?: unknown }).VideoEncoder;
    });

    it('returns fallback VP9 codec string when WebCodecs is not present', async () => {
      const codec = await getSupportedVP9Codec(
        1920,
        1080,
        60,
        16_000_000,
        true,
      );
      expect(codec).toBe('vp09.00.10.08');
    });
  });

  describe('renderTacticalPhaseFrameToCanvas', () => {
    const mockSlide: DomainSlide = {
      id: 'slide-1',
      index: 0,
      transitionDurationMs: 1000,
      pauseMs: 500,
      easing: 'ease-in-out',
      players: [
        {
          id: 'p-1',
          name: 'Palmer',
          shirtNo: '20',
          team: 'home',
          area: 'pitch',
          x: clampToScreenNorm(45),
          y: clampToScreenNorm(40),
          style: {
            markerType: 'circle',
            insideContent: 'number',
            bottomLabel: 'name',
            color: '#2563eb',
            strokeColor: '#ffffff',
            strokeWidth: 2,
            sizeScale: 1,
            numberSizeScale: 1,
            labelSizeScale: 1,
          },
          connectLines: [],
          badges: [],
        },
      ],
      ball: {
        x: clampToScreenNorm(46),
        y: clampToScreenNorm(41),
        visible: true,
      },
      arrows: [
        {
          id: 'a-1',
          annotationType: 'arrow',
          arrowType: 'run',
          curveType: 'straight',
          points: [
            { x: clampToScreenNorm(45), y: clampToScreenNorm(40) },
            { x: clampToScreenNorm(55), y: clampToScreenNorm(30) },
          ],
          color: '#38bdf8',
          strokeWidth: 2,
          dashArray: [],
          startMarker: 'none',
          endMarker: 'arrow',
        },
      ],
      zones: [
        {
          id: 'z-1',
          label: 'Half Space',
          annotationType: 'zone',
          zoneType: 'space',
          shapeType: 'rect',
          x: clampToScreenNorm(30),
          y: clampToScreenNorm(20),
          width: 25,
          height: 30,
          color: '#22c55e',
          opacity: 0.3,
          strokeWidth: 2,
        },
      ],
      texts: [
        {
          id: 't-1',
          annotationType: 'text',
          content: 'Key Space',
          x: clampToScreenNorm(32),
          y: clampToScreenNorm(22),
          fontSize: 16,
          color: '#ffffff',
          bold: false,
          italic: false,
        },
      ],
    };

    it('renders tactical frame onto 2D canvas context without errors in 16:9 and 9:16', () => {
      const ctx = createMockCanvasContext();
      const [phase16x9] = normalizePhases({
        phases: [
          {
            id: 'phase-1',
            name: 'Phase 1',
            slides: [mockSlide],
            aspectRatio: '16:9',
          },
        ],
      });

      // 16:9 Opaque
      expect(() => {
        renderTacticalPhaseFrameToCanvas({
          ctx,
          phase: phase16x9,
          timeMs: 500,
          width: 1920,
          height: 1080,
          aspectRatio: '16:9',
          transparent: false,
        });
      }).not.toThrow();

      expect(ctx.fillRect).toHaveBeenCalled();
      expect(ctx.strokeRect).toHaveBeenCalled();

      // 9:16 Transparent with Boundary Box
      const transparentCtx = createMockCanvasContext();
      const [phase9x16] = normalizePhases({
        phases: [
          {
            id: 'phase-1',
            name: 'Phase 1',
            slides: [mockSlide],
            aspectRatio: '9:16',
          },
        ],
      });
      expect(() => {
        renderTacticalPhaseFrameToCanvas({
          ctx: transparentCtx,
          phase: phase9x16,
          timeMs: 500,
          width: 1080,
          height: 1920,
          aspectRatio: '9:16',
          boundaryBox: {
            enabled: true,
            x: 20,
            y: 20,
            width: 60,
            height: 60,
          },
          transparent: true,
        });
      }).not.toThrow();
      expect(transparentCtx.drawImage).toHaveBeenCalled();
    });

    describe('Mediabunny Pipeline & Backward Compatibility', () => {
      const mockSlideItem: DomainSlide = {
        id: 'slide-1',
        index: 0,
        transitionDurationMs: 1000,
        pauseMs: 500,
        easing: 'ease-in-out',
        players: [],
        ball: {
          x: clampToScreenNorm(46),
          y: clampToScreenNorm(41),
          visible: true,
        },
        arrows: [],
        zones: [],
        texts: [],
      };

      describe('createVideoExportWorker and exportVideoWithWorker', () => {
        it('returns null safely without throwing when Worker is undefined', () => {
          const originalWorker = globalThis.Worker;
          // @ts-expect-error test override
          delete globalThis.Worker;
          const worker = createVideoExportWorker();
          expect(worker).toBeNull();
          if (originalWorker) globalThis.Worker = originalWorker;
        });

        it('falls back to exportVideoDirect when Worker is undefined', async () => {
          const originalWorker = globalThis.Worker;
          // @ts-expect-error test override
          delete globalThis.Worker;

          const blob = await exportVideoWithWorker({
            format: 'mp4',
            fps: 30,
            scale: 1,
            totalDurationMs: 300,
            stageWidth: 1920,
            stageHeight: 1080,
            slides: [mockSlideItem],
            aspectRatio: '16:9',
          });

          expect(blob).toBeInstanceOf(Blob);
          expect(blob.type).toBe('video/mp4');

          if (originalWorker) globalThis.Worker = originalWorker;
        });

        it('exports video via Worker, notifies progress, and terminates worker on success', async () => {
          let workerInstance: any = null;

          class MockWorker {
            onmessage: ((event: MessageEvent) => void) | null = null;
            onerror: ((event: any) => void) | null = null;
            postMessage = vi.fn((message: any) => {
              if (message.type === 'START_EXPORT') {
                setTimeout(() => {
                  this.onmessage?.({
                    data: {
                      type: 'PROGRESS',
                      progress: { percent: 50, frame: 1, totalFrames: 2 },
                    },
                  } as MessageEvent);
                  const fakeBuffer = new Uint8Array([10, 20, 30]).buffer;
                  this.onmessage?.({
                    data: {
                      type: 'SUCCESS',
                      buffer: fakeBuffer,
                      mimeType: 'video/mp4',
                    },
                  } as MessageEvent);
                }, 0);
              }
            });
            terminate = vi.fn();
            constructor() {
              workerInstance = this;
            }
          }

          const originalWorker = globalThis.Worker;
          // @ts-expect-error test override
          globalThis.Worker = MockWorker;

          const progressEvents: number[] = [];
          const fakeBitmap = {
            width: 10,
            height: 10,
            close: vi.fn(),
          };
          class MockImageBitmap {}
          const originalImageBitmap = globalThis.ImageBitmap;
          const originalCreateImageBitmap = globalThis.createImageBitmap;
          // @ts-expect-error test mock
          globalThis.ImageBitmap = MockImageBitmap;
          // @ts-expect-error test override to exercise direct transfer path
          delete globalThis.createImageBitmap;
          Object.setPrototypeOf(fakeBitmap, MockImageBitmap.prototype);

          const blob = await exportVideoWithWorker({
            format: 'mp4',
            fps: 30,
            scale: 1,
            totalDurationMs: 300,
            stageWidth: 1920,
            stageHeight: 1080,
            slides: [mockSlideItem],
            aspectRatio: '16:9',
            marbleTexture: fakeBitmap as unknown as CanvasImageSource,
            playerPhotos: { p1: fakeBitmap as unknown as CanvasImageSource },
            onProgress: (p) => progressEvents.push(p.percent),
          });

          expect(blob).toBeInstanceOf(Blob);
          expect(blob.type).toBe('video/mp4');
          expect(progressEvents).toContain(50);
          expect(workerInstance).not.toBeNull();
          expect(workerInstance.postMessage).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'START_EXPORT',
              payload: expect.not.objectContaining({
                onProgress: expect.anything(),
              }),
            }),
            expect.arrayContaining([fakeBitmap]),
          );
          expect(workerInstance.terminate).toHaveBeenCalled();

          if (originalWorker) globalThis.Worker = originalWorker;
          else delete (globalThis as any).Worker;
          if (originalImageBitmap) globalThis.ImageBitmap = originalImageBitmap;
          else delete (globalThis as any).ImageBitmap;
          if (originalCreateImageBitmap) {
            globalThis.createImageBitmap = originalCreateImageBitmap;
          } else {
            delete (globalThis as any).createImageBitmap;
          }
        });

        it('falls back to exportVideoDirect when Worker posts ERROR and terminates worker', async () => {
          let workerInstance: any = null;

          class ErrorWorker {
            onmessage: ((event: MessageEvent) => void) | null = null;
            onerror: ((event: any) => void) | null = null;
            postMessage = vi.fn(() => {
              setTimeout(() => {
                this.onmessage?.({
                  data: {
                    type: 'ERROR',
                    error: 'Simulated worker error',
                  },
                } as MessageEvent);
              }, 0);
            });
            terminate = vi.fn();
            constructor() {
              workerInstance = this;
            }
          }

          const originalWorker = globalThis.Worker;
          // @ts-expect-error test override
          globalThis.Worker = ErrorWorker;

          const blob = await exportVideoWithWorker({
            format: 'mp4',
            fps: 30,
            scale: 1,
            totalDurationMs: 300,
            stageWidth: 1920,
            stageHeight: 1080,
            slides: [mockSlideItem],
            aspectRatio: '16:9',
          });

          expect(blob).toBeInstanceOf(Blob);
          expect(blob.type).toBe('video/mp4');
          expect(workerInstance.terminate).toHaveBeenCalled();

          if (originalWorker) globalThis.Worker = originalWorker;
          else delete (globalThis as any).Worker;
        });

        it('falls back to exportVideoDirect when Worker triggers onerror and terminates worker', async () => {
          let workerInstance: any = null;

          class ThrowingWorker {
            onmessage: ((event: MessageEvent) => void) | null = null;
            onerror: ((event: any) => void) | null = null;
            postMessage = vi.fn(() => {
              setTimeout(() => {
                this.onerror?.(new Error('Fatal worker crash'));
              }, 0);
            });
            terminate = vi.fn();
            constructor() {
              workerInstance = this;
            }
          }

          const originalWorker = globalThis.Worker;
          // @ts-expect-error test override
          globalThis.Worker = ThrowingWorker;

          const blob = await exportVideoWithWorker({
            format: 'mp4',
            fps: 30,
            scale: 1,
            totalDurationMs: 300,
            stageWidth: 1920,
            stageHeight: 1080,
            slides: [mockSlideItem],
            aspectRatio: '16:9',
          });

          expect(blob).toBeInstanceOf(Blob);
          expect(blob.type).toBe('video/mp4');
          expect(workerInstance.terminate).toHaveBeenCalled();

          if (originalWorker) globalThis.Worker = originalWorker;
          else delete (globalThis as any).Worker;
        });
      });

      describe('exportVideoDirect', () => {
        it('throws error when slides are empty in exportVideoDirect', async () => {
          await expect(
            exportVideoDirect({
              format: 'mp4',
              fps: 30,
              totalDurationMs: 1000,
              stageWidth: 1920,
              stageHeight: 1080,
              slides: [],
            }),
          ).rejects.toThrow(
            'Slides data is required for Web Worker video export.',
          );
        });

        it('executes direct Mediabunny pipeline and generates MP4 Blob', async () => {
          const progressEvents: number[] = [];
          const blob = await exportVideoDirect({
            format: 'mp4',
            fps: 30,
            scale: 1,
            quality: 'high',
            totalDurationMs: 300,
            stageWidth: 1920,
            stageHeight: 1080,
            slides: [mockSlideItem],
            aspectRatio: '16:9',
            onProgress: (p) => progressEvents.push(p.percent),
          });

          expect(blob).toBeInstanceOf(Blob);
          expect(blob.type).toBe('video/mp4');
          expect(progressEvents.length).toBeGreaterThan(0);
        });

        it('exportTacticalVideo outputs video via Mediabunny', async () => {
          const blob = await exportTacticalVideo({
            format: 'mp4',
            fps: 30,
            scale: 1,
            quality: 'high',
            totalDurationMs: 300,
            stageWidth: 1920,
            stageHeight: 1080,
            slides: [mockSlideItem],
            aspectRatio: '16:9',
          });

          expect(blob).toBeInstanceOf(Blob);
          expect(blob.type).toBe('video/mp4');
        });

        it('cancels video export immediately when checkCancelled returns true', async () => {
          await expect(
            exportVideoDirect({
              format: 'mp4',
              fps: 30,
              scale: 1,
              quality: 'high',
              totalDurationMs: 1000,
              stageWidth: 1920,
              stageHeight: 1080,
              slides: [mockSlideItem],
              aspectRatio: '16:9',
              checkCancelled: () => true,
            }),
          ).rejects.toThrow('Export cancelled');
        });
      });
    });
  });

  describe('Phase 4: Mediabunny Video Export & stage.toBlob Static Export', () => {
    it('exports mp4 video using Mediabunny Output and CanvasSource', async () => {
      const mockSlide: DomainSlide = {
        id: 'slide-1',
        index: 0,
        transitionDurationMs: 500,
        pauseMs: 200,
        easing: 'ease-in-out',
        players: [],
        ball: {
          x: clampToScreenNorm(50),
          y: clampToScreenNorm(50),
          visible: true,
        },
        arrows: [],
        zones: [],
        texts: [],
      };

      const blob = await exportVideoWithMediabunny({
        format: 'mp4',
        fps: 30,
        scale: 1,
        totalDurationMs: 300,
        stageWidth: 1280,
        stageHeight: 720,
        slides: [mockSlide],
      });

      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('video/mp4');
    });

    it('exports webm video using Mediabunny Output and CanvasSource', async () => {
      const mockSlide: DomainSlide = {
        id: 'slide-1',
        index: 0,
        transitionDurationMs: 500,
        pauseMs: 200,
        easing: 'ease-in-out',
        players: [],
        ball: {
          x: clampToScreenNorm(50),
          y: clampToScreenNorm(50),
          visible: true,
        },
        arrows: [],
        zones: [],
        texts: [],
      };

      const blob = await exportVideoWithMediabunny({
        format: 'webm',
        fps: 30,
        scale: 1,
        totalDurationMs: 300,
        stageWidth: 1280,
        stageHeight: 720,
        slides: [mockSlide],
      });

      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('video/webm');
    });

    it('exports png blob using exportPngBlob helper', async () => {
      const dummyBlob = new Blob(['dummy-image'], { type: 'image/png' });
      const mockStage = {
        width: () => 1280,
        height: () => 720,
        toBlob: vi.fn(
          ({ callback }: { callback: (b: Blob | null) => void }) => {
            callback(dummyBlob);
          },
        ),
      } as unknown as Parameters<typeof exportPngBlob>[0];

      const blob = await exportPngBlob(mockStage);
      expect(blob).toBe(dummyBlob);
      expect(mockStage.toBlob).toHaveBeenCalledWith(
        expect.objectContaining({
          mimeType: 'image/png',
          pixelRatio: 2,
        }),
      );
    });

    it('exports cropped png blob with boundary box', async () => {
      const dummyBlob = new Blob(['dummy-crop'], { type: 'image/png' });
      const mockStage = {
        width: () => 1000,
        height: () => 1000,
        toBlob: vi.fn(
          ({ callback }: { callback: (b: Blob | null) => void }) => {
            callback(dummyBlob);
          },
        ),
      } as unknown as Parameters<typeof exportPngBlob>[0];

      const blob = await exportPngBlob(mockStage, {
        crop: true,
        boundaryBox: {
          enabled: true,
          x: 10,
          y: 10,
          width: 50,
          height: 50,
        },
      });

      expect(blob).toBe(dummyBlob);
      expect(mockStage.toBlob).toHaveBeenCalledWith(
        expect.objectContaining({
          x: 100,
          y: 100,
          width: 500,
          height: 500,
          mimeType: 'image/png',
          pixelRatio: 2,
        }),
      );
    });

    it('passes realtime latencyMode, fullCodecString to CanvasSource and frameRate to addVideoTrack', async () => {
      const mockSlide: DomainSlide = {
        id: 'slide-1',
        index: 0,
        transitionDurationMs: 500,
        pauseMs: 200,
        easing: 'ease-in-out',
        players: [],
        ball: {
          x: clampToScreenNorm(50),
          y: clampToScreenNorm(50),
          visible: true,
        },
        arrows: [],
        zones: [],
        texts: [],
      };

      await exportVideoWithMediabunny({
        format: 'mp4',
        fps: 60,
        scale: 1,
        totalDurationMs: 100,
        stageWidth: 1920,
        stageHeight: 1080,
        slides: [mockSlide],
        fullCodecString: 'avc1.64002a',
        latencyMode: 'realtime',
      });

      expect(mediabunnySpies.canvasSourceConfigs[0]).toEqual(
        expect.objectContaining({
          latencyMode: 'realtime',
          fullCodecString: 'avc1.64002a',
        }),
      );
      expect(mediabunnySpies.addVideoTrackCalls[0]?.options).toEqual({
        frameRate: 60,
      });

      // Default latencyMode when omitted should also be 'realtime'
      await exportVideoWithMediabunny({
        format: 'mp4',
        fps: 60,
        scale: 1,
        totalDurationMs: 100,
        stageWidth: 1920,
        stageHeight: 1080,
        slides: [mockSlide],
      });

      expect(mediabunnySpies.canvasSourceConfigs[1]).toEqual(
        expect.objectContaining({
          latencyMode: 'realtime',
        }),
      );
      expect(mediabunnySpies.addVideoTrackCalls[1]?.options).toEqual({
        frameRate: 60,
      });
    });

    it('renders the first pause boundary frame and skips only consecutive pause frames', async () => {
      const drawImageSpy = vi.fn();
      const ctx = createMockCanvasContext();
      ctx.drawImage = drawImageSpy;
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () => ctx as unknown as RenderingContext,
      );
      if (typeof OffscreenCanvas !== 'undefined') {
        vi.spyOn(OffscreenCanvas.prototype, 'getContext').mockImplementation(
          () => ctx as unknown as OffscreenCanvasRenderingContext2D,
        );
      }

      const slides: DomainSlide[] = [
        {
          id: 'slide-1',
          index: 0,
          transitionDurationMs: 0,
          pauseMs: 0,
          easing: 'linear',
          players: [],
          ball: {
            x: clampToScreenNorm(20),
            y: clampToScreenNorm(50),
            visible: true,
          },
          arrows: [],
          zones: [],
          texts: [],
        },
        {
          id: 'slide-2',
          index: 1,
          transitionDurationMs: 200,
          pauseMs: 200,
          easing: 'linear',
          players: [],
          ball: {
            x: clampToScreenNorm(80),
            y: clampToScreenNorm(50),
            visible: true,
          },
          arrows: [],
          zones: [],
          texts: [],
        },
      ];

      // Verify pause frame sequence explicitly:
      // t=0ms (transition), t=100ms (transition), t=200ms (first pause), t=300ms (consecutive pause)
      expect(isPauseFrame(slides, 0)).toBe(false);
      expect(isPauseFrame(slides, 100)).toBe(false);
      expect(isPauseFrame(slides, 200)).toBe(true);
      expect(isPauseFrame(slides, 300)).toBe(true);

      const blob = await exportVideoWithMediabunny({
        format: 'mp4',
        fps: 10,
        scale: 1,
        totalDurationMs: 400,
        stageWidth: 1280,
        stageHeight: 720,
        slides,
        transparent: true,
      });

      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('video/mp4');
      // Frame 0 (transition), frame 1 (transition), and frame 2 (first pause boundary) render;
      // only frame 3 (consecutive pause) is skipped.
      expect(drawImageSpy).toHaveBeenCalledTimes(3);
    });

    it('isolates ImageBitmap for Worker transfer so fallback exportVideoDirect receives intact original bitmap', async () => {
      let workerInstance: any = null;
      let transferredList: any[] = [];

      class ErrorWorker {
        onmessage: ((event: MessageEvent) => void) | null = null;
        onerror: ((event: any) => void) | null = null;
        postMessage = vi.fn((_message: any, transfer: any[]) => {
          transferredList = transfer;
          setTimeout(() => {
            this.onmessage?.({
              data: {
                type: 'ERROR',
                error: 'Simulated worker error for bitmap isolation test',
              },
            } as MessageEvent);
          }, 0);
        });
        terminate = vi.fn();
        constructor() {
          workerInstance = this;
        }
      }

      class MockImageBitmap {
        closed = false;
        width = 16;
        height = 16;
        close() {
          this.closed = true;
        }
      }

      const originalWorker = globalThis.Worker;
      const originalImageBitmap = globalThis.ImageBitmap;
      const originalCreateImageBitmap = globalThis.createImageBitmap;

      // @ts-expect-error test override
      globalThis.Worker = ErrorWorker;
      globalThis.ImageBitmap = MockImageBitmap;

      const originalBitmap = new MockImageBitmap();
      const clonedBitmap = new MockImageBitmap();
      const createImageBitmapSpy = vi.fn(async () => clonedBitmap);
      globalThis.createImageBitmap = createImageBitmapSpy;

      try {
        const mockSlide: DomainSlide = {
          id: 'slide-1',
          index: 0,
          transitionDurationMs: 500,
          pauseMs: 200,
          easing: 'ease-in-out',
          players: [],
          ball: {
            x: clampToScreenNorm(50),
            y: clampToScreenNorm(50),
            visible: true,
          },
          arrows: [],
          zones: [],
          texts: [],
        };

        const blob = await exportVideoWithWorker({
          format: 'mp4',
          fps: 30,
          scale: 1,
          totalDurationMs: 100,
          stageWidth: 1280,
          stageHeight: 720,
          slides: [mockSlide],
          aspectRatio: '16:9',
          marbleTexture: originalBitmap as unknown as CanvasImageSource,
        });

        expect(blob).toBeInstanceOf(Blob);
        expect(blob.type).toBe('video/mp4');
        expect(createImageBitmapSpy).toHaveBeenCalledWith(originalBitmap);
        expect(transferredList).toContain(clonedBitmap);
        expect(transferredList).not.toContain(originalBitmap);
        expect(originalBitmap.closed).toBe(false);
        expect(workerInstance.terminate).toHaveBeenCalled();
        expect(mediabunnySpies.canvasSourceConfigs.length).toBe(1);
      } finally {
        if (originalWorker) globalThis.Worker = originalWorker;
        else delete (globalThis as any).Worker;
        if (originalImageBitmap) globalThis.ImageBitmap = originalImageBitmap;
        else delete (globalThis as any).ImageBitmap;
        if (originalCreateImageBitmap) {
          globalThis.createImageBitmap = originalCreateImageBitmap;
        } else {
          delete (globalThis as any).createImageBitmap;
        }
      }
    });
  });
});

function createMockCanvasContext(): AnyCanvasRenderingContext2D {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    quadraticCurveTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    strokeRect: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
  } as unknown as AnyCanvasRenderingContext2D;
}
