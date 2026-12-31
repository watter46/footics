/**
 * Helpers for normalizing, validating, and resolving beat/slide entries
 * and arrow timing overrides from an AI-generated 2.5D patch.
 */

import type { resolveEffectiveSlideSegments } from '@/lib/tactical/engine/slide-timing';
import type {
  TacticalExportSharePayload,
  TacticalSceneLike,
} from '@/lib/tactical/export/share-payload';
import type {
  FocusBadgeBehavior,
  FocusBadgeMode,
  MotionTrailMode,
  Tactical25DArrowTimingOverride,
} from '@/lib/types/tactical/domain-hierarchy';
import type { PitchLocalPoint } from '../projection';
import { resolveArrowPitchPoints } from './deterministic-layout';
import { isInsidePitchBounds } from './patch-camera-and-validation';
import {
  applyPlayerPatches,
  convertArrowPatch,
  convertZonePatch,
} from './patch-entity-converters';
import type {
  Ai25DArrowPatch,
  Ai25DCalloutPatch,
  Ai25DPatch,
  Ai25DZonePatch,
} from './patch-schema';

export interface NormalizedEntry {
  readonly key: string;
  readonly sourceSlideIndex: number;
  readonly callouts: readonly Ai25DCalloutPatch[];
  readonly arrows: readonly Ai25DArrowPatch[];
  readonly zones: readonly Ai25DZonePatch[];
  readonly focusPlayerIds: readonly string[];
  readonly labeledPlayerIds?: readonly string[];
  readonly connectLines: readonly {
    readonly fromPlayerId: string;
    readonly toPlayerId: string;
  }[];
  readonly showFocusBadge?: boolean;
  readonly focusBadgeMode?: FocusBadgeMode;
  readonly focusBadgeBehavior?: FocusBadgeBehavior;
  readonly dimOthersOpacity?: number;
  readonly motionTrail?: MotionTrailMode;
  readonly motionTrailFadeAfterMove?: boolean;
}

function toNormalizedEntry(
  key: string,
  sourceSlideIndex: number,
  item: Partial<Omit<NormalizedEntry, 'key' | 'sourceSlideIndex'>>,
): NormalizedEntry {
  return {
    ...item,
    key,
    sourceSlideIndex,
    callouts: item.callouts ?? [],
    arrows: item.arrows ?? [],
    zones: item.zones ?? [],
    focusPlayerIds: item.focusPlayerIds ?? [],
    connectLines: item.connectLines ?? [],
  };
}

export function normalizeEntries(
  patch: Ai25DPatch,
  errors: string[],
): NormalizedEntry[] {
  const entries: NormalizedEntry[] = [];
  if (patch.beats) {
    const seenBeatIds = new Set<string>();
    let prevSourceSlideIndex = -1;
    for (let i = 0; i < patch.beats.length; i++) {
      const beat = patch.beats[i];
      if (seenBeatIds.has(beat.beatId))
        errors.push(`beats[${i}]: duplicate beatId "${beat.beatId}"`);
      seenBeatIds.add(beat.beatId);
      if (i > 0 && beat.sourceSlideIndex < prevSourceSlideIndex) {
        errors.push(
          `beats[${i}]: sourceSlideIndex ${beat.sourceSlideIndex} must be >= previous ${prevSourceSlideIndex} (monotonic non-decreasing)`,
        );
      }
      prevSourceSlideIndex = beat.sourceSlideIndex;
      entries.push(
        toNormalizedEntry(`beat[${beat.beatId}]`, beat.sourceSlideIndex, beat),
      );
    }
    return entries;
  }
  for (const s of patch.slides ?? []) {
    entries.push(toNormalizedEntry(`slide[${s.slideIndex}]`, s.slideIndex, s));
  }
  return entries;
}

