import {
  selectDomainActivePhase,
  selectDomainActivePhaseSlides,
  selectDomainRenderSnapshot,
} from '@/features/tactical-unified/stores/domain-selectors';
import type {
  TacticalExportSharePayload,
  VideoExportResolution,
} from '@/lib/tactical/export/share-payload';
import type { DomainTacticalProject } from '@/lib/types/tactical/domain-hierarchy';

export interface BuildStudioExportPayloadInput {
  project: DomainTacticalProject;
  activePhaseId: string;
  activeSlideId: string;
  teamVisibility: 'both' | 'home' | 'away';
  resolution: VideoExportResolution;
  exportFps?: 30 | 60;
  photos: Record<string, string>;
  createdAt?: number;
}

export function sanitizeStudioFilename(title?: string): string {
  const raw = (title ?? '').trim() || 'tactical-studio';
  const sanitized = raw
    .replace(/[<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return sanitized || 'tactical-studio';
}

export function buildStudioExportPayload(
  input: BuildStudioExportPayloadInput,
): TacticalExportSharePayload {
  const snapshot = selectDomainRenderSnapshot(
    input.project,
    input.activePhaseId,
    input.activeSlideId,
    input.teamVisibility,
  );
  const currentSlides = selectDomainActivePhaseSlides(
    input.project,
    input.activePhaseId,
  );
  const activePhase = selectDomainActivePhase(
    input.project,
    input.activePhaseId,
  );
  const trimmedAiDirection = activePhase?.aiDirection?.trim();

  return {
    version: 1,
    createdAt: input.createdAt ?? Date.now(),
    title: input.project.title || 'Untitled',
    orientation: snapshot.aspectRatio === '9:16' ? 'vertical' : 'horizontal',
    aspectRatio: snapshot.aspectRatio,
    boundaryBox: snapshot.boundaryBox,
    pitchTransform: snapshot.pitchTransform,
    directorCamera: snapshot.directorCamera,
    screenBackground: snapshot.screenBackground ?? null,
    pitchAppearance: snapshot.pitchAppearance,
    teamVisibility: snapshot.teamVisibility,
    resolution: input.resolution,
    exportFps: input.exportFps ?? 60,
    scenes: currentSlides.map((slide) => ({ ...slide })),
    photos: input.photos,
    ...(trimmedAiDirection ? { aiDirection: trimmedAiDirection } : {}),
  };
}
