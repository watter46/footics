'use client';

import { CloudUpload, Copy, Download, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { VideoExportResolution } from '@/lib/tactical/export/share-payload';

const SPINNER = (
  <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
);

const VIDEO_RES_OPTIONS = [
  { value: '1080p', label: '1080p' },
  { value: '2k', label: '2K' },
] as const;

export function buildAntigravitySharePrompt(shareId: string): string {
  return `共有ID ${shareId} の戦術ボードを Share API から取得して 2.5D 動画演出を作成し、静止画確認後に Share API へ再アップロードしてください`;
}

interface ExportVideoControlsProps {
  videoResolution: VideoExportResolution;
  setVideoResolution: (res: VideoExportResolution) => void;
  shareId: string | null;
  isBusy: boolean;
  isCreatingShareLink: boolean;
  isDownloadingStudioJson: boolean;
  onCancel: () => void;
  onCopyShareId: () => void;
  onCopyAiPrompt: () => void;
  onDownloadStudioJson: () => void;
  onCreateShareLink: () => void;
}

export function ExportVideoControls({
  videoResolution,
  setVideoResolution,
  shareId,
  isBusy,
  isCreatingShareLink,
  isDownloadingStudioJson,
  onCancel,
  onCopyShareId,
  onCopyAiPrompt,
  onDownloadStudioJson,
  onCreateShareLink,
}: ExportVideoControlsProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg border border-white/10 text-xs">
        {VIDEO_RES_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => setVideoResolution(value)}
            disabled={isBusy}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              videoResolution === value
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-white/60 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
        <span className="px-2 py-1 text-[11px] font-medium text-emerald-400">
          60fps
        </span>
      </div>
      {shareId && (
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono">
          <span>{shareId}</span>
          <button
            type="button"
            onClick={onCopyShareId}
            aria-label="共有IDをコピー"
            className="p-0.5 rounded hover:bg-emerald-500/20 text-emerald-200 transition-colors cursor-pointer"
          >
            <Copy size={12} />
          </button>
          <span className="h-3 w-px bg-emerald-500/30" />
          <button
            type="button"
            onClick={onCopyAiPrompt}
            aria-label="AI指示をコピー"
            className="flex items-center gap-1 px-1 py-0.5 rounded hover:bg-emerald-500/20 text-emerald-200 font-sans transition-colors cursor-pointer"
          >
            <Sparkles size={12} />
            <span>AI指示</span>
          </button>
        </div>
      )}
      <div className="flex items-center gap-2 pl-2 border-l border-white/10">
        <Button
          variant="secondary"
          size="sm"
          onClick={onCancel}
          disabled={isBusy}
        >
          Cancel
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onDownloadStudioJson}
          disabled={isBusy}
          icon={
            isDownloadingStudioJson ? (
              SPINNER
            ) : (
              <Download size={13} className="text-blue-400" />
            )
          }
        >
          {isDownloadingStudioJson ? '保存中...' : 'Studio JSON保存'}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={onCreateShareLink}
          disabled={isBusy}
          className="bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white"
          icon={isCreatingShareLink ? SPINNER : <CloudUpload size={14} />}
        >
          {isCreatingShareLink ? '送信中...' : 'クラウドに送信'}
        </Button>
      </div>
    </div>
  );
}
