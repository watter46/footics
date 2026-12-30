/**
 * Resolves 2.5D block boxes, area zones, line groups, and man-mark links
 * for a given timestamp.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import type {
  DomainArrowAnnotation,
  EllipseZone,
  PitchPlayer,
  RectZone,
} from '@/lib/types/tactical/domain-entities';
import type {
  DomainTacticalPhase,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import {
  buildCatmullRomPath,
  extractConnectedPlayerGroups,
  resolveManMarkGeometry,
} from '../geometry';
import {
  type PitchLocalPoint,
  scaleZoneDimsToPitchLocal,
  screenNormToPitchLocal,
} from '../projection';
import {
  computeFadeAlpha,
  mergeAcrossConsecutiveSlides,
} from './timeline-spans';
import type {
  ResolvedAreaZone25D,
  ResolvedBlockBox25D,
  ResolvedLineGroup25D,
  ResolvedManMark25D,
  SlideSpan,
} from './timeline-types';

const FADE_BLOCK_SEC = 0.45;
const FADE_LINE_GROUP_SEC = 0.2;
const FADE_AREA_SEC = 0.35;
const FADE_MAN_MARK_SEC = 0.25;

export interface ResolveZonesAndMarksParams {
  readonly spans: readonly SlideSpan[];
  readonly timeSec: number;
  readonly aspectRatio: DomainTacticalPhase['aspectRatio'];
  readonly pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
}

export interface ResolvedZonesAndMarksResult {
  readonly blockBoxes: readonly ResolvedBlockBox25D[];
  readonly areaZones: readonly ResolvedAreaZone25D[];
  readonly lineGroups: readonly ResolvedLineGroup25D[];
  readonly manMarks: readonly ResolvedManMark25D[];
  readonly manMarkPlayerIds: ReadonlySet<string>;
}

export function isManMarkArrow(arrow: DomainArrowAnnotation): boolean {
  return (
    arrow.arrowType === 'defend' ||
    (arrow.startMarker === 'dot' && arrow.endMarker === 'dot')
  );
}

function resolveManMarkPoints(
  arrow: DomainArrowAnnotation,
  aspectRatio: DomainTacticalPhase['aspectRatio'],
  pitchPlayersById: ReadonlyMap<string, PitchLocalPoint>,
): PitchLocalPoint[] {
  const pts = arrow.points.map((p) =>
    screenNormToPitchLocal({ x: p.x, y: p.y }, aspectRatio),
  );
  if (pts.length >= 2) {
    if (arrow.sourcePlayerId) {
      const src = pitchPlayersById.get(arrow.sourcePlayerId);
      if (src) pts[0] = src;
    }
    if (arrow.targetPlayerId) {
      const dst = pitchPlayersById.get(arrow.targetPlayerId);
      if (dst) pts[pts.length - 1] = dst;
    }
  }
  return pts;
}

export function resolveZonesAndMarks(
  params: ResolveZonesAndMarksParams,
): ResolvedZonesAndMarksResult {
  const { spans, timeSec, aspectRatio, pitchPlayersById, overlayOverrides } =
    params;

  // Block boxes (RectZone: buildup | generic)
  const mergedBlocks = mergeAcrossConsecutiveSlides(spans, (slide) =>
    slide.zones.filter(
      (z): z is RectZone =>
        z.shapeType === 'rect' &&
        (z.zoneType === 'buildup' || z.zoneType === 'generic'),
    ),
  );
  const blockBoxes: ResolvedBlockBox25D[] = [];
  for (const entry of mergedBlocks) {
    const timingOverride = overlayOverrides?.zoneTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(timeSec, startSec, endSec, FADE_BLOCK_SEC);
    if (opacity <= 0) continue;

    const z = entry.item;
    const pos = screenNormToPitchLocal({ x: z.x, y: z.y }, aspectRatio);
    const dims = scaleZoneDimsToPitchLocal(
      { width: z.width, height: z.height },
      aspectRatio,
    );
    blockBoxes.push({
      id: z.id,
      x: pos.x,
      y: pos.y,
      width: dims.width,
      height: dims.height,
      rotation: z.rotation ?? 0,
      label: z.label,
      opacity,
    });
  }

  // Area zones (EllipseZone: danger | pressing | space | highlight)
  const mergedAreas = mergeAcrossConsecutiveSlides(spans, (slide) =>
    slide.zones.filter(
      (z): z is EllipseZone =>
        z.shapeType === 'ellipse' &&
        (z.zoneType === 'danger' ||
          z.zoneType === 'pressing' ||
          z.zoneType === 'space' ||
          z.zoneType === 'highlight'),
    ),
  );
  const areaZones: ResolvedAreaZone25D[] = [];
  for (const entry of mergedAreas) {
    const timingOverride = overlayOverrides?.zoneTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(timeSec, startSec, endSec, FADE_AREA_SEC);
    if (opacity <= 0) continue;

    const z = entry.item;
    const targetPos = z.targetPlayerId
      ? pitchPlayersById.get(z.targetPlayerId)
      : undefined;
    const center =
      targetPos ?? screenNormToPitchLocal({ x: z.x, y: z.y }, aspectRatio);
    const dims = scaleZoneDimsToPitchLocal(
      { width: z.width, height: z.height },
      aspectRatio,
    );
    const variant =
      z.zoneType === 'danger' || z.zoneType === 'pressing'
        ? 'danger'
        : 'exploited';

    areaZones.push({
      id: z.id,
      cx: center.x,
      cy: center.y,
      rx: dims.width / 2,
      ry: dims.height / 2,
      rotation: z.rotation ?? 0,
      variant,
      opacity,
    });
  }

  // Line groups (connectLines or overrides)
  const lineGroups: ResolvedLineGroup25D[] = [];
  if (overlayOverrides?.lineGroups && overlayOverrides.lineGroups.length > 0) {
    for (const lg of overlayOverrides.lineGroups) {
      const opacity = computeFadeAlpha(
        timeSec,
        lg.startSec,
        lg.endSec,
        FADE_LINE_GROUP_SEC,
      );
      if (opacity <= 0) continue;
      const pts = lg.playerIds
        .map((id) => pitchPlayersById.get(id))
        .filter((p): p is PitchLocalPoint => p !== undefined);
      if (pts.length < 2) continue;
      lineGroups.push({
        id: lg.id,
        playerIds: lg.playerIds,
        pathD: buildCatmullRomPath(pts),
        opacity,
      });
    }
  } else {
    const mergedLineGroups = mergeAcrossConsecutiveSlides(spans, (slide) => {
      const slidePitchPlayers = slide.players.filter(
        (p): p is PitchPlayer => p.area === 'pitch',
      );
      return extractConnectedPlayerGroups(slidePitchPlayers).map((group) => ({
        id: group.join('__'),
        playerIds: group,
      }));
    });
    for (const entry of mergedLineGroups) {
      const opacity = computeFadeAlpha(
        timeSec,
        entry.startSec,
        entry.endSec,
        FADE_LINE_GROUP_SEC,
      );
      if (opacity <= 0) continue;
      const pts = entry.item.playerIds
        .map((id) => pitchPlayersById.get(id))
        .filter((p): p is PitchLocalPoint => p !== undefined);
      if (pts.length < 2) continue;
      lineGroups.push({
        id: entry.id,
        playerIds: entry.item.playerIds,
        pathD: buildCatmullRomPath(pts),
        opacity,
      });
    }
  }

  // ManMarks
  const mergedManMarks = mergeAcrossConsecutiveSlides(spans, (slide) =>
    slide.arrows.filter(isManMarkArrow),
  );
  const manMarks: ResolvedManMark25D[] = [];
  const manMarkPlayerIds = new Set<string>();
  for (const entry of mergedManMarks) {
    const timingOverride = overlayOverrides?.arrowTimings?.[entry.id];
    const startSec = timingOverride?.startSec ?? entry.startSec;
    const endSec = timingOverride?.endSec ?? entry.endSec;
    const opacity = computeFadeAlpha(
      timeSec,
      startSec,
      endSec,
      FADE_MAN_MARK_SEC,
    );
    if (opacity <= 0) continue;

    const pts = resolveManMarkPoints(entry.item, aspectRatio, pitchPlayersById);
    if (pts.length < 2) continue;
    if (entry.item.sourcePlayerId) {
      manMarkPlayerIds.add(entry.item.sourcePlayerId);
    }
    if (entry.item.targetPlayerId) {
      manMarkPlayerIds.add(entry.item.targetPlayerId);
    }
    manMarks.push({
      id: entry.id,
      geometry: resolveManMarkGeometry(pts[0], pts[pts.length - 1]),
      opacity,
    });
  }

  return {
    blockBoxes,
    areaZones,
    lineGroups,
    manMarks,
    manMarkPlayerIds,
  };
}
