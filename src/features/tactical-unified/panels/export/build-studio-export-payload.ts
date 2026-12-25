import {
  selectDomainActivePhase,
  selectDomainActivePhaseSlides,
  selectDomainRenderSnapshot,
} from '@/features/tactical-unified/stores/domain-selectors';
import type {
  TacticalExportSharePayload,
  TacticalMatchMeta,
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

function stripDataUrlPhoto<T extends Record<string, unknown>>(value: T): T {
  const next: Record<string, unknown> = { ...value };
  if (typeof next.photoUrl === 'string' && next.photoUrl.startsWith('data:')) {
    delete next.photoUrl;
  }
  if (next.options && typeof next.options === 'object') {
    next.options = stripDataUrlPhoto(next.options as Record<string, unknown>);
  }
  if (next.style && typeof next.style === 'object') {
    next.style = stripDataUrlPhoto(next.style as Record<string, unknown>);
  }
  return next as T;
}

function sanitizeScenePlayers<T>(players: T[]): T[] {
  return players.map((player) =>
    player && typeof player === 'object'
      ? (stripDataUrlPhoto(player as Record<string, unknown>) as T)
      : player,
  );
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
  const isVertical =
    snapshot.aspectRatio === '9:16' || snapshot.aspectRatio === '4:5';
  const matchMeta: TacticalMatchMeta = input.project.matchMeta ?? {
    teams: {
      home: {
        name: 'Home',
        color: input.project.homeColor.primary,
        attackingDirection: isVertical ? 'up' : 'right',
      },
      away: {
        name: 'Away',
        color: input.project.awayColor.primary,
        attackingDirection: isVertical ? 'down' : 'left',
      },
    },
  };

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
    scenes: currentSlides.map((slide) => ({
      ...slide,
      players: sanitizeScenePlayers(slide.players),
    })),
    photos: input.photos,
    matchMeta,
    ...(trimmedAiDirection ? { aiDirection: trimmedAiDirection } : {}),
  };
}
