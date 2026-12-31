/**
 * Applies and deterministically validates an AI-generated 2.5D patch
 * against a TacticalExportSharePayload without mutating base player/ball/photo data.
 */

import { resolveEffectiveSlideSegments } from '@/lib/tactical/engine/slide-timing';
import {
  sharePayloadToNormalizedProject,
  type TacticalExportSharePayload,
  TacticalExportSharePayloadSchema,
  type TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import type { Tactical25DArrowTimingOverride } from '@/lib/types/tactical/domain-hierarchy';
import {
  type PinOverlapWarning,
  validatePhasePinDistances,
} from '../pin-validator';
import { resolvePitchLayout25D } from '../projection';
import {
  type ExpandedBeatMeta,
  expandBeatsToScenes,
  extractSlidePlayerPitchPositions,
  resolveCalloutScreenPosition,
} from './deterministic-layout';
import {
  buildBeatCameraKeyframes,
  buildOverlayOverridesFromPatch,
  formatNormalizeError,
  getSlidePlayerIds,
  resolveCanvasDims,
} from './patch-camera-and-validation';
import { convertCalloutPatch } from './patch-entity-converters';
import { resolveCalloutWithManMarkTarget } from './patch-position-resolver';
import { type Ai25DPatch, Ai25DPatchSchema } from './patch-schema';
import {
  applyEntryPatchesToScenes,
  buildArrowTimings,
  normalizeEntries,
  validateAndResolveEntries,
} from './patch-slide-applier';

export type { Ai25DPatch, ExpandedBeatMeta };

export interface Apply25DPatchResult {
  readonly ok: boolean;
  readonly payload?: TacticalExportSharePayload;
  readonly beatMeta?: readonly ExpandedBeatMeta[];
  readonly errors: readonly string[];
  readonly pinWarnings: readonly PinOverlapWarning[];
}

export function applyAndValidateAi25DPatch(
  basePayload: TacticalExportSharePayload,
  rawPatch: unknown,
  options?: { readonly clearBoundaryBox?: boolean },
): Apply25DPatchResult {
  const parsedPatch = Ai25DPatchSchema.safeParse(rawPatch);
  if (!parsedPatch.success) {
    return {
      ok: false,
      errors: parsedPatch.error.issues.map(
        (i) => `schema:${i.path.join('.') || 'root'}: ${i.message}`,
      ),
      pinWarnings: [],
    };
  }
  const patch = parsedPatch.data;
  const errors: string[] = [];
  const aspectRatio = basePayload.aspectRatio;
  const allPhasePlayerIds = new Set<string>();
  const slidePlayerIdsList = basePayload.scenes.map((scene) => {
    const ids = getSlidePlayerIds(scene);
    for (const id of ids) allPhasePlayerIds.add(id);
    return ids;
  });
  const slidePlayerPositionsList = basePayload.scenes.map((scene) =>
    extractSlidePlayerPitchPositions(scene, aspectRatio),
  );
  const isBeatsMode = patch.beats !== undefined;
  const entries = normalizeEntries(patch, errors);
  const resolvedByEntry = validateAndResolveEntries(
    entries,
    basePayload.scenes.length,
    slidePlayerIdsList,
    slidePlayerPositionsList,
    errors,
  );
  for (const lg of patch.overlayOverrides?.lineGroups ?? []) {
    for (const id of lg.playerIds)
      if (!allPhasePlayerIds.has(id))
        errors.push(
          `overlayOverrides.lineGroups[${lg.id}]: unknown playerId "${id}"`,
        );
  }
  if (errors.length > 0) return { ok: false, errors, pinWarnings: [] };

  let nextScenes: TacticalSceneLike[];
  let beatMeta: readonly ExpandedBeatMeta[];
  if (isBeatsMode && patch.beats) {
    const expanded = expandBeatsToScenes(basePayload.scenes, patch.beats);
    nextScenes = expanded.scenes;
    beatMeta = expanded.beatMeta;
  } else {
    nextScenes = basePayload.scenes.map((s) => ({ ...s }));
    beatMeta = [];
  }
  applyEntryPatchesToScenes(
    nextScenes,
    entries,
    resolvedByEntry,
    isBeatsMode,
    aspectRatio,
  );
  const clearBoundaryBox = options?.clearBoundaryBox !== false;
  const cameraPreset =
    patch.cameraPreset ??
    basePayload.videoPreset?.cameraPreset ??
    'auto_cinematic';
  const baseVideoPreset = {
    ...(basePayload.videoPreset ?? {}),
    renderMode: 'tactical_25d' as const,
    cameraPreset,
    ...(patch.autoSlideLabelCard !== undefined
      ? { autoSlideLabelCard: patch.autoSlideLabelCard }
      : {}),
    ...(patch.brand !== undefined ? { brand: patch.brand } : {}),
  };
  let nextOverlayOverrides = buildOverlayOverridesFromPatch({
    baseOverlayOverrides: basePayload.overlayOverrides,
    patch,
    entries,
    nextScenes,
    isBeatsMode,
  });
  const shouldExpandBeatCamera =
    isBeatsMode &&
    Boolean(patch.beats?.some((b) => b.camera !== undefined)) &&
    patch.overlayOverrides?.camera === undefined;
  const hasAnyCallouts = entries.some((e) => e.callouts.length > 0);
  const hasAnyArrowTimingFlags = entries.some((e) =>
    e.arrows.some(
      (a) =>
        a.drawWithMotion ||
        a.hideAfterMove ||
        a.flowDash ||
        a.hideOnMoveStart ||
        a.drawInPreMove !== undefined ||
        a.drawDurationMs !== undefined,
    ),
  );
  if (hasAnyCallouts || shouldExpandBeatCamera || hasAnyArrowTimingFlags) {
    const prov = TacticalExportSharePayloadSchema.safeParse({
      ...basePayload,
      scenes: nextScenes,
      boundaryBox: clearBoundaryBox ? null : basePayload.boundaryBox,
      videoPreset: baseVideoPreset,
      overlayOverrides: nextOverlayOverrides,
    });
    if (!prov.success)
      return {
        ok: false,
        errors: prov.error.issues.map(
          (i) => `payload:${i.path.join('.') || 'root'}: ${i.message}`,
        ),
        pinWarnings: [],
      };
    let provBundle: ReturnType<typeof sharePayloadToNormalizedProject>;
    try {
      provBundle = sharePayloadToNormalizedProject(
        prov.data as TacticalExportSharePayload,
      );
    } catch (err) {
      return { ok: false, errors: formatNormalizeError(err), pinWarnings: [] };
    }
    const provPhase = provBundle.project.phases[0];
    const dims = resolveCanvasDims(aspectRatio);
    const segs = provPhase
      ? resolveEffectiveSlideSegments(provPhase.slides)
      : [];
    if (hasAnyArrowTimingFlags && segs.length > 0) {
      const nextTimings = buildArrowTimings(
        entries,
        isBeatsMode,
        segs,
        patch,
        nextOverlayOverrides?.arrowTimings as
          | Record<string, Tactical25DArrowTimingOverride>
          | undefined,
      );
      if (nextTimings)
        nextOverlayOverrides = {
          ...nextOverlayOverrides,
          arrowTimings: nextTimings,
        };
    }
    if (shouldExpandBeatCamera && patch.beats && segs.length > 0) {
      const expandedCamera = buildBeatCameraKeyframes({
        beats: patch.beats,
        segments: segs,
        layout: resolvePitchLayout25D(dims.width, dims.height, aspectRatio),
      });
      if (expandedCamera.length > 0)
        nextOverlayOverrides = {
          ...nextOverlayOverrides,
          camera: expandedCamera,
        };
    }
    if (hasAnyCallouts) {
      const segBySlideIndex = new Map(segs.map((s) => [s.slideIndex, s]));
      const lastSeg = segs[segs.length - 1];
      const totalMs = lastSeg
        ? lastSeg.startTimeMs + lastSeg.effectiveDurationMs
        : 1000;
      const totalSec = Math.max(0.001, totalMs / 1000);
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (entry.callouts.length === 0) continue;
        const targetIdx = isBeatsMode ? i : entry.sourceSlideIndex;
        const scene = nextScenes[targetIdx];
        const seg = segBySlideIndex.get(targetIdx);
        const timeSec =
          (seg
            ? seg.playerPauseMs > 0
              ? seg.startTimeMs + seg.playerMoveMs + seg.playerPauseMs * 0.5
              : seg.startTimeMs + seg.effectiveDurationMs * 0.5
            : totalMs * 0.5) / 1000;
        const addedCallouts = entry.callouts.map((rawCallout) => {
          const c = resolveCalloutWithManMarkTarget(
            rawCallout,
            resolvedByEntry[i],
          );
          return convertCalloutPatch(
            c,
            aspectRatio,
            provPhase
              ? resolveCalloutScreenPosition({
                  callout: c,
                  playerPositions:
                    slidePlayerPositionsList[entry.sourceSlideIndex],
                  aspectRatio,
                  phase: provPhase,
                  timeSec,
                  totalSec,
                  width: dims.width,
                  height: dims.height,
                  cameraPreset,
                  cameraOverrides: nextOverlayOverrides?.camera,
                })
              : { screenX: c.screenX ?? 0.5, screenY: c.screenY ?? 0.18 },
          );
        });
        nextScenes[targetIdx] = {
          ...scene,
          callouts: [
            ...(Array.isArray(scene.callouts) ? scene.callouts : []),
            ...addedCallouts,
          ],
        };
      }
    }
  }
  const validated = TacticalExportSharePayloadSchema.safeParse({
    ...basePayload,
    scenes: nextScenes,
    boundaryBox: clearBoundaryBox ? null : basePayload.boundaryBox,
    videoPreset: baseVideoPreset,
    overlayOverrides: nextOverlayOverrides,
  });
  if (!validated.success)
    return {
      ok: false,
      errors: validated.error.issues.map(
        (i) => `payload:${i.path.join('.') || 'root'}: ${i.message}`,
      ),
      pinWarnings: [],
    };
  const finalPayload = validated.data as TacticalExportSharePayload;
  let bundle: ReturnType<typeof sharePayloadToNormalizedProject>;
  try {
    bundle = sharePayloadToNormalizedProject(finalPayload);
  } catch (err) {
    return { ok: false, errors: formatNormalizeError(err), pinWarnings: [] };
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
  return { ok: true, payload: finalPayload, beatMeta, errors: [], pinWarnings };
}
