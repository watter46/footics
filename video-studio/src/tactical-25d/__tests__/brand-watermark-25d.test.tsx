import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import type { ResolvedVideoBrandMark } from '../../tactical-video-adapter';
import { PitchSurface25D } from '../components/pitch-surface-25d';
import { BLUE_CHARCOAL_V2_PALETTE } from '../palette';
import { evaluate25DFrame } from '../timeline-25d';

function createMinimalPhase(): DomainTacticalPhase {
  return {
    id: 'phase-brand-watermark',
    name: 'Brand Watermark Test',
    aspectRatio: '16:9',
    boundaryBox: { x: 0, y: 0, width: 100, height: 100, enabled: true },
    backgroundType: 'pitch',
    slides: [
      {
        id: 'slide-1',
        index: 0,
        label: 'Slide 1',
        players: [],
        arrows: [],
        zones: [],
        texts: [],
        ball: {
          x: clampToScreenNorm(50),
          y: clampToScreenNorm(50),
          visible: true,
        },
        transitionDurationMs: 0,
        pauseMs: 1000,
        easing: 'ease-in-out',
      },
    ],
  };
}

function renderPitch(brand: ResolvedVideoBrandMark): string {
  const frameData = evaluate25DFrame({
    phase: createMinimalPhase(),
    timeSec: 0,
    totalSec: 2,
    width: 1920,
    height: 1080,
    cameraPreset: 'static_tilt',
    autoSlideLabelCard: false,
    teamVisibility: 'both',
    overlayOverrides: null,
  });

  return renderToStaticMarkup(
    <PitchSurface25D
      frameData={frameData}
      palette={BLUE_CHARCOAL_V2_PALETTE}
      brand={brand}
      fontFamily="sans-serif"
    />,
  );
}

describe('PitchSurface25D brand watermark separation', () => {
  it('omits pitch watermark when showPitchWatermark is false (default)', () => {
    const html = renderPitch({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: true,
      showPitchWatermark: false,
    });

    expect(html).not.toContain('data-pitch-watermark');
  });

  it('renders pitch watermark with data-pitch-watermark="true" and brand text when enabled', () => {
    const html = renderPitch({
      prefix: 'wa',
      rest: 'ta',
      visible: true,
      showCornerLogo: false,
      showPitchWatermark: true,
    });

    expect(html).toContain('data-pitch-watermark="true"');
    expect(html).toContain('wata');
  });
});
