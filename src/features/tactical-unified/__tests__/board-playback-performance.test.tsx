import { act, render, renderHook } from '@testing-library/react';
import React, { Profiler, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useTacticalAnimation } from '@/features/tactical-unified/hooks/use-tactical-animation';
import { PlaybackControls } from '@/features/tactical-unified/panels/timeline/playback-controls';
import { createDocumentStore } from '@/features/tactical-unified/stores/document-store';
import { createPlaybackStore } from '@/features/tactical-unified/stores/playback-store';
import { createSessionStore } from '@/features/tactical-unified/stores/session-store';
import { TacticalStoreProvider } from '@/features/tactical-unified/stores/tactical-store-provider';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type {
  DomainSlide,
  DomainTacticalPhase,
  DomainTacticalProject,
} from '@/lib/types/tactical/domain-hierarchy';

function createTestProject(): DomainTacticalProject {
  const slide1: DomainSlide = {
    id: 'slide-1',
    index: 0,
    label: 'Slide 1',
    players: [
      {
        id: 'p1',
        shirtNo: '10',
        name: 'Player 1',
        position: 'FW',
        area: 'pitch',
        team: 'home',
        x: clampToScreenNorm(10),
        y: clampToScreenNorm(10),
        style: {
          markerType: 'circle',
          insideContent: 'number',
          bottomLabel: 'name',
          color: '#034694',
          strokeColor: '#ffffff',
          strokeWidth: 2,
          sizeScale: 1.0,
          numberSizeScale: 1.0,
          labelSizeScale: 1.0,
        },
        connectLines: [],
        badges: [],
      },
    ],
    arrows: [],
    zones: [],
    texts: [],
    ball: {
      x: clampToScreenNorm(10),
      y: clampToScreenNorm(10),
      visible: true,
    },
    transitionDurationMs: 1000,
    pauseMs: 500,
    easing: 'linear',
  };

  const slide2: DomainSlide = {
    ...slide1,
    id: 'slide-2',
    index: 1,
    label: 'Slide 2',
    players: [
      {
        ...slide1.players[0],
        x: clampToScreenNorm(50),
        y: clampToScreenNorm(50),
      },
    ],
  };

  const phase: DomainTacticalPhase = {
    id: 'phase-1',
    name: 'Phase 1',
    aspectRatio: '16:9',
    boundaryBox: {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      enabled: true,
      visible: false,
      fitTarget: 'pitch',
    },
    backgroundType: 'pitch',
    slides: [slide1, slide2],
  };

  return {
    id: 'test-project',
    version: '3.0.0',
    title: 'Test Project',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    homeColor: { primary: '#034694' },
    awayColor: { primary: '#ef4444' },
    pitchAppearance: {
      pitchBackgroundType: 'solid',
      overlayColor: '#0B303E',
      overlayOpacity: 1.0,
      lineColor: '#ffffff',
      lineWidth: 2.5,
      lineOpacity: 1.0,
    },
    screenBackground: { type: 'cinematic' },
    phases: [phase],
    tags: [],
  };
}

describe('board-playback-performance', () => {
  it('case 1: playbackStore.setTimeMs を連続実行しても PlaybackControls が再レンダーされない', async () => {
    const documentStore = createDocumentStore(createTestProject());
    const playbackStore = createPlaybackStore();
    const sessionStore = createSessionStore({
      activePhaseId: 'phase-1',
      activeSlideId: 'slide-1',
    });

    let playbackControlsRenders = 0;

    render(
      <TacticalStoreProvider
        stores={{
          documentStore,
          playbackStore,
          sessionStore,
        }}
      >
        <Profiler
          id="playback-controls"
          onRender={() => {
            playbackControlsRenders += 1;
          }}
        >
          <PlaybackControls />
        </Profiler>
      </TacticalStoreProvider>,
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    const initialPlaybackRenders = playbackControlsRenders;

    act(() => {
      playbackStore.getState().startPlayback();
    });

    const afterStartPlaybackRenders = playbackControlsRenders;

    act(() => {
      playbackStore.getState().setTimeMs(100);
      playbackStore.getState().setTimeMs(250);
      playbackStore.getState().setTimeMs(500);
      playbackStore.getState().setTimeMs(750);
    });

    expect(initialPlaybackRenders).toBeGreaterThan(0);
    expect(playbackControlsRenders).toBe(afterStartPlaybackRenders);
  });

  it('case 2: playbackStore.startPlayback() で useTacticalAnimation が rAF ループを起動し、再生停止で解除する', () => {
    const documentStore = createDocumentStore(createTestProject());
    const playbackStore = createPlaybackStore();
    const sessionStore = createSessionStore({
      activePhaseId: 'phase-1',
      activeSlideId: 'slide-1',
    });

    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockReturnValue(42);
    const cafSpy = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {});

    const wrapper = ({ children }: { children: ReactNode }) => (
      <TacticalStoreProvider
        stores={{
          documentStore,
          playbackStore,
          sessionStore,
        }}
      >
        {children}
      </TacticalStoreProvider>
    );

    renderHook(() => useTacticalAnimation(), { wrapper });

    rafSpy.mockClear();
    cafSpy.mockClear();

    act(() => {
      playbackStore.getState().startPlayback();
    });

    expect(rafSpy).toHaveBeenCalledTimes(1);

    act(() => {
      playbackStore.getState().pausePlayback();
    });

    expect(cafSpy).toHaveBeenCalledWith(42);
    rafSpy.mockRestore();
    cafSpy.mockRestore();
  });
});
