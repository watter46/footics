'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { downloadBlob } from '@/features/tactical-unified/hooks/konva-slide-export';
import { selectDomainActivePhaseSlides } from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
  useTacticalStoresContext,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import type { VideoExportResolution } from '@/lib/tactical/export/share-payload';
import { packPlayerPhotos } from '@/lib/tactical/export/share-photos';
import {
  buildStudioExportPayload,
  sanitizeStudioFilename,
} from './build-studio-export-payload';

interface ShareOptions {
  onError: (msg: string) => void;
}

export function useExportShare({ onError }: ShareOptions) {
  const { documentStore, sessionStore } = useTacticalStoresContext();
  const project = useDocumentStore((s) => s.project);
  const activePhaseId = useSessionStore((s) => s.activePhaseId);
  const slides = selectDomainActivePhaseSlides(project, activePhaseId);
  const [isCreatingShareLink, setIsCreatingShareLink] = useState(false);
  const [isDownloadingStudioJson, setIsDownloadingStudioJson] = useState(false);
  const [shareId, setShareId] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  const preparePayload = async (resolution: VideoExportResolution) => {
    const currentProject = documentStore.getState().project;
    const {
      activePhaseId: currentPhaseId,
      activeSlideId: currentSlideId,
      teamVisibility,
    } = sessionStore.getState();
    const currentSlides = selectDomainActivePhaseSlides(
      currentProject,
      currentPhaseId,
    );
    const photos = await packPlayerPhotos(currentSlides);
    const payload = buildStudioExportPayload({
      project: currentProject,
      activePhaseId: currentPhaseId,
      activeSlideId: currentSlideId,
      teamVisibility,
      resolution,
      exportFps: 60,
      photos,
    });
    return { currentProject, payload };
  };

  const createShareLink = async (resolution: VideoExportResolution) => {
    if (slides.length < 1) {
      onError('動画エクスポートには1枚以上のスライドが必要です。');
      return;
    }
    setIsCreatingShareLink(true);
    setShareId(null);
    setShareUrl(null);

    try {
      const { payload } = await preparePayload(resolution);

      const res = await fetch('/api/tactical-export/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to create share link');
      }

      const data = await res.json();
      const nextShareId =
        typeof data.shareId === 'string' && data.shareId.length > 0
          ? data.shareId
          : null;
      const url = data.shareUrl
        ? `${window.location.origin}${data.shareUrl}`
        : null;
      setShareId(nextShareId);
      setShareUrl(url);
      toast.success(
        nextShareId
          ? `クラウドに送信しました（ID: ${nextShareId}）`
          : 'クラウドに送信しました',
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCreatingShareLink(false);
    }
  };

  const downloadStudioJson = async (resolution: VideoExportResolution) => {
    if (slides.length < 1) {
      onError('動画エクスポートには1枚以上のスライドが必要です。');
      return;
    }
    setIsDownloadingStudioJson(true);

    try {
      const { currentProject, payload } = await preparePayload(resolution);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const filename = `${sanitizeStudioFilename(currentProject.title)}.studio.json`;
      downloadBlob(blob, filename);
      toast.success(`Studio JSONを保存しました（${filename}）`);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsDownloadingStudioJson(false);
    }
  };

  const clearShareLink = () => {
    setShareId(null);
    setShareUrl(null);
  };

  return {
    isCreatingShareLink,
    isDownloadingStudioJson,
    shareId,
    shareUrl,
    createShareLink,
    downloadStudioJson,
    clearShareLink,
  };
}
