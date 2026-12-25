import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TacticalUnifiedPage } from '../tactical-unified-page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// Konva & Canvas Mocks
class MockResizeObserver {
  callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }
  observe(target: Element) {
    this.callback(
      [
        {
          target,
          contentRect: {
            width: 800,
            height: 450,
            top: 0,
            left: 0,
            bottom: 450,
            right: 800,
            x: 0,
            y: 0,
            toJSON: () => {},
          },
        } as unknown as ResizeObserverEntry,
      ],
      this,
    );
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  global.ResizeObserver = MockResizeObserver;

  const mockCtx = new Proxy(
    {
      getImageData: () => ({ data: new Array(4) }),
      createImageData: () => [],
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      measureText: () => ({ width: 0 }),
      getLineDash: () => [],
      isPointInPath: () => true,
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
    } as Record<string, unknown>,
    {
      get: (target, prop: string) => (prop in target ? target[prop] : vi.fn()),
    },
  );
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(mockCtx);
});

describe('tactical-unified-page modes (Video/Still & Board <-> Director)', () => {
  it('初期状態（video モード既定）で手動描画ツールバーと Pitch タブ・Director 切替が非表示で、1クリックで still モードへ切り替わること', async () => {
    const { container } = render(
      <TacticalUnifiedPage
        initialSession={{
          workspaceMode: 'board',
          panels: {
            sidebarOpen: true,
            inspectorOpen: true,
            rightPanelTab: 'formation',
            isRightPanelOpen: true,
            layoutPreviewOpen: false,
            exportModalOpen: false,
            projectManagerModalOpen: false,
          },
        }}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('.konvajs-content')).not.toBeNull();
    });

    // 既定の video モードでは Pitch タブ・Director 切替・描画ツールバー（矢印等）が非表示
    expect(screen.getByText('Formation')).toBeDefined();
    expect(screen.getByText('Squad')).toBeDefined();
    expect(screen.queryByText('Pitch')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Toggle Layout Mode' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /Arrow/i })).toBeNull();

    // ヘッダー切替トグルを 1 クリックすると still モードへ切り替わる
    const modeToggle = screen.getByTestId('board-input-mode-toggle');
    expect(modeToggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(modeToggle);

    expect(modeToggle.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Pitch')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Toggle Layout Mode' }),
    ).toBeDefined();
  });

  it('still モードの board 状態で作図キャンバスと左右パネルが表示され、演出ビューは非表示であること', async () => {
    const { container } = render(
      <TacticalUnifiedPage
        initialSession={{
          boardInputMode: 'still',
          workspaceMode: 'board',
          panels: {
            sidebarOpen: true,
            inspectorOpen: true,
            rightPanelTab: 'formation',
            isRightPanelOpen: true,
            layoutPreviewOpen: false,
            exportModalOpen: false,
            projectManagerModalOpen: false,
          },
        }}
      />,
    );

    // 作図キャンバスが表示されている
    await waitFor(() => {
      expect(container.querySelector('.konvajs-content')).not.toBeNull();
    });

    // 演出ビューは非表示
    expect(screen.queryByTestId('preview-container')).toBeNull();

    // 左右パネルが表示されている
    expect(screen.getByLabelText('Tactical Phases')).toBeDefined();
    expect(screen.getByText('Formation')).toBeDefined();

    // TopBarCenter に「Toggle Layout Mode」ボタンが存在すること
    expect(
      screen.getByRole('button', { name: 'Toggle Layout Mode' }),
    ).toBeDefined();
  });

  it('TopBarCenter の「Toggle Layout Mode」をクリックすると Director モードに切り替わり、演出ビューと右パネルが表示され左パネルが非表示になること', async () => {
    const { container } = render(
      <TacticalUnifiedPage
        initialSession={{
          boardInputMode: 'still',
          workspaceMode: 'board',
          panels: {
            sidebarOpen: true,
            inspectorOpen: true,
            rightPanelTab: 'formation',
            isRightPanelOpen: true,
            layoutPreviewOpen: false,
            exportModalOpen: false,
            projectManagerModalOpen: false,
          },
        }}
      />,
    );

    // 「Toggle Layout Mode」をクリック
    const layoutModeBtn = screen.getByRole('button', {
      name: 'Toggle Layout Mode',
    });
    fireEvent.click(layoutModeBtn);

    // 演出ビューが表示される
    expect(await screen.findByTestId('preview-container')).toBeDefined();

    // 作図キャンバスは非表示になる
    expect(container.querySelector('.konvajs-content')).toBeNull();

    // 左パネルは非表示になるが、右パネルは表示維持される
    expect(screen.queryByLabelText('Tactical Phases')).toBeNull();
    expect(screen.getByText('Camera')).toBeDefined();
  });

  it('Director モード時に「Toggle Layout Mode」を再クリックすると board モードに復帰し、左右パネルの状態が復元されること', async () => {
    const { container } = render(
      <TacticalUnifiedPage
        initialSession={{
          boardInputMode: 'still',
          workspaceMode: 'board',
          panels: {
            sidebarOpen: true,
            inspectorOpen: true,
            rightPanelTab: 'formation',
            isRightPanelOpen: true,
            layoutPreviewOpen: false,
            exportModalOpen: false,
            projectManagerModalOpen: false,
          },
        }}
      />,
    );

    // 「Toggle Layout Mode」をクリックして Director モードへ移行
    const toggleBtn = screen.getByRole('button', {
      name: 'Toggle Layout Mode',
    });
    fireEvent.click(toggleBtn);
    expect(await screen.findByTestId('preview-container')).toBeDefined();
    expect(container.querySelector('.konvajs-content')).toBeNull();

    // 「Toggle Layout Mode」を再クリックして board モードへ復帰
    fireEvent.click(toggleBtn);

    // board モードに復帰し、キャンバスが再表示される
    await waitFor(() => {
      expect(container.querySelector('.konvajs-content')).not.toBeNull();
    });
    expect(screen.queryByTestId('preview-container')).toBeNull();

    // 左右パネルの状態が復元される
    expect(screen.getByLabelText('Tactical Phases')).toBeDefined();
    expect(screen.getByText('Formation')).toBeDefined();
  });

  it('TopBarCenter の Layout トグルボタンを連続クリックしてモード切り替えができること', async () => {
    const { container } = render(
      <TacticalUnifiedPage
        initialSession={{
          boardInputMode: 'still',
          workspaceMode: 'board',
          panels: {
            sidebarOpen: false,
            inspectorOpen: true,
            rightPanelTab: 'formation',
            isRightPanelOpen: false,
            layoutPreviewOpen: false,
            exportModalOpen: false,
            projectManagerModalOpen: false,
          },
        }}
      />,
    );

    // TopBarCenter の Toggle Layout Mode ボタンを取得
    const toggleBtn = screen.getByRole('button', {
      name: 'Toggle Layout Mode',
    });
    expect(toggleBtn).toBeDefined();

    // クリックして Director モードへ
    fireEvent.click(toggleBtn);
    expect(await screen.findByTestId('preview-container')).toBeDefined();

    // 再度クリックして board モードへ
    fireEvent.click(toggleBtn);
    await waitFor(() => {
      expect(container.querySelector('.konvajs-content')).not.toBeNull();
    });
  });
});
