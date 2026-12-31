/**
 * Per-player beat-boundary focus badge fades and arrow-synced fade-out math
 * for 2.5D tactical timelines.
 * Pure TypeScript module with zero React/DOM/Remotion dependencies.
 */

import type {
  FocusBadgeMode,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import { resolveFocusBadgeLabel } from './resolve-players-and-ball';
import { isManMarkArrow } from './resolve-zones-and-marks';
import type { SlideSpan } from './timeline-types';

const DEFAULT_FADE_IN_SEC = 0.2;
const DEFAULT_FADE_IN_DELAY_SEC = 0.1;
const DEFAULT_FADE_OUT_SEC = 0.15;

export function resolveSpanLabeledPlayerIds(
  span: SlideSpan | undefined,
  overlayOverrides: Tactical25DOverlayOverrides | null,
): ReadonlySet<string> {
  const ids = new Set<string>();
  if (!span) return ids;

  const slideOverride = overlayOverrides?.slideOverrides?.[span.slide.id];
  if (slideOverride?.showFocusBadge === false) return ids;

  const labeledPlayerIdSet = Array.isArray(slideOverride?.labeledPlayerIds)
    ? new Set(slideOverride.labeledPlayerIds)
    : null;

  const ringTargetPlayerIds = new Set<string>();
  for (const callout of span.slide.callouts ?? []) {
    if (callout.targetRing && callout.targetPlayerId) {
      ringTargetPlayerIds.add(callout.targetPlayerId);
    }
  }

  const focusBadgeMode: FocusBadgeMode =
    slideOverride?.focusBadgeMode ?? overlayOverrides?.focusBadgeMode ?? 'name';

  for (const player of span.slide.players) {
    if (player.area !== 'pitch') continue;
    const isHighlighted =
      player.focus?.enabled === true || ringTargetPlayerIds.has(player.id);
    if (!isHighlighted) continue;
    if (labeledPlayerIdSet !== null && !labeledPlayerIdSet.has(player.id)) {
      continue;
    }
    if (resolveFocusBadgeLabel(player, focusBadgeMode) !== undefined) {
      ids.add(player.id);
    }
  }
  return ids;
}

export function computePlayerBadgeBoundaryOpacityMap(params: {
  readonly spans: readonly SlideSpan[];
  readonly activeSpanIndex: number;
  readonly timeSec: number;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
}): ReadonlyMap<string, number> {
  const { spans, activeSpanIndex, timeSec, overlayOverrides } = params;
  const result = new Map<string, number>();
  const activeSpan = spans[activeSpanIndex];
  if (!activeSpan) return result;

  const prevIds = resolveSpanLabeledPlayerIds(
    activeSpanIndex > 0 ? spans[activeSpanIndex - 1] : undefined,
    overlayOverrides,
  );
  const currIds = resolveSpanLabeledPlayerIds(activeSpan, overlayOverrides);
  const isLastBeat = activeSpanIndex >= spans.length - 1;
  const nextIds = isLastBeat
    ? new Set<string>()
    : resolveSpanLabeledPlayerIds(spans[activeSpanIndex + 1], overlayOverrides);

  const dur = Math.max(0.001, activeSpan.endSec - activeSpan.startSec);
  const elapsed = Math.max(0, timeSec - activeSpan.startSec);
  const remaining = Math.max(0, activeSpan.endSec - timeSec);

  const fadeInDelay =
    activeSpanIndex === 0 ? 0 : Math.min(DEFAULT_FADE_IN_DELAY_SEC, dur * 0.2);
  const fadeInSec =
    activeSpanIndex === 0
      ? Math.min(DEFAULT_FADE_IN_SEC, dur * 0.4)
      : Math.min(DEFAULT_FADE_IN_SEC, Math.max(0.05, dur * 0.35));
  const fadeOutSec = Math.min(DEFAULT_FADE_OUT_SEC, dur * 0.3);

  for (const id of currIds) {
    const isNew = !prevIds.has(id);
    const isLeaving = !isLastBeat && !nextIds.has(id);

    let alpha = 1;
    if (isNew) {
      if (elapsed <= fadeInDelay) {
        alpha = 0;
      } else {
        alpha = Math.min(
          1,
          (elapsed - fadeInDelay) / Math.max(0.001, fadeInSec),
        );
      }
    }
    if (isLeaving && remaining < fadeOutSec) {
      const outAlpha = Math.max(0, remaining / Math.max(0.001, fadeOutSec));
      alpha = Math.min(alpha, outAlpha);
    }
    result.set(id, Math.max(0, Math.min(1, alpha)));
  }

  return result;
}

export function computeArrowsEndFadeOpacity(params: {
  readonly activeSpan: SlideSpan | undefined;
  readonly timeSec: number;
  readonly overlayOverrides: Tactical25DOverlayOverrides | null;
}): number {
  const { activeSpan, timeSec, overlayOverrides } = params;
  if (!activeSpan) return 1;

  const nonManMarkArrows = activeSpan.slide.arrows.filter(
    (a) => !isManMarkArrow(a),
  );
  if (nonManMarkArrows.length === 0) return 1;

  let arrowsEndSec = -Infinity;
  let fadeOutSec = DEFAULT_FADE_OUT_SEC;

  for (const arrow of nonManMarkArrows) {
    const ov = overlayOverrides?.arrowTimings?.[arrow.id];
    const endSec = ov?.endSec ?? activeSpan.endSec;
    if (endSec > arrowsEndSec) {
      arrowsEndSec = endSec;
      fadeOutSec = ov?.fadeOutSec ?? DEFAULT_FADE_OUT_SEC;
    }
  }

  if (timeSec >= arrowsEndSec) return 0;
  const fadeStartSec = arrowsEndSec - Math.max(0.001, fadeOutSec);
  if (timeSec <= fadeStartSec) return 1;
  return Math.max(
    0,
    Math.min(1, (arrowsEndSec - timeSec) / Math.max(0.001, fadeOutSec)),
  );
}
