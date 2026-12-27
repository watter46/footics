import { describe, expect, it } from 'vitest';
import { normalizeSlide } from '@/lib/tactical/acl/slide-normalizer';
import {
  BenchPlayerSchema,
  DomainArrowAnnotationSchema,
  DomainBallStateSchema,
  DomainPlayerSchema,
  DomainTextAnnotationSchema,
  DomainZoneAnnotationSchema,
  PitchPlayerSchema,
} from '@/lib/types/tactical/domain-entities';
import {
  DomainSlideSchema,
  DomainTacticalPhaseSchema,
  DomainTacticalProjectSchema,
  Tactical25DOverlayOverridesSchema,
} from '@/lib/types/tactical/domain-hierarchy';

describe('Domain Entities Schemas', () => {
  const basePlayer = {
    id: 'p-1',
    team: 'home' as const,
    x: 20,
    y: 30,
    style: { color: '#034694' },
    name: 'Player 1',
    shirtNo: '10',
  };

  describe('DomainPlayerSchema (PitchPlayer & BenchPlayer)', () => {
    it('successfully parses a valid PitchPlayer with pitch-specific attributes', () => {
      const parsed = DomainPlayerSchema.safeParse({
        ...basePlayer,
        area: 'pitch',
        connectLines: [
          {
            id: 'cl-1',
            toPlayerId: 'p-2',
            lineStyle: 'solid',
            color: '#ffffff',
          },
        ],
        badges: [{ id: 'b-1', label: 'Captain', color: '#ffff00' }],
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.area).toBe('pitch');
      }
    });

    it('successfully parses a valid BenchPlayer', () => {
      const parsed = DomainPlayerSchema.safeParse({
        ...basePlayer,
        area: 'bench',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.area).toBe('bench');
      }
    });

    it('rejects BenchPlayer with pitch-specific attributes (strict mode)', () => {
      const result = BenchPlayerSchema.safeParse({
        ...basePlayer,
        area: 'bench',
        connectLines: [],
      });
      expect(result.success).toBe(false);
    });
  });

  describe('DomainZoneAnnotationSchema', () => {
    it('parses valid rect and ellipse zones', () => {
      const rect = DomainZoneAnnotationSchema.safeParse({
        id: 'z-rect',
        annotationType: 'zone',
        shapeType: 'rect',
        x: 10,
        y: 10,
        width: 30,
        height: 20,
      });
      expect(rect.success).toBe(true);

      const ellipse = DomainZoneAnnotationSchema.safeParse({
        id: 'z-ellipse',
        shapeType: 'ellipse',
        x: 40,
        y: 40,
        width: 15,
        height: 15,
      });
      expect(ellipse.success).toBe(true);
    });

    it('rejects polygon zone with fewer than 3 vertices', () => {
      const result = DomainZoneAnnotationSchema.safeParse({
        id: 'z1',
        shapeType: 'polygon',
        points: [
          { x: 10, y: 10 },
          { x: 20, y: 20 },
        ],
      });
      expect(result.success).toBe(false);
    });

    it('parses valid polygon zone with 3 or more points', () => {
      const result = DomainZoneAnnotationSchema.safeParse({
        id: 'z-poly',
        shapeType: 'polygon',
        points: [
          { x: 10, y: 10 },
          { x: 20, y: 20 },
          { x: 30, y: 10 },
        ],
      });
      expect(result.success).toBe(true);
    });
  });

  describe('DomainArrowAnnotationSchema', () => {
    const baseArrow = {
      id: 'a-1',
      points: [
        { x: 10, y: 10 },
        { x: 20, y: 20 },
      ],
    };

    it('parses arrow with startMarker and endMarker defaults', () => {
      const result = DomainArrowAnnotationSchema.safeParse(baseArrow);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.startMarker).toBe('none');
        expect(result.data.endMarker).toBe('arrow');
      }
    });

    it('rejects arrow with obsolete arrowHead property (strict mode)', () => {
      const result = DomainArrowAnnotationSchema.safeParse({
        ...baseArrow,
        arrowHead: true,
      });
      expect(result.success).toBe(false);
    });
  });

  describe('DomainBallStateSchema & DomainTextAnnotationSchema', () => {
    it('parses DomainBallState and clamps coordinates', () => {
      const result = DomainBallStateSchema.safeParse({
        x: 150,
        y: -50,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.x).toBe(115);
        expect(result.data.y).toBe(-15);
      }
    });

    it('parses DomainTextAnnotation', () => {
      const result = DomainTextAnnotationSchema.safeParse({
        id: 't-1',
        x: 50,
        y: 50,
        content: 'Tactical note',
      });
      expect(result.success).toBe(true);
    });
  });
});