export function validateAndResolveEntries(
  entries: readonly NormalizedEntry[],
  slideCount: number,
  slidePlayerIdsList: readonly Set<string>[],
  slidePlayerPositionsList: readonly ReadonlyMap<string, PitchLocalPoint>[],
  errors: string[],
): Array<Map<string, readonly PitchLocalPoint[]>> {
  const resolvedByEntry = entries.map(
    () => new Map<string, readonly PitchLocalPoint[]>(),
  );
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const idx = entry.sourceSlideIndex;
    if (idx < 0 || idx >= slideCount) {
      errors.push(
        `${entry.key}: sourceSlideIndex ${idx} is out of range (0..${Math.max(0, slideCount - 1)})`,
      );
      continue;
    }
    for (const [k, n, max] of [
      ['callouts', entry.callouts.length, 1],
      ['arrows', entry.arrows.length, 3],
      ['zones', entry.zones.length, 2],
    ] as const) {
      if (n > max)
        errors.push(`${entry.key}: ${k} count ${n} exceeds max ${max}`);
    }
    const validIds = slidePlayerIdsList[idx];
    const playerPositions = slidePlayerPositionsList[idx];
    const pushIfOutside = (label: string, x: number, y: number) => {
      if (!isInsidePitchBounds(x) || !isInsidePitchBounds(y))
        errors.push(`${label} (${x}, ${y}) is outside pitch bounds [0, 100]`);
    };
    const checkId = (id: string | undefined, label: string, kind: string) => {
      if (id && !validIds.has(id))
        errors.push(`${entry.key}${label}: unknown ${kind} "${id}"`);
    };
    for (const id of entry.focusPlayerIds)
      checkId(id, '.focusPlayerIds', 'playerId');
    for (const id of entry.labeledPlayerIds ?? [])
      checkId(id, '.labeledPlayerIds', 'playerId');
    for (const l of entry.connectLines) {
      checkId(l.fromPlayerId, '.connectLines', 'fromPlayerId');
      checkId(l.toPlayerId, '.connectLines', 'toPlayerId');
    }
    for (const c of entry.callouts) {
      checkId(c.targetPlayerId, `.callouts[${c.id}]`, 'targetPlayerId');
      if (c.targetPitch)
        pushIfOutside(
          `${entry.key}.callouts[${c.id}].targetPitch`,
          c.targetPitch.x,
          c.targetPitch.y,
        );
    }
    for (const arrow of entry.arrows) {
      checkId(arrow.sourcePlayerId, `.arrows[${arrow.id}]`, 'sourcePlayerId');
      checkId(arrow.targetPlayerId, `.arrows[${arrow.id}]`, 'targetPlayerId');
      const resolved = resolveArrowPitchPoints(arrow, playerPositions);
      if (!resolved.ok) {
        errors.push(`${entry.key}.arrows[${arrow.id}]: ${resolved.error}`);
        continue;
      }
      for (let pIdx = 0; pIdx < resolved.points.length; pIdx++)
        pushIfOutside(
          `${entry.key}.arrows[${arrow.id}].points[${pIdx}]`,
          resolved.points[pIdx].x,
          resolved.points[pIdx].y,
        );
      resolvedByEntry[i].set(arrow.id, resolved.points);
    }
    for (const z of entry.zones) {
      checkId(z.targetPlayerId, `.zones[${z.id}]`, 'targetPlayerId');
      pushIfOutside(`${entry.key}.zones[${z.id}] center`, z.x, z.y);
    }
  }
  return resolvedByEntry;
}

