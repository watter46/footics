/**
 * Applies and deterministically validates an AI-generated 2.5D patch
 * against a TacticalExportSharePayload without mutating base player/ball/photo data.
 */

import {
  sharePayloadToNormalizedProject,
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
  type TacticalPlayerLike,
  type TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type {
  DomainArrowAnnotation,
  DomainCallout,
  DomainZoneAnnotation,
} from '@/lib/types/tactical/domain-entities';
import {
  type ConnectLine,
  ConnectLineSchema,
} from '@/lib/types/tactical/effect-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import {
  type PinOverlapWarning,
  validatePhasePinDistances,
} from '../pin-validator';
import {
  pitchLocalToScreenNorm,
  scaleZoneDimsFromPitchLocal,
} from '../projection';
import {
  type Ai25DArrowPatch,
  type Ai25DCalloutPatch,
  type Ai25DPatch,
  Ai25DPatchSchema,
  type Ai25DZonePatch,
} from './patch-schema';

export type { Ai25DPatch };

export interface Apply25DPatchResult {
  readonly ok: boolean;
  readonly payload?: TacticalExportSharePayload;
  readonly errors: readonly string[];
  readonly pinWarnings: readonly PinOverlapWarning[];
}

const PITCH_MIN = 2;
const PITCH_MAX = 98;

function isInsidePitchBounds(value: number): boolean {
  return value >= PITCH_MIN && value <= PITCH_MAX;
}

function getSlidePlayerIds(scene: TacticalSceneLike): Set<string> {
  const ids = new Set<string>();
  const players = scene.players;
  if (!players) return ids;

  if (Array.isArray(players)) {
    for (const p of players) {
      if (p && p.id !== undefined) {
        ids.add(String(p.id));
      }
    }
  } else {
    for (const [key, p] of Object.entries(players)) {
      ids.add(p?.id !== undefined ? String(p.id) : key);
    }
  }
  return ids;
}

function convertArrowPatch(
  arrow: Ai25DArrowPatch,
  aspectRatio: AspectRatio,
): DomainArrowAnnotation {
  const points = arrow.points.map((pt) => {
    const mapped = pitchLocalToScreenNorm(pt, aspectRatio);
    return {
      x: clampToScreenNorm(mapped.x),
      y: clampToScreenNorm(mapped.y),
    };
  });

  if (arrow.kind === 'man_mark') {
    return {
      id: arrow.id,
      annotationType: 'arrow',
      arrowType: 'defend',
      curveType: arrow.curveType ?? 'straight',
      points,
      color: '#F59E0B',
      strokeWidth: 2,
      dashArray: [6, 5],
      startMarker: 'dot',
      endMarker: 'dot',
      sourcePlayerId: arrow.sourcePlayerId,
      targetPlayerId: arrow.targetPlayerId,
    };
  }

  return {
    id: arrow.id,
    annotationType: 'arrow',
    arrowType: arrow.kind,
    curveType: arrow.curveType ?? 'straight',
    points,
    color:
      arrow.kind === 'pass'
        ? '#FFFFFF'
        : arrow.kind === 'dribble'
          ? '#38BDF8'
          : '#FDE047',
    strokeWidth: 3,
    dashArray: arrow.kind === 'move' ? [8, 6] : [],
    startMarker: 'none',
    endMarker: 'arrow',
    sourcePlayerId: arrow.sourcePlayerId,
    targetPlayerId: arrow.targetPlayerId,
  };
}

function convertZonePatch(
  zone: Ai25DZonePatch,
  aspectRatio: AspectRatio,
): DomainZoneAnnotation {
  const center = pitchLocalToScreenNorm({ x: zone.x, y: zone.y }, aspectRatio);
  const dims = scaleZoneDimsFromPitchLocal(
    { width: zone.width, height: zone.height },
    aspectRatio,
  );

  if (zone.kind === 'block') {
    return {
      id: zone.id,
      annotationType: 'zone',
      shapeType: 'rect',
      zoneType: 'pressing',
      x: clampToScreenNorm(center.x),
      y: clampToScreenNorm(center.y),
      width: dims.width,
      height: dims.height,
      rotation: zone.rotation ?? 0,
      color: '#94A3B8',
      opacity: 0.14,
      strokeColor: '#CBD5E1',
      strokeWidth: 2,
      label: zone.label,
    };
  }

  if (zone.kind === 'danger') {
    return {
      id: zone.id,
      annotationType: 'zone',
      shapeType: 'ellipse',
      zoneType: 'danger',
      x: clampToScreenNorm(center.x),
      y: clampToScreenNorm(center.y),
      width: dims.width,
      height: dims.height,
      rotation: zone.rotation ?? 0,
      color: '#EF4444',
      opacity: 0.35,
      strokeWidth: 0,
      label: zone.label,
      targetPlayerId: zone.targetPlayerId,
    };
  }

  return {
    id: zone.id,
    annotationType: 'zone',
    shapeType: 'ellipse',
    zoneType: 'space',
    x: clampToScreenNorm(center.x),
    y: clampToScreenNorm(center.y),
    width: dims.width,
    height: dims.height,
    rotation: zone.rotation ?? 0,
    color: '#4ADE80',
    opacity: 0.32,
    strokeWidth: 0,
    label: zone.label,
    targetPlayerId: zone.targetPlayerId,
  };
}