describe('Domain Hierarchy Schemas', () => {
  const sampleSlide = {
    id: 's-1',
    index: 0,
    players: [],
    arrows: [],
    zones: [],
    texts: [],
  };

  const samplePhase = {
    id: 'p-1',
    name: 'Build-up phase',
    aspectRatio: '4:5' as const,
    boundaryBox: { x: 0, y: 0, width: 100, height: 100 },
    backgroundType: 'pitch' as const,
    slides: [sampleSlide],
  };

  const sampleProject = {
    id: 'proj-1',
    version: '3.0.0' as const,
    createdAt: '2026-11-12T00:00:00.000Z',
    updatedAt: '2026-11-12T00:00:00.000Z',
    phases: [samplePhase],
  };

  describe('DomainSlideSchema', () => {
    it('parses a valid slide with default ball state and timing', () => {
      const result = DomainSlideSchema.safeParse(sampleSlide);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.ball.visible).toBe(true);
        expect(result.data.ball.x).toBe(50);
        expect(result.data.transitionDurationMs).toBe(1000);
      }
    });

    it('rejects slide with redundant aspectRatio property (strict mode)', () => {
      const result = DomainSlideSchema.safeParse({
        ...sampleSlide,
        aspectRatio: '16:9',
      });
      expect(result.success).toBe(false);
    });

    it('accepts preMoveMs: 600 and still parses when omitted', () => {
      const withPreMove = DomainSlideSchema.safeParse({
        ...sampleSlide,
        preMoveMs: 600,
      });
      expect(withPreMove.success).toBe(true);
      if (withPreMove.success) {
        expect(withPreMove.data.preMoveMs).toBe(600);
      }

      const withoutPreMove = DomainSlideSchema.safeParse(sampleSlide);
      expect(withoutPreMove.success).toBe(true);
      if (withoutPreMove.success) {
        expect(withoutPreMove.data.preMoveMs).toBeUndefined();
      }
    });
  });

  describe('Tactical25DOverlayOverridesSchema', () => {
    it('accepts v2.2 format and v2.3 motionTrail / arrowTiming fields', () => {
      const v22 = Tactical25DOverlayOverridesSchema.safeParse({
        arrowTimings: {
          'a-1': { startSec: 0, endSec: 1.5, drawDurationSec: 0.4 },
        },
      });
      expect(v22.success).toBe(true);

      const v23 = Tactical25DOverlayOverridesSchema.safeParse({
        motionTrail: 'focus',
        motionTrailFadeAfterMove: true,
        arrowTimings: {
          'a-1': {
            startSec: 0,
            endSec: 0.75,
            drawDurationSec: 0.15,
            flowDash: true,
            flowDashSpeedPxPerSec: 60,
            hideOnMoveStart: true,
            fadeInSec: 0.15,
            fadeOutSec: 0.15,
          },
        },
        slideOverrides: {
          's-1': {
            motionTrail: 'moving',
            motionTrailFadeAfterMove: false,
          },
        },
      });
      expect(v23.success).toBe(true);
    });

    it('rejects unknown keys in strict mode', () => {
      const result = Tactical25DOverlayOverridesSchema.safeParse({
        motionTrail: 'focus',
        unknownKey: true,
      });
      expect(result.success).toBe(false);

      const badArrow = Tactical25DOverlayOverridesSchema.safeParse({
        arrowTimings: {
          'a-1': { startSec: 0, endSec: 1, unknownArrowKey: true },
        },
      });
      expect(badArrow.success).toBe(false);
    });
  });

  describe('normalizeSlide preMoveMs', () => {
    it('passes through positive finite preMoveMs and leaves omitted as undefined', () => {
      expect(normalizeSlide({ preMoveMs: 550 }, 1).preMoveMs).toBe(550);
      expect(normalizeSlide({}, 1).preMoveMs).toBeUndefined();
      expect(normalizeSlide({ preMoveMs: 0 }, 1).preMoveMs).toBeUndefined();
    });
  });

  describe('DomainTacticalPhaseSchema', () => {
    it('parses a valid tactical phase', () => {
      const result = DomainTacticalPhaseSchema.safeParse(samplePhase);
      expect(result.success).toBe(true);
    });

    it('rejects phase with zero slides', () => {
      const result = DomainTacticalPhaseSchema.safeParse({
        ...samplePhase,
        slides: [],
      });
      expect(result.success).toBe(false);
    });
  });

  describe('DomainTacticalProjectSchema', () => {
    it('parses a valid tactical project', () => {
      const result = DomainTacticalProjectSchema.safeParse(sampleProject);
      expect(result.success).toBe(true);
    });

    it('rejects project with activeSlideId property (strict mode)', () => {
      const result = DomainTacticalProjectSchema.safeParse({
        ...sampleProject,
        activeSlideId: 's1',
      });
      expect(result.success).toBe(false);
    });

    it('rejects project with zero phases', () => {
      const result = DomainTacticalProjectSchema.safeParse({
        ...sampleProject,
        phases: [],
      });
      expect(result.success).toBe(false);
    });
  });
});
