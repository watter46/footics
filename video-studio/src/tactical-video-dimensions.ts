import type { VideoExportResolution } from '@/lib/tactical/export/share-payload';
import type { VideoRenderMode } from '@/lib/types/tactical/domain-hierarchy';
import type { BoundaryBox } from '@/lib/types/tactical/pitch-config';
import type { AspectRatio } from '@/lib/types/tactical/primitives';

export const CANONICAL_BASE_DIMENSIONS: Record<
  VideoExportResolution,
  { readonly width: number; readonly height: number }
> = {
  '1080p': { width: 1920, height: 1080 },
  '2k': { width: 2560, height: 1440 },
};

export const MAX_RENDER_BASE_EDGE = 8192;

export const TACTICAL_25D_NATIVE_DIMENSIONS: Record<
  AspectRatio,
  Record<
    VideoExportResolution,
    { readonly width: number; readonly height: number }
  >
> = {
  '4:5': {
    '1080p': { width: 1080, height: 1350 },
    '2k': { width: 1440, height: 1800 },
  },
  '9:16': {
    '1080p': { width: 1080, height: 1920 },
    '2k': { width: 1440, height: 2560 },
  },
  '16:9': {
    '1080p': { width: 1920, height: 1080 },
    '2k': { width: 2560, height: 1440 },
  },
  '1:1': {
    '1080p': { width: 1080, height: 1080 },
    '2k': { width: 1440, height: 1440 },
  },
};

function snapTo8Px(value: number): number {
  return Math.max(64, Math.round(value / 8) * 8);
}

function resolveDimensions(
  resolution: VideoExportResolution,
  boundaryBox: BoundaryBox | null,
): {
  width: number;
  height: number;
  renderBaseWidth: number;
  renderBaseHeight: number;
} {
  const base = CANONICAL_BASE_DIMENSIONS[resolution];

  if (!boundaryBox) {
    return {
      width: base.width,
      height: base.height,
      renderBaseWidth: base.width,
      renderBaseHeight: base.height,
    };
  }

  const cropW = (boundaryBox.width / 100) * base.width;
  const cropH = (boundaryBox.height / 100) * base.height;
  const cropAspect = cropW / Math.max(1, cropH);
  const shortTarget = base.height;
  const longCap = base.width;

  let rawW: number;
  let rawH: number;
  if (cropAspect >= 1) {
    rawH = shortTarget;
    rawW = shortTarget * cropAspect;
    if (rawW > longCap) {
      rawW = longCap;
      rawH = longCap / cropAspect;
    }
  } else {
    rawW = shortTarget;
    rawH = shortTarget / cropAspect;
    if (rawH > longCap) {
      rawH = longCap;
      rawW = longCap * cropAspect;
    }
  }

  const width = snapTo8Px(rawW);
  const height = snapTo8Px(rawH);

  let renderBaseWidth = Math.round(
    width / Math.max(0.01, boundaryBox.width / 100),
  );
  let renderBaseHeight = Math.round(
    height / Math.max(0.01, boundaryBox.height / 100),
  );

  const maxEdge = Math.max(renderBaseWidth, renderBaseHeight);
  if (maxEdge > MAX_RENDER_BASE_EDGE) {
    const factor = MAX_RENDER_BASE_EDGE / maxEdge;
    renderBaseWidth = Math.max(64, Math.round(renderBaseWidth * factor));
    renderBaseHeight = Math.max(64, Math.round(renderBaseHeight * factor));
  }

  return {
    width,
    height,
    renderBaseWidth,
    renderBaseHeight,
  };
}

export function resolveDimensionsForMode(
  renderMode: VideoRenderMode,
  aspectRatio: AspectRatio,
  resolution: VideoExportResolution,
  boundaryBox: BoundaryBox | null,
): {
  width: number;
  height: number;
  renderBaseWidth: number;
  renderBaseHeight: number;
} {
  if (renderMode === 'tactical_25d' && boundaryBox === null) {
    const { width, height } =
      TACTICAL_25D_NATIVE_DIMENSIONS[aspectRatio][resolution];
    return { width, height, renderBaseWidth: width, renderBaseHeight: height };
  }
  return resolveDimensions(resolution, boundaryBox);
}