function convertCalloutPatch(
  callout: Ai25DCalloutPatch,
  aspectRatio: AspectRatio,
): DomainCallout {
  const targetPitch = callout.targetPitch
    ? (() => {
        const mapped = pitchLocalToScreenNorm(callout.targetPitch, aspectRatio);
        return {
          x: clampToScreenNorm(mapped.x),
          y: clampToScreenNorm(mapped.y),
        };
      })()
    : undefined;

  return {
    id: callout.id,
    lines: [...callout.lines],
    phase: callout.phase,
    screenX: callout.screenX,
    screenY: callout.screenY,
    targetPlayerId: callout.targetPlayerId,
    targetPitch,
    targetRing: callout.targetRing ?? false,
  };
}

function mergeConnectLines(
  fromPlayerId: string,
  existing: unknown,
  additions: readonly string[],
): ConnectLine[] {
  const result: ConnectLine[] = [];
  const seenToPlayerIds = new Set<string>();

  if (Array.isArray(existing)) {
    for (const item of existing) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        continue;
      }
      const rec = item as Record<string, unknown>;
      if (typeof rec.toPlayerId !== 'string') {
        continue;
      }
      const toPlayerId = rec.toPlayerId;
      if (seenToPlayerIds.has(toPlayerId)) {
        continue;
      }
      const candidate = {
        ...rec,
        id:
          typeof rec.id === 'string' && rec.id.length > 0
            ? rec.id
            : `ai-cl-${fromPlayerId}-${toPlayerId}`,
        toPlayerId,
      };
      const parsed = ConnectLineSchema.safeParse(candidate);
      if (parsed.success) {
        result.push(parsed.data);
        seenToPlayerIds.add(toPlayerId);
      }
    }
  }

  for (const toPlayerId of additions) {
    if (seenToPlayerIds.has(toPlayerId)) {
      continue;
    }
    result.push({
      id: `ai-cl-${fromPlayerId}-${toPlayerId}`,
      toPlayerId,
      lineStyle: 'solid',
      color: '#ffffff',
      strokeWidth: 3.5,
      visible: true,
    });
    seenToPlayerIds.add(toPlayerId);
  }

  return result;
}

function formatNormalizeError(err: unknown): string[] {
  if (
    err &&
    typeof err === 'object' &&
    'issues' in err &&
    Array.isArray((err as { issues?: unknown }).issues)
  ) {
    const issues = (
      err as {
        issues: ReadonlyArray<{ path?: readonly unknown[]; message?: unknown }>;
      }
    ).issues;
    if (issues.length > 0) {
      return issues.map((issue) => {
        const pathStr = Array.isArray(issue.path)
          ? issue.path.map(String).join('.') || 'root'
          : 'root';
        const message =
          typeof issue.message === 'string'
            ? issue.message
            : 'Invalid normalized payload';
        return `normalize:${pathStr}: ${message}`;
      });
    }
  }
  if (err instanceof Error) {
    return [`normalize: ${err.message}`];
  }
  return [`normalize: ${String(err)}`];
}

function applyPlayerPatches(
  players: TacticalSceneLike['players'],
  focusSet: ReadonlySet<string>,
  connectMap: ReadonlyMap<string, readonly string[]>,
): TacticalSceneLike['players'] {
  if (!players || (focusSet.size === 0 && connectMap.size === 0)) {
    return players;
  }

  const patchOne = (
    p: TacticalPlayerLike,
    fallbackId?: string,
  ): TacticalPlayerLike => {
    const id = p.id !== undefined ? String(p.id) : (fallbackId ?? '');
    const needsFocus = focusSet.has(id);
    const additions = connectMap.get(id);
    if (!needsFocus && !additions) {
      return p;
    }

    const updated: TacticalPlayerLike = { ...p };
    if (needsFocus) {
      updated.focus = { enabled: true };
    }
    if (additions && additions.length > 0) {
      const existingRaw = (p as { connectLines?: unknown }).connectLines;
      updated.connectLines = mergeConnectLines(id, existingRaw, additions);
    }
    return updated;
  };

  if (Array.isArray(players)) {
    return players.map((p) => patchOne(p));
  }

  const next: Record<string, TacticalPlayerLike> = {};
  for (const [key, p] of Object.entries(players)) {
    next[key] = patchOne(p, key);
  }
  return next;
}

