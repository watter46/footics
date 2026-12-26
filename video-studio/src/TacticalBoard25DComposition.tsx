import type React from 'react';
import { useEffect, useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { CalloutCards25D } from './tactical-25d/CalloutCards25D';
import { useTactical25DFonts } from './tactical-25d/fonts';
import { PitchSurface25D } from './tactical-25d/PitchSurface25D';
import { ProjectedOverlay25D } from './tactical-25d/ProjectedOverlay25D';
import { getTactical25DPalette } from './tactical-25d/palette';
import { validatePhasePinDistances } from './tactical-25d/pin-validator';
import { evaluate25DFrame } from './tactical-25d/timeline-25d';
import {
  resolveTacticalVideoMetadata,
  type TacticalVideoProps,
} from './tactical-video-adapter';

export function TacticalBoard25DComposition(
  props: TacticalVideoProps,
): React.JSX.Element {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const fonts = useTactical25DFonts();

  const meta = useMemo(() => resolveTacticalVideoMetadata(props), [props]);
  const palette = useMemo(
    () => getTactical25DPalette(meta.visualTheme),
    [meta.visualTheme],
  );

  useEffect(() => {
    const warnings = validatePhasePinDistances({
      phase: meta.phase,
      width,
      height,
      cameraPreset: meta.cameraPreset,
      cameraOverrides: meta.overlayOverrides?.camera,
    });
    for (const w of warnings) {
      console.warn(
        `[Tactical25D] Pin overlap detected on slide #${w.slideIndex + 1} (${w.slideId}): ${w.playerAId} <-> ${w.playerBId} (dist=${w.screenDistance.toFixed(1)}px)`,
      );
    }
  }, [
    meta.phase,
    meta.cameraPreset,
    meta.overlayOverrides?.camera,
    width,
    height,
  ]);

  const timeSec = frame / Math.max(1, fps);
  const totalSec = Math.max(0.1, durationInFrames / Math.max(1, fps));

  const frameData = evaluate25DFrame({
    phase: meta.phase,
    timeSec,
    totalSec,
    width,
    height,
    cameraPreset: meta.cameraPreset,
    autoSlideLabelCard: meta.autoSlideLabelCard,
    teamVisibility: meta.teamVisibility,
    overlayOverrides: meta.overlayOverrides,
  });

  const brandFontSize = Math.round(30 * frameData.layout.uiScale);
  const brandPaddingTop = Math.round(36 * frameData.layout.uiScale);
  const brandPaddingRight = Math.round(44 * frameData.layout.uiScale);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        overflow: 'hidden',
      }}
    >
      {/* Layer 0: Vignette + top-right brand mark (showSilhouette fixed OFF) */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 68% 48% at 50% 22%, ${palette.vignette} 0%, rgba(9,10,14,0) 72%)`,
          pointerEvents: 'none',
        }}
      />
      {meta.brand.showCornerLogo ? (
        <div
          style={{
            position: 'absolute',
            top: brandPaddingTop,
            right: brandPaddingRight,
            fontFamily: fonts.displayFontFamily,
            fontSize: brandFontSize,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            lineHeight: 1,
            userSelect: 'none',
            pointerEvents: 'none',
          }}
        >
          <span style={{ color: palette.brandPrefix }}>
            {meta.brand.prefix}
          </span>
          <span style={{ color: palette.brandRest }}>{meta.brand.rest}</span>
        </div>
      ) : null}

      {/* Layer 1: 2.5D tilted pitch surface */}
      <PitchSurface25D
        frameData={frameData}
        palette={palette}
        brand={meta.brand}
        fontFamily={fonts.displayFontFamily}
      />

      {/* Layer 2: 2D projected upright pins, ball, leader lines */}
      <ProjectedOverlay25D frameData={frameData} palette={palette} />

      {/* Layer 3: Neon HTML/CSS callout cards */}
      <CalloutCards25D
        callouts={frameData.callouts}
        palette={palette}
        uiScale={frameData.layout.uiScale}
        fontFamily={fonts.bodyFontFamily}
      />
    </AbsoluteFill>
  );
}
