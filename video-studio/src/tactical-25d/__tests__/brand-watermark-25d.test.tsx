import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import type { ResolvedVideoBrandMark } from '../../tactical-video-adapter';
import { PitchSurface25D } from '../PitchSurface25D';
import { BLUE_CHARCOAL_V2_PALETTE } from '../palette';
import { evaluate25DFrame } from '../timeline-25d';

function createMinimalPhase(): DomainTacticalPhase {
  return {
    id: 'phase-brand-watermark',
    name: 'Brand Watermark Test',
    order: 0,
    aspectRatio: '16:9',
    orientation: 'horizontal',
    slides: [
      {
        id: 'slide-1',
        name: 'Slide 1',
        durationMs: 2000,
        players: [],
        annotations: [],
        zones: [],
        callouts: [],
        ball: { x: 0.5, y: 0.5, z: 0 },
      },
    ],
  } as unknown as DomainTacticalPhase;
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
