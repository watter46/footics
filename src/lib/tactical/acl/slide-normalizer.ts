import { toScreenNormPoint } from '@/lib/types/tactical/branded';
import {
  type DomainCallout,
  DomainCalloutSchema,
} from '@/lib/types/tactical/domain-entities';
import {
  type DomainSlide,
  type DomainTacticalPhase,
  type VideoRenderPresetConfig,
  VideoRenderPresetConfigSchema,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  type BoundaryBox,
  getDefaultBoundaryBoxForAspect,
} from '@/lib/types/tactical/pitch-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import {
  normalizeArrows,
  normalizeBall,
  normalizeTexts,
  normalizeZones,
} from './annotation-normalizers';
import { normalizePlayers } from './player-normalizer';

const VALID_ASPECT_RATIOS: readonly AspectRatio[] = [
  '16:9',
  '9:16',
  '4:5',
  '1:1',
];

function isAspectRatio(val: unknown): val is AspectRatio {
  return (
    typeof val === 'string' && VALID_ASPECT_RATIOS.includes(val as AspectRatio)
  );
}

function normalizeCallouts(rawCallouts: unknown): DomainCallout[] | undefined {
  if (!Array.isArray(rawCallouts)) return undefined;

  const callouts: DomainCallout[] = [];
  for (const raw of rawCallouts) {
    if (!raw || typeof raw !== 'object') continue;
    const c = raw as Record<string, unknown>;

    const lines = Array.isArray(c.lines)
      ? c.lines
          .filter((line): line is string => typeof line === 'string')
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
          .slice(0, 3)
      : [];
    if (lines.length === 0) continue;
    const id = typeof c.id === 'string' && c.id ? c.id : crypto.randomUUID();
    const phase =
      c.phase === 'structure' || c.phase === 'trigger' ? c.phase : 'structure';
    const screenX =
      typeof c.screenX === 'number' && Number.isFinite(c.screenX)
        ? Math.max(0.05, Math.min(0.95, c.screenX))
        : 0.5;
    const screenY =
      typeof c.screenY === 'number' && Number.isFinite(c.screenY)
        ? Math.max(0.08, Math.min(0.85, c.screenY))
        : 0.32;
    const targetPlayerId =
      typeof c.targetPlayerId === 'string' && c.targetPlayerId.length > 0
        ? c.targetPlayerId
        : undefined;

    const rawTargetPitch =
      c.targetPitch && typeof c.targetPitch === 'object'
        ? (c.targetPitch as Record<string, unknown>)
        : undefined;
    const targetPitch =
      rawTargetPitch &&
      typeof rawTargetPitch.x === 'number' &&
      Number.isFinite(rawTargetPitch.x) &&
      typeof rawTargetPitch.y === 'number' &&
      Number.isFinite(rawTargetPitch.y)
        ? toScreenNormPoint(rawTargetPitch.x, rawTargetPitch.y)
        : undefined;

    const targetRing = typeof c.targetRing === 'boolean' ? c.targetRing : false;

    const parsed = DomainCalloutSchema.safeParse({
      id,
      lines,
      phase,
      screenX,
      screenY,
      ...(targetPlayerId !== undefined ? { targetPlayerId } : {}),
      ...(targetPitch !== undefined ? { targetPitch } : {}),
      targetRing,
    });
    if (parsed.success) {
      callouts.push(parsed.data);
    }
  }

  return callouts.length > 0 ? callouts : undefined;
}

export function normalizeVideoPreset(
  rawPreset: unknown,
): VideoRenderPresetConfig | undefined {
  if (rawPreset === undefined || rawPreset === null) return undefined;
  const parsed = VideoRenderPresetConfigSchema.safeParse(rawPreset);
  return parsed.success ? parsed.data : undefined;
}

export function normalizeSlide(raw: unknown, index: number): DomainSlide {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;

  const id = typeof s.id === 'string' && s.id ? s.id : crypto.randomUUID();
  const slideIndex = typeof s.index === 'number' ? s.index : index;
  const label = typeof s.label === 'string' ? s.label : undefined;
  const players = normalizePlayers(s.players);
  const arrows = normalizeArrows(s.arrows);
  const zones = normalizeZones(s.zones);
  const texts = normalizeTexts(s.texts);
  const callouts = normalizeCallouts(s.callouts);
  const ball = normalizeBall(s.ball);
  const transitionDurationMs =
    typeof s.transitionDurationMs === 'number' &&
    Number.isFinite(s.transitionDurationMs)
      ? Math.max(0, Math.min(30000, s.transitionDurationMs))
      : 1000;
  const pauseMs =
    typeof s.pauseMs === 'number'
      ? Math.max(0, Math.min(10000, s.pauseMs))
      : 500;
  const preMoveMs =
    typeof s.preMoveMs === 'number' &&
    Number.isFinite(s.preMoveMs) &&
    s.preMoveMs > 0
      ? Math.min(10000, s.preMoveMs)
      : undefined;
  const easing =
    typeof s.easing === 'string' &&
    ['linear', 'ease-in', 'ease-out', 'ease-in-out'].includes(s.easing)
      ? (s.easing as DomainSlide['easing'])
      : 'ease-in-out';
  const cameraTransitionMode =
    typeof s.cameraTransitionMode === 'string' &&
    ['sync', 'slow', 'continuous', 'cut'].includes(s.cameraTransitionMode)
      ? (s.cameraTransitionMode as DomainSlide['cameraTransitionMode'])
      : undefined;
  const cameraDurationMs =
    typeof s.cameraDurationMs === 'number' ? s.cameraDurationMs : undefined;
  const pitchTransform =
    s.pitchTransform && typeof s.pitchTransform === 'object'
      ? (s.pitchTransform as DomainSlide['pitchTransform'])
      : undefined;
  const isSidesSwapped =
    typeof s.isSidesSwapped === 'boolean' ? s.isSidesSwapped : undefined;

  return {
    id,
    index: slideIndex,
    label,
    players,
    arrows,
    zones,
    texts,
    callouts,
    ball,
    transitionDurationMs,
    pauseMs,
    preMoveMs,
    easing,
    cameraTransitionMode,
    cameraDurationMs,
    pitchTransform,
    isSidesSwapped,
  };
}

