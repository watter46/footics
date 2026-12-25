'use client';

import { Copy, Download, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePlayerPhotoRegistry } from '@/features/tactical-unified/objects/player/hooks/use-player-photo-registry';
import { buildPlayerPhotoRecord } from '@/features/tactical-unified/panels/layout-preview/preview-player-photos';
import { selectDomainActivePhase } from '@/features/tactical-unified/stores/domain-selectors';
import {
  useDocumentStore,
  useSessionStore,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import { hasActiveDirectorCameraTrack } from '@/lib/tactical/engine/director-camera';
import { ExportAiDirectionPanel } from './export-ai-direction-panel';
import { ExportPreviewPlayer } from './export-preview-player';
import {
  buildAntigravitySharePrompt,
  ExportVideoControls,
} from './export-video-controls';
import type { ExportModalState } from './use-export-modal-state';

const SPINNER = (
  <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
);

interface ExportModalBodyProps {
  state: ExportModalState;
}

export function ExportModalBody({ state }: ExportModalBodyProps) {
  const {
    activeTab,
    selectedFormat,
    setSelectedFormat,
    imageScale,
    setImageScale,
    videoResolution,
    setVideoResolution,
    isExporting,
    closeExportModal,
    handleExport,
    exportJson,
    importJson,
    share,
    activeSlide,
    slides,
    aspectRatio,
    boundaryBox,
    pitchAppearance,
  } = state;

  const project = useDocumentStore((s) => s.project);
  const dispatch = useDocumentStore((s) => s.dispatch);
  const activePhaseId = useSessionStore((s) => s.activePhaseId);
  const activePhase = selectDomainActivePhase(project, activePhaseId);
  const teamVisibility = useSessionStore((s) => s.teamVisibility);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);

  const allPhasePlayers = useMemo(
    () => slides.flatMap((s) => s.players ?? []),
    [slides],
  );
  const playerPhotoMap = usePlayerPhotoRegistry(allPhasePlayers);
  const playerPhotos = useMemo(
    () => buildPlayerPhotoRecord(allPhasePlayers, playerPhotoMap),
    [allPhasePlayers, playerPhotoMap],
  );

  const isBusy =
    isExporting || share.isCreatingShareLink || share.isDownloadingStudioJson;

  const copyText = (text: string, okMsg: string, errMsg: string) => {
    try {
      navigator.clipboard.writeText(text);
      toast.success(okMsg);
    } catch (_err) {
      toast.error(errMsg);
    }
  };
  const handleExportJson = () => {
    try {
      exportJson();
      toast.success('Project JSON exported successfully');
    } catch (_err) {
      toast.error('Failed to export project JSON');
    }
  };
  const handleCopyJson = () =>
    copyText(
      JSON.stringify(project, null, 2),
      'JSON copied to clipboard',
      'Failed to copy JSON',
    );
  const handleCopyShareId = () => {
    if (!share.shareId) return;
    copyText(
      share.shareId,
      '共有IDをコピーしました',
      '共有IDのコピーに失敗しました',
    );
  };
  const handleCopyAiPrompt = () => {
    if (!share.shareId) return;
    copyText(
      buildAntigravitySharePrompt(share.shareId),
      'AI指示をコピーしました',
      'AI指示のコピーに失敗しました',
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const title = await importJson(file);
      toast.success(`Loaded project: "${title}"`);
      closeExportModal();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import JSON');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const renderBottomControls = () => {
    const tabBtnClass = (active: boolean, activeBg = 'bg-blue-600') =>
      `px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
        active
          ? `${activeBg} text-white shadow-sm`
          : 'text-white/60 hover:text-white'
      }`;

    if (activeTab === 'image') {
      return (
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg border border-white/10 text-xs">
            {(['png', 'zip'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setSelectedFormat(fmt)}
                disabled={isExporting}
                className={tabBtnClass(selectedFormat === fmt)}
              >
                {fmt.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg border border-white/10 text-xs">
            {[1, 2, 4].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setImageScale(value)}
                disabled={isExporting}
                className={tabBtnClass(imageScale === value)}
              >
                {value}x
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 pl-2 border-l border-white/10">
            <Button
              variant="secondary"
              size="sm"
              onClick={closeExportModal}
              disabled={isExporting}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleExport}
              disabled={isExporting}
              icon={isExporting ? SPINNER : undefined}
            >
              {isExporting
                ? 'Exporting...'
                : `Start ${selectedFormat.toUpperCase()} Export`}
            </Button>
          </div>
        </div>
      );
    }

    if (activeTab === 'video') {
      return (
        <ExportVideoControls
          videoResolution={videoResolution}
          setVideoResolution={setVideoResolution}
          shareId={share.shareId}
          isBusy={isBusy}
          isCreatingShareLink={share.isCreatingShareLink}
          isDownloadingStudioJson={share.isDownloadingStudioJson}
          onCancel={closeExportModal}
          onCopyShareId={handleCopyShareId}
          onCopyAiPrompt={handleCopyAiPrompt}
          onDownloadStudioJson={() => share.downloadStudioJson(videoResolution)}
          onCreateShareLink={() => share.createShareLink(videoResolution)}
        />
      );
    }

    if (activeTab === 'json') {
      return (
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleFileChange}
            className="hidden"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportJson}
            icon={<Download size={13} className="text-blue-400" />}
          >
            Download JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyJson}
            icon={<Copy size={13} className="text-blue-400" />}
          >
            Copy JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            icon={<Upload size={13} className="text-emerald-400" />}
          >
            {isImporting ? 'Importing...' : 'Load JSON'}
          </Button>
          <div className="pl-2 border-l border-white/10">
            <Button variant="secondary" size="sm" onClick={closeExportModal}>
              Close
            </Button>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col p-4 overflow-hidden select-none">
      <ExportPreviewPlayer
        slides={slides}
        aspectRatio={aspectRatio}
        canvasAspectRatio="16:9"
        boundaryBox={boundaryBox}
        pitchTransform={
          hasActiveDirectorCameraTrack(activePhase?.directorCamera)
            ? null
            : activeSlide?.pitchTransform
        }
        directorCamera={activePhase?.directorCamera}
        playerPhotos={playerPhotos}
        pitchAppearance={pitchAppearance}
        screenBackground={project.screenBackground}
        teamVisibility={teamVisibility}
        bottomBarSlot={renderBottomControls()}
      />
      {activeTab === 'video' && (
        <ExportAiDirectionPanel
          value={activePhase?.aiDirection ?? ''}
          disabled={isBusy}
          onChange={(nextValue) =>
            dispatch({
              type: 'SET_PHASE_AI_DIRECTION',
              phaseId: activePhaseId,
              aiDirection: nextValue,
            })
          }
        />
      )}
    </div>
  );
}
