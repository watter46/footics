'use client';

/**
 * top-bar.tsx
 * Figma-like Top Bar:
 *  - Left: Projects & Title (inline edit + save status), Undo/Redo
 *  - Center: Team visibility quick filter, Aspect ratio toggle (16:9 / 9:16)
 *  - Right: Panel toggles, Copy PNG, Primary Export, and More Actions menu (...)
 */

import { ArrowLeft, Copy, PanelLeft, Upload } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import type React from 'react';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import {
  type CanvasCoreHandle,
  CanvasToast,
  useCanvasToast,
} from '@/features/tactical-unified/core';
import { selectDomainRenderSnapshot } from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
  useTacticalStoresContext,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import type { TacticalSceneLike } from '@/lib/tactical/export/share-payload';
import { preloadSlidePlayerPhotos } from '@/lib/tactical/export/share-photos';
import { renderTacticalPhaseFrameToCanvas } from '@/lib/tactical/export/tactical-phase-frame-renderer';
import { calculateBoundaryCrop } from '@/lib/tactical/export/video-crop-calc';
import { TopBarCenter } from './top-bar-center';
import { TopBarHistory } from './top-bar-history';
import { TopBarMoreMenu } from './top-bar-more-menu';
import { TopBarPanels } from './top-bar-panels';
import { TopBarTitle } from './top-bar-title';

export interface TopBarProps {
  canvasRef?: React.RefObject<CanvasCoreHandle | null>;
  isFocusMode?: boolean;
  onToggleFocusMode?: () => void;
}

export function TopBar({
  canvasRef,
  isFocusMode = false,
  onToggleFocusMode,
}: TopBarProps = {}): React.ReactElement {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectMatchId = useDocumentStore((s) => s.project.matchId);
  const matchId = searchParams?.get('matchId') || projectMatchId;

  const handleBack = () => {
    if (matchId) {
      router.push(`/match/${matchId}`);
    } else {
      router.back();
    }
  };

  const workspaceMode = useSessionStore((s) => s.workspaceMode);
  const openExportModal = useSessionStore((s) => s.openExportModal);
  const sidebarOpen = useSessionStore((s) => s.panels.sidebarOpen);
  const toggleSidebar = useSessionStore((s) => s.toggleSidebar);
  const { documentStore, sessionStore } = useTacticalStoresContext();
  const { toastMessage, showToast } = useCanvasToast();

  async function handleCopySlideImage() {
    if (workspaceMode === 'director') {
      const docState = documentStore.getState();
      const sessState = sessionStore.getState();
      const snapshot = selectDomainRenderSnapshot(
        docState.project,
        sessState.activePhaseId,
        sessState.activeSlideId,
        sessState.teamVisibility,
      );
      const activeSlide = snapshot.activeSlide ?? snapshot.slides[0];
      if (activeSlide && snapshot.activePhase) {
        const baseW = 1920;
        const baseH = 1080;
        const boundaryBox = snapshot.boundaryBox;
        const crop = calculateBoundaryCrop(boundaryBox, baseW, baseH, 1);
        const canvas = document.createElement('canvas');
        canvas.width = crop.exportWidth;
        canvas.height = crop.exportHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const playerPhotos = await preloadSlidePlayerPhotos([
            activeSlide as TacticalSceneLike,
          ]);
          try {
            renderTacticalPhaseFrameToCanvas({
              ctx,
              phase: snapshot.activePhase,
              timeMs: 0,
              width: crop.exportWidth,
              height: crop.exportHeight,
              baseWidth: baseW,
              baseHeight: baseH,
              aspectRatio: snapshot.aspectRatio,
              boundaryBox,
              pitchTransform: snapshot.pitchTransform,
              directorCamera: snapshot.directorCamera,
              pitchAppearance: snapshot.pitchAppearance,
              screenBackground: snapshot.screenBackground,
              teamVisibility: snapshot.teamVisibility,
              playerPhotos,
              applyEffects: false,
            });

            await new Promise<void>((resolve, reject) => {
              canvas.toBlob(async (blob) => {
                if (!blob) {
                  resolve();
                  return;
                }
                try {
                  if (
                    typeof navigator !== 'undefined' &&
                    navigator.clipboard?.write
                  ) {
                    await navigator.clipboard.write([
                      new ClipboardItem({ 'image/png': blob }),
                    ]);
                  }
                  resolve();
                } catch (err) {
                  reject(err);
                }
              });
            });
          } finally {
            for (const bitmap of Object.values(playerPhotos)) {
              bitmap?.close?.();
            }
          }
        }
      }
    } else if (canvasRef?.current?.copyToClipboard) {
      await canvasRef.current.copyToClipboard();
    }
    showToast('📋 画像をクリップボードにコピーしました！');
  }

  return (
    <header className="flex items-center justify-between h-11 px-3 bg-[#121214] border-b border-white/[0.07] shrink-0 z-50 select-none">
      {/* Left: Back Button, Sidebar Toggle, Brand / Project Manager, Editable Title, Undo / Redo */}
      <div className="flex items-center gap-2 shrink-0 min-w-0">
        <IconButton
          variant="ghost"
          size="sm"
          onClick={handleBack}
          title="戻る"
          aria-label="戻る"
          className="whitespace-nowrap shrink-0"
        >
          <ArrowLeft size={15} strokeWidth={1.5} />
        </IconButton>

        <IconButton
          variant="ghost"
          size="sm"
          isActive={sidebarOpen && !isFocusMode}
          onClick={() => {
            (document.activeElement as HTMLElement)?.blur();
            toggleSidebar();
          }}
          title="Toggle Left Sequences Sidebar"
          aria-label="Toggle Sequences Sidebar"
          className="whitespace-nowrap shrink-0"
        >
          <PanelLeft size={15} strokeWidth={1.5} />
        </IconButton>

        <TopBarTitle />
        <div className="h-4 w-px bg-white/[0.07] shrink-0" />
        <TopBarHistory />
      </div>

      {/* Center: Team Visibility & Aspect Ratio */}
      <TopBarCenter />

      {/* Right: Panel Toggles, Copy, Primary Export, More Options (...) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <TopBarPanels />

        {/* Copy */}
        <Button
          variant="secondary"
          size="sm"
          onClick={handleCopySlideImage}
          icon={<Copy size={13} strokeWidth={1.5} />}
          aria-label="Copy"
          title="Copy current slide image to clipboard"
          className="whitespace-nowrap shrink-0"
        >
          <span className="hidden md:inline">Copy</span>
        </Button>

        {/* Export Modal (Primary) */}
        <Button
          variant="primary"
          size="sm"
          onClick={() => openExportModal()}
          icon={<Upload size={13} strokeWidth={1.5} />}
          aria-label="Export"
          title="Export image or video"
          className="whitespace-nowrap shrink-0"
        >
          <span>Export</span>
        </Button>

        {/* More Actions (...) Dropdown */}
        <TopBarMoreMenu />
      </div>
      <CanvasToast message={toastMessage} />
    </header>
  );
}
