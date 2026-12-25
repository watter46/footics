import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as konvaExportHelpers from '@/features/tactical-unified/hooks/konva-export-helpers';
import { createSessionStore } from '@/features/tactical-unified/stores/session-store';
import { DEFAULT_SESSION_UI_STATE } from '@/features/tactical-unified/stores/session-ui-state';
import { TacticalStoreProvider } from '@/features/tactical-unified/stores/tactical-store-provider';
import { normalizeTacticalProject } from '@/lib/tactical/acl/legacy-project-translator';
import { ExportModal } from '../export-modal';

function createMockGradient(): CanvasGradient {
  return {
    addColorStop: vi.fn(),
  } as unknown as CanvasGradient;
}

function createMock2DContext(): Partial<CanvasRenderingContext2D> {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    strokeRect: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    rect: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn().mockReturnValue({ width: 50 }),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    resetTransform: vi.fn(),
    drawImage: vi.fn(),
    clip: vi.fn(),
    setLineDash: vi.fn(),
    getLineDash: vi.fn().mockReturnValue([]),
    createLinearGradient: vi.fn(createMockGradient),
    createRadialGradient: vi.fn(createMockGradient),
  };
}

describe('ExportModal Fullscreen & Compact Bottom Bar', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const mockCtx = createMock2DContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['png'], { type: 'image/png' }));
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-export-url');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  const baseSlide = {
    id: 'slide-1',
    index: 0,
    name: 'Slide 1',
    durationMs: 2000,
    boundaryBox: null,
    pitchTransform: null,
    players: [],
    balls: [],
    zones: [],
    arrows: [],
    texts: [],
  };

  const createInitialStores = (
    phaseOverrides: Record<string, unknown> = {},
  ) => {
    const bundle = normalizeTacticalProject({
      id: 'proj-1',
      title: 'Tactics A',
      matchId: 'match-1',
      phases: [
        {
          id: 'phase-1',
          name: 'Phase 1',
          aspectRatio: '16:9',
          slides: [baseSlide],
          ...phaseOverrides,
        },
      ],
    });
    const sessionStore = createSessionStore({
      activePhaseId: bundle.activePhaseId,
      activeSlideId: bundle.activeSlideId,
      pendingExport: { format: 'png', scope: 'current', scale: 2 },
      panels: { ...DEFAULT_SESSION_UI_STATE.panels, exportModalOpen: true },
    });
    return { initialProject: bundle.project, sessionStore };
  };

  it('完全全画面スタイル (w-screen h-screen rounded-none 等) を持つダイアログとしてレンダリングされること', async () => {
    const { initialProject, sessionStore } = createInitialStores();
    let renderResult: any;
    await act(async () => {
      renderResult = render(
        <TacticalStoreProvider
          initialProject={initialProject}
          stores={{ sessionStore }}
        >
          <ExportModal />
        </TacticalStoreProvider>,
      );
    });

    const dialog = renderResult.baseElement.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.className).toContain('w-screen');
    expect(dialog?.className).toContain('max-w-none');
    expect(dialog?.className).toContain('h-screen');
    expect(dialog?.className).toContain('max-h-none');
    expect(dialog?.className).toContain('rounded-none');
    expect(dialog?.className).toContain('border-none');

    // 左右分割 (grid-cols-12, md:col-span-6) が撤廃されていること
    expect(
      renderResult.baseElement.querySelector('.md\\:col-span-6'),
    ).toBeNull();
  });

  it('境界線有効時にプレビュー枠のアスペクト比スタイルが連動し、Boundary Croppedバッジが表示されること', async () => {
    const { initialProject, sessionStore } = createInitialStores({
      boundaryBox: {
        enabled: true,
        x: 20,
        y: 10,
        width: 40,
        height: 30,
      },
    });
    let renderResult: any;
    await act(async () => {
      renderResult = render(
        <TacticalStoreProvider
          initialProject={initialProject}
          stores={{ sessionStore }}
        >
          <ExportModal />
        </TacticalStoreProvider>,
      );
    });

    // Boundary Croppedバッジ
    expect(renderResult.getByText('Boundary Cropped')).toBeDefined();

    // プレビュー枠の aspectRatio が 768 / 328 (1920*0.4 / 8px-aligned(1080*0.3)) に連動していること
    const previewContainer = renderResult.baseElement.querySelector(
      '[data-testid="export-preview-viewport"]',
    );
    expect(previewContainer).toBeTruthy();
    expect((previewContainer as HTMLElement).style.aspectRatio).toBe(
      '768 / 328',
    );
  });

  it('下部1行バーからフォーマット切替（ZIP）と解像度変更（4x）を行いエクスポートを実行できること', async () => {
    const exportZipSpy = vi.spyOn(konvaExportHelpers, 'exportAllSlidesZip');

    const { initialProject, sessionStore } = createInitialStores();
    let renderResult: any;
    await act(async () => {
      renderResult = render(
        <TacticalStoreProvider
          initialProject={initialProject}
          stores={{ sessionStore }}
        >
          <ExportModal />
        </TacticalStoreProvider>,
      );
    });

    // 下部バーに再生/シークバーが存在すること
    expect(
      renderResult.getByRole('button', { name: /play preview/i }),
    ).toBeDefined();

    // フォーマットを ZIP に変更
    const zipBtn = renderResult.getByRole('button', { name: /zip/i });
    await act(async () => {
      fireEvent.click(zipBtn);
    });

    // 解像度を 4x に変更
    const scale4xBtn = renderResult.getByRole('button', { name: /4x/i });
    await act(async () => {
      fireEvent.click(scale4xBtn);
    });

    // エクスポート実行ボタン
    const exportBtn = renderResult.getByRole('button', {
      name: /Start ZIP Export/i,
    });
    await act(async () => {
      fireEvent.click(exportBtn);
    });

    expect(exportZipSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        scale: 4,
      }),
    );
  });

  it('Videoタブで2Kを選択しクラウド送信するとresolution: 2kで送信されること', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        shareId: 'share-2k-id',
      }),
    } as Response);

    const { initialProject, sessionStore } = createInitialStores();
    let renderResult: any;
    await act(async () => {
      renderResult = render(
        <TacticalStoreProvider
          initialProject={initialProject}
          stores={{ sessionStore }}
        >
          <ExportModal />
        </TacticalStoreProvider>,
      );
    });

    await act(async () => {
      fireEvent.click(renderResult.getByRole('radio', { name: /video/i }));
    });
    await act(async () => {
      fireEvent.click(renderResult.getByRole('button', { name: '2K' }));
    });
    await act(async () => {
      fireEvent.click(
        renderResult.getByRole('button', { name: 'クラウドに送信' }),
      );
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/tactical-export/share',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"resolution":"2k"'),
      }),
    );
    expect(renderResult.getByText('share-2k-id')).toBeDefined();
    expect(
      renderResult.getByRole('button', { name: '共有IDをコピー' }),
    ).toBeDefined();
    expect(
      renderResult.getByRole('button', { name: 'AI指示をコピー' }),
    ).toBeDefined();
  });

  it('クラウド送信後に共有IDとAI指示をそれぞれクリップボードへコピーできること', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        shareId: 'share-2k-id',
      }),
    } as Response);
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    const { initialProject, sessionStore } = createInitialStores();
    let renderResult: any;
    await act(async () => {
      renderResult = render(
        <TacticalStoreProvider
          initialProject={initialProject}
          stores={{ sessionStore }}
        >
          <ExportModal />
        </TacticalStoreProvider>,
      );
    });

    await act(async () => {
      fireEvent.click(renderResult.getByRole('radio', { name: /video/i }));
    });
    await act(async () => {
      fireEvent.click(
        renderResult.getByRole('button', { name: 'クラウドに送信' }),
      );
    });

    await act(async () => {
      fireEvent.click(
        renderResult.getByRole('button', { name: '共有IDをコピー' }),
      );
    });
    expect(writeTextSpy).toHaveBeenNthCalledWith(1, 'share-2k-id');

    await act(async () => {
      fireEvent.click(
        renderResult.getByRole('button', { name: 'AI指示をコピー' }),
      );
    });
    expect(writeTextSpy).toHaveBeenNthCalledWith(
      2,
      '共有ID share-2k-id の戦術ボードを Share API から取得して 2.5D 動画演出を作成し、静止画確認後に Share API へ再アップロードしてください',
    );
  });
});