export function buildArrowTimings(
  entries: readonly NormalizedEntry[],
  isBeatsMode: boolean,
  segs: ReturnType<typeof resolveEffectiveSlideSegments>,
  patch: Ai25DPatch,
  existingTimings: Record<string, Tactical25DArrowTimingOverride> | undefined,
): Record<string, Tactical25DArrowTimingOverride> | null {
  const segBySlideIndex = new Map(segs.map((s) => [s.slideIndex, s]));
  const explicit = patch.overlayOverrides?.arrowTimings;
  let next: Record<string, Tactical25DArrowTimingOverride> | null = null;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const seg = segBySlideIndex.get(isBeatsMode ? i : entry.sourceSlideIndex);
    if (!seg) continue;
    const segStartSec = seg.startTimeMs / 1000;
    const preMoveSec = seg.playerPreMoveMs / 1000;
    const moveSec = seg.playerMoveMs / 1000;
    const moveStartSec = segStartSec + preMoveSec;
    const moveEndSec = moveStartSec + moveSec;
    const segEndSec = (seg.startTimeMs + seg.effectiveDurationMs) / 1000;
    for (const arrow of entry.arrows) {
      if (
        !arrow.drawWithMotion &&
        !arrow.hideAfterMove &&
        !arrow.flowDash &&
        !arrow.hideOnMoveStart &&
        arrow.drawInPreMove === undefined &&
        arrow.drawDurationMs === undefined
      )
        continue;
      if (explicit?.[arrow.id] !== undefined) continue;
      if (!next) next = { ...existingTimings };
      const useHide = arrow.hideOnMoveStart === true && preMoveSec > 0;
      const usePreMoveDraw =
        preMoveSec > 0 &&
        (arrow.drawInPreMove === true ||
          (arrow.kind === 'pass' && useHide && arrow.drawInPreMove !== false));
      const isTwoStage = useHide && usePreMoveDraw;
      const startSec =
        !useHide && arrow.drawWithMotion === true ? moveStartSec : segStartSec;
      const endSec = isTwoStage
        ? Math.min(segEndSec, moveStartSec + 0.18)
        : useHide
          ? Math.min(segEndSec, moveStartSec + 0.15)
          : arrow.hideAfterMove === true
            ? Math.min(segEndSec, moveEndSec + 0.3)
            : segEndSec;
      const rawDrawSec =
        arrow.drawDurationMs !== undefined
          ? arrow.drawDurationMs / 1000
          : undefined;
      const drawDurationSec = isTwoStage
        ? Math.min(preMoveSec * 0.9, rawDrawSec ?? preMoveSec * 0.65)
        : useHide
          ? Math.min(0.15, Math.max(0.05, preMoveSec * 0.3))
          : rawDrawSec !== undefined
            ? arrow.drawInPreMove === true && preMoveSec > 0
              ? Math.min(preMoveSec * 0.9, rawDrawSec)
              : rawDrawSec
            : arrow.drawWithMotion === true
              ? moveSec > 0
                ? moveSec
                : 0.4
              : arrow.flowDash === true
                ? 0.15
                : undefined;
      const fadeInSec = isTwoStage
        ? Math.min(0.12, Math.max(0.04, (drawDurationSec ?? 0) * 0.25))
        : 0.15;
      const fadeOutSec = isTwoStage ? 0.18 : 0.15;
      next[arrow.id] = {
        startSec,
        endSec,
        ...(drawDurationSec !== undefined ? { drawDurationSec } : {}),
        ...(useHide ? { fadeInSec, fadeOutSec, hideOnMoveStart: true } : {}),
        ...(arrow.flowDash === true ? { flowDash: true } : {}),
        ...(arrow.flowDash === true && arrow.flowDashSpeedPxPerSec !== undefined
          ? { flowDashSpeedPxPerSec: arrow.flowDashSpeedPxPerSec }
          : {}),
      };
    }
  }
  return next;
}

export function applyEntryPatchesToScenes(
  nextScenes: TacticalSceneLike[],
  entries: readonly NormalizedEntry[],
  resolvedByEntry: readonly ReadonlyMap<string, readonly PitchLocalPoint[]>[],
  isBeatsMode: boolean,
  aspectRatio: TacticalExportSharePayload['aspectRatio'],
): void {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const targetIdx = isBeatsMode ? i : entry.sourceSlideIndex;
    const scene = nextScenes[targetIdx];
    const arrowPointsMap = resolvedByEntry[i];
    const addedArrows = entry.arrows.map((a) =>
      convertArrowPatch(a, arrowPointsMap.get(a.id) ?? [], aspectRatio, scene),
    );
    const addedZones = entry.zones.map((z) => convertZonePatch(z, aspectRatio));
    const connectMap = new Map<string, string[]>();
    for (const line of entry.connectLines) {
      const list = connectMap.get(line.fromPlayerId) ?? [];
      list.push(line.toPlayerId);
      connectMap.set(line.fromPlayerId, list);
    }
    const existingArrows = Array.isArray(scene.arrows) ? scene.arrows : [];
    const existingZones = Array.isArray(scene.zones) ? scene.zones : [];
    nextScenes[targetIdx] = {
      ...scene,
      players: applyPlayerPatches(
        scene.players,
        new Set(entry.focusPlayerIds),
        connectMap,
      ),
      arrows: [...existingArrows, ...addedArrows],
      zones: [...existingZones, ...addedZones],
    };
  }
}
