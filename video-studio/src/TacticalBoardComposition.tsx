import { loadFont } from '@remotion/google-fonts/NotoSansJP';
import type React from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  cancelRender,
  continueRender,
  delayRender,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { hasActiveDirectorCameraTrack } from '@/lib/tactical/engine/director-camera';
import { renderTacticalPhaseFrameToCanvas } from '@/lib/tactical/export/tactical-phase-frame-renderer';
import {
  resolveTacticalVideoMetadata,
  type TacticalVideoProps,
} from './tactical-video-adapter';

interface LoadedAssets {
  readonly ready: boolean;
  readonly playerPhotos: Record<string, HTMLImageElement>;
  readonly marbleTexture: HTMLImageElement | null;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function TacticalBoardComposition(
  props: TacticalVideoProps,
): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frame = useCurrentFrame();
  const meta = useMemo(() => resolveTacticalVideoMetadata(props), [props]);
  const timeMs = (frame / meta.fps) * 1000;

  const needsMarble = meta.pitchAppearance.pitchBackgroundType === 'marble';

  const [assets, setAssets] = useState<LoadedAssets>({
    ready: false,
    playerPhotos: {},
    marbleTexture: null,
  });

  useEffect(() => {
    const handle = delayRender('Loading tactical board assets');
    let cancelled = false;

    const loadAll = async () => {
      const fontPromise = loadFont('normal', {
        weights: ['400', '700'],
        subsets: ['japanese', 'latin'],
      }).waitUntilDone();

      const photoEntries = Object.entries(meta.photos);
      const photoPromises = photoEntries.map(async ([key, dataUrl]) => {
        const img = await loadImage(dataUrl);
        return img ? ([key, img] as const) : null;
      });

      const marblePromise = needsMarble
        ? loadImage(staticFile('assets/pitch-marble-texture.jpg'))
        : Promise.resolve(null);

      const [, resolvedPhotos, marbleTexture] = await Promise.all([
        fontPromise,
        Promise.all(photoPromises),
        marblePromise,
      ]);

      if (cancelled) return;

      const photoMap: Record<string, HTMLImageElement> = {};
      for (const entry of resolvedPhotos) {
        if (entry) {
          photoMap[entry[0]] = entry[1];
        }
      }

      setAssets({
        ready: true,
        playerPhotos: photoMap,
        marbleTexture,
      });
      continueRender(handle);
    };

    loadAll().catch((err: unknown) => {
      if (!cancelled) {
        cancelRender(err);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [meta.photos, needsMarble]);

  useLayoutEffect(() => {
    if (!assets.ready) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderTacticalPhaseFrameToCanvas({
      ctx,
      phase: meta.phase,
      timeMs,
      width: meta.width,
      height: meta.height,
      baseWidth: meta.renderBaseWidth,
      baseHeight: meta.renderBaseHeight,
      boundaryBox: meta.boundaryBox,
      playerPhotos: assets.playerPhotos,
      marbleTexture: assets.marbleTexture,
      pitchAppearance: meta.pitchAppearance,
      screenBackground: meta.screenBackground ?? undefined,
      teamVisibility: meta.teamVisibility,
      pitchTransform: hasActiveDirectorCameraTrack(meta.phase.directorCamera)
        ? null
        : meta.pitchTransform,
      directorCamera: meta.phase.directorCamera ?? null,
      applyEffects: true,
      effectTimeMs: timeMs,
    });
  }, [assets, meta, timeMs]);

  return (
    <canvas
      ref={canvasRef}
      width={meta.width}
      height={meta.height}
      style={{
        width: meta.width,
        height: meta.height,
        display: 'block',
      }}
    />
  );
}