function resolveCanvasDims(aspectRatio: AspectRatio): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
    default:
      return { width: 1080, height: 1350 };
  }
}

export function applyAndValidateAi25DPatch(
  basePayload: TacticalExportSharePayload,
  rawPatch: unknown,
  options?: { readonly clearBoundaryBox?: boolean },
): Apply25DPatchResult {
  const parsedPatch = Ai25DPatchSchema.safeParse(rawPatch);
  if (!parsedPatch.success) {
    const errors = parsedPatch.error.issues.map(
      (issue) => `schema:${issue.path.join('.') || 'root'}: ${issue.message}`,
    );
    return { ok: false, errors, pinWarnings: [] };
  }

  const patch = parsedPatch.data;
  const errors: string[] = [];
  const slideCount = basePayload.scenes.length;
  const aspectRatio = basePayload.aspectRatio;

  const allPhasePlayerIds = new Set<string>();
  const slidePlayerIdsList = basePayload.scenes.map((scene) => {
    const ids = getSlidePlayerIds(scene);
    for (const id of ids) allPhasePlayerIds.add(id);
    return ids;
  });

  // Validate slide patches
  for (const slidePatch of patch.slides) {
    const idx = slidePatch.slideIndex;
    if (idx < 0 || idx >= slideCount) {
      errors.push(
        `slideIndex ${idx} is out of range (0..${Math.max(0, slideCount - 1)})`,
      );
      continue;
    }
    const validIds = slidePlayerIdsList[idx];

    for (const playerId of slidePatch.focusPlayerIds ?? []) {
      if (!validIds.has(playerId)) {
        errors.push(
          `slide[${idx}].focusPlayerIds: unknown playerId "${playerId}"`,
        );
      }
    }

    for (const line of slidePatch.connectLines ?? []) {
      if (!validIds.has(line.fromPlayerId)) {
        errors.push(
          `slide[${idx}].connectLines: unknown fromPlayerId "${line.fromPlayerId}"`,
        );
      }
      if (!validIds.has(line.toPlayerId)) {
        errors.push(
          `slide[${idx}].connectLines: unknown toPlayerId "${line.toPlayerId}"`,
        );
      }
    }

    for (const callout of slidePatch.callouts ?? []) {
      if (callout.targetPlayerId && !validIds.has(callout.targetPlayerId)) {
        errors.push(
          `slide[${idx}].callouts[${callout.id}]: unknown targetPlayerId "${callout.targetPlayerId}"`,
        );
      }
      if (callout.targetPitch) {
        if (
          !isInsidePitchBounds(callout.targetPitch.x) ||
          !isInsidePitchBounds(callout.targetPitch.y)
        ) {
          errors.push(
            `slide[${idx}].callouts[${callout.id}].targetPitch (${callout.targetPitch.x}, ${callout.targetPitch.y}) is outside pitch bounds [${PITCH_MIN}, ${PITCH_MAX}]`,
          );
        }
      }
    }

    for (const arrow of slidePatch.arrows ?? []) {
      if (arrow.sourcePlayerId && !validIds.has(arrow.sourcePlayerId)) {
        errors.push(
          `slide[${idx}].arrows[${arrow.id}]: unknown sourcePlayerId "${arrow.sourcePlayerId}"`,
        );
      }
      if (arrow.targetPlayerId && !validIds.has(arrow.targetPlayerId)) {
        errors.push(
          `slide[${idx}].arrows[${arrow.id}]: unknown targetPlayerId "${arrow.targetPlayerId}"`,
        );
      }
      for (let pIdx = 0; pIdx < arrow.points.length; pIdx++) {
        const pt = arrow.points[pIdx];
        if (!isInsidePitchBounds(pt.x) || !isInsidePitchBounds(pt.y)) {
          errors.push(
            `slide[${idx}].arrows[${arrow.id}].points[${pIdx}] (${pt.x}, ${pt.y}) is outside pitch bounds [${PITCH_MIN}, ${PITCH_MAX}]`,
          );
        }
      }
    }

    for (const zone of slidePatch.zones ?? []) {
      if (zone.targetPlayerId && !validIds.has(zone.targetPlayerId)) {
        errors.push(
          `slide[${idx}].zones[${zone.id}]: unknown targetPlayerId "${zone.targetPlayerId}"`,
        );
      }
      if (!isInsidePitchBounds(zone.x) || !isInsidePitchBounds(zone.y)) {
        errors.push(
          `slide[${idx}].zones[${zone.id}] center (${zone.x}, ${zone.y}) is outside pitch bounds [${PITCH_MIN}, ${PITCH_MAX}]`,
        );
      }
    }
  }

  for (const lg of patch.overlayOverrides?.lineGroups ?? []) {
    for (const playerId of lg.playerIds) {
      if (!allPhasePlayerIds.has(playerId)) {
        errors.push(
          `overlayOverrides.lineGroups[${lg.id}]: unknown playerId "${playerId}"`,
        );
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, pinWarnings: [] };
  }

  // Merge patches into a cloned scenes array
  const nextScenes = basePayload.scenes.map((scene) => ({ ...scene }));

  for (const slidePatch of patch.slides) {
    const idx = slidePatch.slideIndex;
    const scene = nextScenes[idx];

    const focusSet = new Set<string>(slidePatch.focusPlayerIds ?? []);
    const connectMap = new Map<string, string[]>();
    for (const line of slidePatch.connectLines ?? []) {
      const list = connectMap.get(line.fromPlayerId) ?? [];
      if (!list.includes(line.toPlayerId)) {
        list.push(line.toPlayerId);
      }
      connectMap.set(line.fromPlayerId, list);
    }

    const updatedPlayers = applyPlayerPatches(
      scene.players,
      focusSet,
      connectMap,
    );

    const existingArrows = Array.isArray(scene.arrows) ? scene.arrows : [];
    const addedArrows = (slidePatch.arrows ?? []).map((a) =>
      convertArrowPatch(a, aspectRatio),
    );

    const existingZones = Array.isArray(scene.zones) ? scene.zones : [];
    const addedZones = (slidePatch.zones ?? []).map((z) =>
      convertZonePatch(z, aspectRatio),
    );

    const existingCallouts = Array.isArray(scene.callouts)
      ? scene.callouts
      : [];
    const addedCallouts = (slidePatch.callouts ?? []).map((c) =>
      convertCalloutPatch(c, aspectRatio),
    );

    nextScenes[idx] = {
      ...scene,
      players: updatedPlayers,
      arrows:
        addedArrows.length > 0
          ? [...existingArrows, ...addedArrows]
          : scene.arrows,
      zones:
        addedZones.length > 0 ? [...existingZones, ...addedZones] : scene.zones,
      callouts:
        addedCallouts.length > 0
          ? [...existingCallouts, ...addedCallouts]
          : scene.callouts,
    };
  }

  const clearBoundaryBox = options?.clearBoundaryBox !== false;
  const cameraPreset = patch.cameraPreset ?? 'auto_cinematic';

  const candidatePayload: Record<string, unknown> = {
    ...basePayload,
    scenes: nextScenes,
    boundaryBox: clearBoundaryBox ? null : basePayload.boundaryBox,
    videoPreset: {
      renderMode: 'tactical_25d',
      theme: 'blue_charcoal_v2',
      cameraPreset,
      brand: patch.brand ?? basePayload.videoPreset?.brand,
      autoSlideLabelCard:
        patch.autoSlideLabelCard ??
        basePayload.videoPreset?.autoSlideLabelCard ??
        false,
    },
    overlayOverrides: patch.overlayOverrides ?? basePayload.overlayOverrides,
  };

  const validated =
    TacticalExportSharePayloadSchema.safeParse(candidatePayload);
  if (!validated.success) {
    const schemaErrors = validated.error.issues.map(
      (issue) => `payload:${issue.path.join('.') || 'root'}: ${issue.message}`,
    );
    return { ok: false, errors: schemaErrors, pinWarnings: [] };
  }

  const finalPayload = validated.data as TacticalExportSharePayload;
  let bundle: ReturnType<typeof sharePayloadToNormalizedProject>;
  try {
    bundle = sharePayloadToNormalizedProject(finalPayload);
  } catch (err) {
    return {
      ok: false,
      errors: formatNormalizeError(err),
      pinWarnings: [],
    };
  }
  const phase = bundle.project.phases[0];
  const dims = resolveCanvasDims(finalPayload.aspectRatio);
  const pinWarnings = phase
    ? validatePhasePinDistances({
        phase,
        width: dims.width,
        height: dims.height,
        cameraPreset,
        cameraOverrides: finalPayload.overlayOverrides?.camera,
      })
    : [];

  return {
    ok: true,
    payload: finalPayload,
    errors: [],
    pinWarnings,
  };
}
