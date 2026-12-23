import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TacticalStoreProvider,
  useDocumentStore,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import { normalizeTacticalProject } from '@/lib/tactical/acl/legacy-project-translator';
import {
  DEFAULT_BOUNDARY_BOX_4_5,
  DEFAULT_PITCH_APPEARANCE,
  type ScreenBackgroundConfig,
} from '@/lib/types/tactical/pitch-config';
import { buildStudioExportPayload } from '../build-studio-export-payload';
import { ExportModalBody } from '../export-modal-body';
import type { ExportModalState } from '../use-export-modal-state';

function createMock2DContext() {
  const gradientStub = { addColorStop: vi.fn() };
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: 'rgba(0, 0, 0, 0)',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn(() => ({ width: 0 })),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    resetTransform: vi.fn(),
    drawImage: vi.fn(),
    createLinearGradient: vi.fn(() => gradientStub),
    createRadialGradient: vi.fn(() => gradientStub),
    setLineDash: vi.fn(),
    getLineDash: vi.fn(() => []),
  };
}

describe('ExportModalBody screenBackground transmission', () => {
  let mockCtx: ReturnType<typeof createMock2DContext>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCtx = createMock2DContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const mockScreenBackground: ScreenBackgroundConfig = {
    type: 'cinematic',
  };

  const createMockState = (
    overrides: Partial<ExportModalState> = {},
  ): ExportModalState => {
    const activeSlide = {
      id: 'slide-1',
      index: 0,
      transitionDurationMs: 1000,
      pauseMs: 500,
      players: [],
      arrows: [],
      zones: [],
      texts: [],
      ball: { x: 50, y: 50, visible: true },
      boundaryBox: DEFAULT_BOUNDARY_BOX_4_5,
      pitchTransform: null,
    } as any;
    return {
      activeTab: 'image',
      setActiveTab: vi.fn(),
      selectedFormat: 'png',
      setSelectedFormat: vi.fn(),
      imageScale: 2,
      setImageScale: vi.fn(),
      videoResolution: '1080p',
      setVideoResolution: vi.fn(),
      exportError: null,
      setExportError: vi.fn(),
      activeSlide,
      slides: [activeSlide],
      aspectRatio: '4:5',
      boundaryBox: DEFAULT_BOUNDARY_BOX_4_5,
      pitchAppearance: DEFAULT_PITCH_APPEARANCE,
      isExporting: false,
      closeExportModal: vi.fn(),
      handleExport: vi.fn(),
      exportJson: vi.fn(),
      importJson: vi.fn().mockResolvedValue('Untitled'),
      share: {
        isCreatingShareLink: false,
        isDownloadingStudioJson: false,
        shareId: null,
        createShareLink: vi.fn().mockResolvedValue(undefined),
        downloadStudioJson: vi.fn().mockResolvedValue(undefined),
        clearShareLink: vi.fn(),
      },
      ...overrides,
    };
  };

  const renderWithProvider = (state: ExportModalState) => {
    const bundle = normalizeTacticalProject({
      id: 'proj-1',
      title: 'Tactics Test',
      screenBackground: mockScreenBackground,
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          aspectRatio: '4:5',
          slides: [{ id: 'slide-1', index: 0 }],
        },
      ],
    });

    return render(
      <TacticalStoreProvider
        initialProject={bundle.project}
        initialSession={{
          activePhaseId: bundle.activePhaseId,
          activeSlideId: bundle.activeSlideId,
        }}
      >
        <ExportModalBody state={state} />
      </TacticalStoreProvider>,
    );
  };

  it('passes project.screenBackground to ExportPreviewPlayer', () => {
    const { container } = renderWithProvider(createMockState());

    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();
    expect(mockCtx.createRadialGradient).toHaveBeenCalled();
    expect(mockCtx.fillRect).toHaveBeenCalled();
  });

  it('Videoタブで解像度切替・クラウド送信・Studio JSON保存が選択解像度で呼ばれること', () => {
    const setVideoResolution = vi.fn();
    const createShareLink = vi.fn().mockResolvedValue(undefined);
    const downloadStudioJson = vi.fn().mockResolvedValue(undefined);

    renderWithProvider(
      createMockState({
        activeTab: 'video',
        videoResolution: '2k',
        setVideoResolution,
        share: {
          isCreatingShareLink: false,
          isDownloadingStudioJson: false,
          shareId: null,
          createShareLink,
          downloadStudioJson,
          clearShareLink: vi.fn(),
        },
      }),
    );

    expect(screen.getByText('60fps')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '1080p' }));
    expect(setVideoResolution).toHaveBeenCalledWith('1080p');

    fireEvent.click(screen.getByRole('button', { name: 'Studio JSON保存' }));
    expect(downloadStudioJson).toHaveBeenCalledWith('2k');

    fireEvent.click(screen.getByRole('button', { name: 'クラウドに送信' }));
    expect(createShareLink).toHaveBeenCalledWith('2k');
  });

  it('shareId存在時にIDバッジとコピーボタンを表示し、クリックでクリップボードへコピーすること', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    renderWithProvider(
      createMockState({
        activeTab: 'video',
        share: {
          isCreatingShareLink: false,
          isDownloadingStudioJson: false,
          shareId: 'share-abc-123',
          createShareLink: vi.fn().mockResolvedValue(undefined),
          downloadStudioJson: vi.fn().mockResolvedValue(undefined),
          clearShareLink: vi.fn(),
        },
      }),
    );

    expect(screen.getByText('share-abc-123')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '共有IDをコピー' }));
    expect(writeText).toHaveBeenCalledWith('share-abc-123');
  });

  it('videoタブ表示時にAI 2.5D演出指示の入力で実documentStoreのaiDirectionが更新されること', () => {
    let latestAiDirection: string | undefined;
    function StoreObserver() {
      latestAiDirection = useDocumentStore(
        (s) => s.project.phases[0]?.aiDirection,
      );
      return null;
    }

    const bundle = normalizeTacticalProject({
      id: 'proj-1',
      title: 'Tactics Test',
      screenBackground: mockScreenBackground,
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          aspectRatio: '4:5',
          slides: [{ id: 'slide-1', index: 0 }],
        },
      ],
    });

    render(
      <TacticalStoreProvider
        initialProject={bundle.project}
        initialSession={{
          activePhaseId: bundle.activePhaseId,
          activeSlideId: bundle.activeSlideId,
        }}
      >
        <StoreObserver />
        <ExportModalBody state={createMockState({ activeTab: 'video' })} />
      </TacticalStoreProvider>,
    );

    const textarea = screen.getByLabelText('AI 2.5D 演出指示');
    fireEvent.change(textarea, {
      target: { value: 'スライド1で4-4-2ブロックを強調' },
    });

    expect(latestAiDirection).toBe('スライド1で4-4-2ブロックを強調');
  });

  it('imageタブおよびjsonタブ表示時にはAI 2.5D演出指示の入力欄が表示されないこと', () => {
    const { rerender } = renderWithProvider(
      createMockState({ activeTab: 'image' }),
    );
    expect(screen.queryByLabelText('AI 2.5D 演出指示')).toBeNull();

    const bundle = normalizeTacticalProject({
      id: 'proj-1',
      title: 'Tactics Test',
      screenBackground: mockScreenBackground,
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          aspectRatio: '4:5',
          slides: [{ id: 'slide-1', index: 0 }],
        },
      ],
    });

    rerender(
      <TacticalStoreProvider
        initialProject={bundle.project}
        initialSession={{
          activePhaseId: bundle.activePhaseId,
          activeSlideId: bundle.activeSlideId,
        }}
      >
        <ExportModalBody state={createMockState({ activeTab: 'json' })} />
      </TacticalStoreProvider>,
    );
    expect(screen.queryByLabelText('AI 2.5D 演出指示')).toBeNull();
  });

  it('buildStudioExportPayloadは非空aiDirectionをトリムして含め、空欄時はキーを付与しないこと', () => {
    const bundleWithDirection = normalizeTacticalProject({
      id: 'proj-1',
      title: 'Tactics Test',
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          aspectRatio: '4:5',
          aiDirection: '  スライド1でブロック強調  ',
          slides: [{ id: 'slide-1', index: 0 }],
        },
      ],
    });

    const payloadWithDirection = buildStudioExportPayload({
      project: bundleWithDirection.project,
      activePhaseId: bundleWithDirection.activePhaseId,
      activeSlideId: bundleWithDirection.activeSlideId,
      teamVisibility: 'both',
      resolution: '1080p',
      photos: {},
      createdAt: 1700000000000,
    });
    expect(payloadWithDirection.aiDirection).toBe('スライド1でブロック強調');

    const bundleEmpty = normalizeTacticalProject({
      id: 'proj-2',
      title: 'Tactics Empty',
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          aspectRatio: '4:5',
          aiDirection: '   ',
          slides: [{ id: 'slide-1', index: 0 }],
        },
      ],
    });

    const payloadEmpty = buildStudioExportPayload({
      project: bundleEmpty.project,
      activePhaseId: bundleEmpty.activePhaseId,
      activeSlideId: bundleEmpty.activeSlideId,
      teamVisibility: 'both',
      resolution: '1080p',
      photos: {},
      createdAt: 1700000000000,
    });
    expect('aiDirection' in payloadEmpty).toBe(false);
  });
});