function resolveBoundaryBox(
  candidateBox: unknown,
  aspectRatio: AspectRatio,
): BoundaryBox {
  const fallback = getDefaultBoundaryBoxForAspect(aspectRatio);
  if (!candidateBox || typeof candidateBox !== 'object') return fallback;
  const cb = candidateBox as Record<string, unknown>;
  return {
    x: typeof cb.x === 'number' ? cb.x : fallback.x,
    y: typeof cb.y === 'number' ? cb.y : fallback.y,
    width: typeof cb.width === 'number' ? cb.width : fallback.width,
    height: typeof cb.height === 'number' ? cb.height : fallback.height,
    enabled: typeof cb.enabled === 'boolean' ? cb.enabled : true,
    visible: typeof cb.visible === 'boolean' ? cb.visible : false,
    fitTarget:
      cb.fitTarget === 'pitch' ||
      cb.fitTarget === 'canvas' ||
      cb.fitTarget === 'custom'
        ? cb.fitTarget
        : fallback.fitTarget,
  };
}

export function normalizePhases(
  root: Record<string, unknown>,
): [DomainTacticalPhase, ...DomainTacticalPhase[]] {
  let rawPhases: unknown[] = [];
  if (Array.isArray(root.phases) && root.phases.length > 0) {
    rawPhases = root.phases;
  } else if (Array.isArray(root.slides) && root.slides.length > 0) {
    rawPhases = [
      { id: crypto.randomUUID(), name: 'Phase 1', slides: root.slides },
    ];
  } else {
    rawPhases = [{ id: crypto.randomUUID(), name: 'Phase 1', slides: [{}] }];
  }

  const phasesList: DomainTacticalPhase[] = rawPhases.map((rawP, pIdx) => {
    const p = (rawP && typeof rawP === 'object' ? rawP : {}) as Record<
      string,
      unknown
    >;
    const phaseId =
      typeof p.id === 'string' && p.id ? p.id : crypto.randomUUID();
    const phaseName =
      typeof p.name === 'string' && p.name ? p.name : `Phase ${pIdx + 1}`;
    const rawSlidesList: unknown[] =
      Array.isArray(p.slides) && p.slides.length > 0 ? p.slides : [{}];
    const firstSlide =
      rawSlidesList[0] && typeof rawSlidesList[0] === 'object'
        ? (rawSlidesList[0] as Record<string, unknown>)
        : {};

    let aspectRatio: AspectRatio = '4:5';
    if (isAspectRatio(p.aspectRatio)) {
      aspectRatio = p.aspectRatio;
    } else if (isAspectRatio(firstSlide.aspectRatio)) {
      aspectRatio = firstSlide.aspectRatio;
    } else if (isAspectRatio(root.aspectRatio)) {
      aspectRatio = root.aspectRatio;
    }

    const boundaryBox = resolveBoundaryBox(
      p.boundaryBox ?? firstSlide.boundaryBox ?? root.boundaryBox,
      aspectRatio,
    );

    let backgroundType: 'pitch' | 'image' | 'blank' = 'pitch';
    const candidateBg =
      p.backgroundType ?? firstSlide.backgroundType ?? root.backgroundType;
    if (
      candidateBg === 'pitch' ||
      candidateBg === 'image' ||
      candidateBg === 'blank'
    ) {
      backgroundType = candidateBg;
    }

    const backgroundImageUrl =
      typeof p.backgroundImageUrl === 'string'
        ? p.backgroundImageUrl
        : typeof firstSlide.backgroundImageUrl === 'string'
          ? firstSlide.backgroundImageUrl
          : typeof root.backgroundImageUrl === 'string'
            ? root.backgroundImageUrl
            : undefined;

    const directorCamera =
      p.directorCamera && typeof p.directorCamera === 'object'
        ? (p.directorCamera as DomainTacticalPhase['directorCamera'])
        : undefined;

    const videoPreset = normalizeVideoPreset(p.videoPreset);

    const slides: [DomainSlide, ...DomainSlide[]] = [
      normalizeSlide(rawSlidesList[0], 0),
      ...rawSlidesList.slice(1).map((s, idx) => normalizeSlide(s, idx + 1)),
    ];

    return {
      id: phaseId,
      name: phaseName,
      aspectRatio,
      boundaryBox,
      backgroundType,
      backgroundImageUrl,
      directorCamera,
      videoPreset,
      aiDirection:
        typeof p.aiDirection === 'string' && p.aiDirection.trim().length > 0
          ? p.aiDirection.slice(0, 4000)
          : undefined,
      slides,
    };
  });

  const [firstPhase, ...restPhases] = phasesList;
  return [firstPhase, ...restPhases];
}
