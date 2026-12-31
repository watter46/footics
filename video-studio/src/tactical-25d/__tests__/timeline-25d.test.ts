import { describe, expect, it } from 'vitest';
import { evaluateTimelineFrame } from '@/lib/tactical/engine/timeline-evaluator';
import {
  clampToScreenNorm,
  toMilliseconds,
} from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type { DomainTacticalPhase } from '@/lib/types/tactical/domain-hierarchy';
import { projectPitchToScreen, screenNormToPitchLocal } from '../projection';
import { computeBallCenterOffsetY } from '../timeline/resolve-arrows-loft';
import {
  computeFlowDashOffset,
  computeFocusBadgeOpacity,
  evaluate25DFrame,
  FLOW_DASH_GAP_PITCH,
  FLOW_DASH_LEN_PITCH,
} from '../timeline-25d';

function makePlayer(
  overrides: Omit<Partial<PitchPlayer>, 'x' | 'y'> & {
    id: string;
    team: 'home' | 'away' | 'neutral';
    x: number;
    y: number;
  },
): PitchPlayer {
  return {
    area: 'pitch',
    style: {
      markerType: 'circle',
      insideContent: 'number',
      bottomLabel: 'none',
      color: '#1D4ED8',
      strokeColor: '#60A5FA',
      strokeWidth: 2,
      sizeScale: 1,
      numberSizeScale: 1,
      labelSizeScale: 1,
    },
    connectLines: [],
    badges: [],
    ...overrides,
    x: clampToScreenNorm(overrides.x),
    y: clampToScreenNorm(overrides.y),
  };
}

function makeBasePhase(): DomainTacticalPhase {
  return {
    id: 'phase-1',
    name: 'Build Up',
    aspectRatio: '9:16',
    boundaryBox: { x: 0, y: 0, width: 100, height: 100, enabled: true },
    backgroundType: 'pitch',
    slides: [
      {
        id: 's1',
        index: 0,
        label: '4-4-2 Mid Block',
        players: [
          makePlayer({
            id: 'h1',
            team: 'home',
            x: 40,
            y: 40,
            connectLines: [
              {
                id: 'cl-1',
                toPlayerId: 'h2',
                lineStyle: 'solid',
                color: '#ffffff',
                strokeWidth: 2,
                visible: true,
              },
            ],
          }),
          makePlayer({ id: 'h2', team: 'home', x: 60, y: 40 }),
          makePlayer({ id: 'a1', team: 'away', x: 50, y: 65 }),
        ],
        arrows: [
          {
            id: 'arr-1',
            annotationType: 'arrow',
            arrowType: 'pass',
            curveType: 'straight',
            points: [
              { x: clampToScreenNorm(40), y: clampToScreenNorm(40) },
              { x: clampToScreenNorm(60), y: clampToScreenNorm(40) },
            ],
            color: '#ffffff',
            strokeWidth: 3,
            dashArray: [],
            startMarker: 'none',
            endMarker: 'arrow',
            sourcePlayerId: 'h1',
            targetPlayerId: 'h2',
          },
        ],
        zones: [
          {
            id: 'blk-1',
            annotationType: 'zone',
            shapeType: 'rect',
            zoneType: 'buildup',
            color: '#cbd5e1',
            opacity: 0.2,
            strokeWidth: 2,
            x: clampToScreenNorm(35),
            y: clampToScreenNorm(35),
            width: 30,
            height: 20,
          },
          {
            id: 'heat-1',
            annotationType: 'zone',
            shapeType: 'ellipse',
            zoneType: 'danger',
            color: '#ef4444',
            opacity: 0.3,
            strokeWidth: 0,
            x: clampToScreenNorm(50),
            y: clampToScreenNorm(50),
            width: 14,
            height: 14,
            targetPlayerId: 'h1',
          },
        ],
        texts: [],
        ball: {
          x: clampToScreenNorm(40),
          y: clampToScreenNorm(40),
          visible: true,
        },
        transitionDurationMs: 1000,
        pauseMs: 500,
        easing: 'linear',
      },
      {
        id: 's2',
        index: 1,
        label: '4-4-2 Mid Block',
        players: [
          makePlayer({
            id: 'h1',
            team: 'home',
            x: 50,
            y: 60,
            connectLines: [
              {
                id: 'cl-1',
                toPlayerId: 'h2',
                lineStyle: 'solid',
                color: '#ffffff',
                strokeWidth: 2,
                visible: true,
              },
            ],
          }),
          makePlayer({ id: 'h2', team: 'home', x: 60, y: 40 }),
          makePlayer({ id: 'a1', team: 'away', x: 50, y: 25 }),
        ],
        arrows: [],
        zones: [
          {
            id: 'blk-1',
            annotationType: 'zone',
            shapeType: 'rect',
            zoneType: 'buildup',
            color: '#cbd5e1',
            opacity: 0.2,
            strokeWidth: 2,
            x: clampToScreenNorm(35),
            y: clampToScreenNorm(35),
            width: 30,
            height: 20,
          },
          {
            id: 'heat-1',
            annotationType: 'zone',
            shapeType: 'ellipse',
            zoneType: 'danger',
            color: '#ef4444',
            opacity: 0.3,
            strokeWidth: 0,
            x: clampToScreenNorm(50),
            y: clampToScreenNorm(50),
            width: 14,
            height: 14,
            targetPlayerId: 'h1',
          },
        ],
        texts: [],
        ball: {
          x: clampToScreenNorm(50),
          y: clampToScreenNorm(60),
          visible: true,
        },
        transitionDurationMs: 1000,
        pauseMs: 500,
        easing: 'linear',
      },
    ],
  };
}

describe('evaluate25DFrame', () => {
  it('produces identical results regardless of fps at the same timeSec', () => {
    const phase = makeBasePhase();
    const frame30 = evaluate25DFrame({
      phase,
      timeSec: 45 / 30,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: true,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    const frame60 = evaluate25DFrame({
      phase,
      timeSec: 90 / 60,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: true,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(frame30.ringRotationDeg).toBe(frame60.ringRotationDeg);
    expect(frame30.heatPulseScale).toBe(frame60.heatPulseScale);
    expect(frame30.camera).toEqual(frame60.camera);
    expect(frame30.arrows.length).toBe(frame60.arrows.length);
    expect(frame30.players).toEqual(frame60.players);

    // At timeSec = 0.5, arrow arr-1 is active and also identical across fps
    const a30 = evaluate25DFrame({
      phase,
      timeSec: 15 / 30,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: true,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    const a60 = evaluate25DFrame({
      phase,
      timeSec: 30 / 60,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: true,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(a30.arrows[0]?.progress).toBe(a60.arrows[0]?.progress);
  });

  it('tracks interpolated targetPlayerId coordinates for EllipseZone', () => {
    const phase = makeBasePhase();
    // pauseMs = 500, transitionDurationMs = 1000 -> at t = 1.0s (midpoint of linear transition)
    // h1 moves from (40, 40) to (50, 60) -> midpoint is (45, 50)
    const frame = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const expected = screenNormToPitchLocal({ x: 45, y: 50 }, '9:16');
    const heat = frame.areaZones.find((z) => z.id === 'heat-1');
    expect(heat).toBeDefined();
    expect(heat?.cx).toBeCloseTo(expected.x, 4);
    expect(heat?.cy).toBeCloseTo(expected.y, 4);
  });

  it('merges buildup RectZone, connectLines across consecutive slides, and auto-generates callout from slide.label', () => {
    const phase = makeBasePhase();
    // At boundary t = 1.5s, merged elements should remain fully visible (opacity = 1)
    const frame = evaluate25DFrame({
      phase,
      timeSec: 1.5,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: true,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(frame.blockBoxes.find((b) => b.id === 'blk-1')?.opacity).toBe(1);
    expect(frame.lineGroups.length).toBe(1);
    expect(frame.lineGroups[0]?.opacity).toBe(1);
    expect(frame.callouts.length).toBe(1);
    expect(frame.callouts[0]?.phase).toBe('structure');
    expect(frame.callouts[0]?.lines).toEqual(['4-4-2 Mid Block']);
  });

  it('sorts players by screenY ascending and applies highlightRing from callout.targetRing', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              callouts: [
                {
                  id: 'c1',
                  lines: ['Key Pivot'],
                  phase: 'trigger',
                  screenX: 0.5,
                  screenY: 0.25,
                  targetPlayerId: 'h1',
                  targetRing: true,
                },
              ],
            }
          : slide,
      ),
    };

    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.25,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    for (let i = 1; i < frame.players.length; i++) {
      expect(frame.players[i].screenY).toBeGreaterThanOrEqual(
        frame.players[i - 1].screenY,
      );
    }

    const h1 = frame.players.find((p) => p.id === 'h1');
    const h2 = frame.players.find((p) => p.id === 'h2');
    expect(h1?.highlightRing).toBe(true);
    expect(h2?.highlightRing).toBe(false);
  });

  it('aligns callouts, arrows, and zones 1-to-1 with each beat without 1-beat shift', () => {
    const makeBeatSlide = (
      id: string,
      index: number,
      transitionDurationMs: number,
      pauseMs: number,
    ) => ({
      id,
      index,
      label: id,
      players: [
        makePlayer({ id: 'h1', team: 'home', x: 35, y: 45 }),
        makePlayer({ id: 'h2', team: 'home', x: 65, y: 45 }),
      ],
      arrows: [
        {
          id: `arr-${id}`,
          annotationType: 'arrow' as const,
          arrowType: 'pass' as const,
          curveType: 'straight' as const,
          points: [
            { x: clampToScreenNorm(35), y: clampToScreenNorm(45) },
            { x: clampToScreenNorm(65), y: clampToScreenNorm(45) },
          ],
          color: '#ffffff',
          strokeWidth: 3,
          dashArray: [],
          startMarker: 'none' as const,
          endMarker: 'arrow' as const,
          sourcePlayerId: 'h1',
          targetPlayerId: 'h2',
        },
      ],
      zones: [
        {
          id: `zone-${id}`,
          annotationType: 'zone' as const,
          shapeType: 'rect' as const,
          zoneType: 'buildup' as const,
          color: '#cbd5e1',
          opacity: 0.2,
          strokeWidth: 2,
          x: clampToScreenNorm(35),
          y: clampToScreenNorm(35),
          width: 30,
          height: 20,
        },
      ],
      callouts: [
        {
          id: `callout-${id}`,
          lines: [id],
          phase: 'structure' as const,
          screenX: 0.5,
          screenY: 0.22,
          targetRing: false,
        },
      ],
      texts: [],
      ball: {
        x: clampToScreenNorm(35),
        y: clampToScreenNorm(45),
        visible: true,
      },
      transitionDurationMs,
      pauseMs,
      easing: 'linear' as const,
    });

    const phase: DomainTacticalPhase = {
      id: 'phase-3-beats',
      name: '3 Beats',
      aspectRatio: '9:16',
      boundaryBox: { x: 0, y: 0, width: 100, height: 100, enabled: true },
      backgroundType: 'pitch',
      slides: [
        makeBeatSlide('beat-0a', 0, 0, 1800),
        makeBeatSlide('beat-1a', 1, 1000, 1400),
        makeBeatSlide('beat-2a', 2, 800, 1600),
      ],
    };

    const totalSec = 6.6;
    const holdMidpoints = [
      { beatId: 'beat-0a', timeSec: 0.9 }, // [0..1.8]
      { beatId: 'beat-1a', timeSec: 3.5 }, // [1.8..4.2], move 1.0, pause 1.4 -> 1.8 + 1.0 + 0.7 = 3.5
      { beatId: 'beat-2a', timeSec: 5.8 }, // [4.2..6.6], move 0.8, pause 1.6 -> 4.2 + 0.8 + 0.8 = 5.8
    ];

    for (const { beatId, timeSec } of holdMidpoints) {
      const frame = evaluate25DFrame({
        phase,
        timeSec,
        totalSec,
        width: 720,
        height: 1280,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides: null,
      });

      expect(frame.callouts).toHaveLength(1);
      expect(frame.callouts[0]?.id).toBe(`callout-${beatId}`);
      expect(frame.callouts[0]?.opacity).toBe(1);

      expect(frame.arrows).toHaveLength(1);
      expect(frame.arrows[0]?.id).toBe(`arr-${beatId}`);
      expect(frame.arrows[0]?.opacity).toBe(1);
      expect(frame.arrows[0]?.progress).toBe(1);

      expect(frame.blockBoxes).toHaveLength(1);
      expect(frame.blockBoxes[0]?.id).toBe(`zone-${beatId}`);
      expect(frame.blockBoxes[0]?.opacity).toBe(1);
    }
  });

  it('computes parabolic loft height during lofted ball transitions and zero while paused', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 1
          ? {
              ...slide,
              ball: {
                ...slide.ball,
                trajectory: { type: 'custom', lofted: true },
              },
            }
          : slide,
      ),
    };

    // s1 pauseMs = 500, s2 transitionDurationMs = 1000 -> midpoint of transition is t = 1.0s
    const midTransition = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(midTransition.ball).not.toBeNull();
    expect(midTransition.ball!.loftHeightPx).toBeGreaterThan(30);
    expect(midTransition.ball!.loftNormalized).toBeCloseTo(1, 2);

    // Paused hold on s2 (t = 1.75s)
    const paused = evaluate25DFrame({
      phase,
      timeSec: 1.75,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(paused.ball).not.toBeNull();
    expect(paused.ball!.loftHeightPx).toBe(0);
    expect(paused.ball!.loftNormalized).toBe(0);
  });

  it('resolves focusBadgeLabel and dims non-focus players when 1..3 players are focused', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              players: [
                makePlayer({
                  id: 'p1',
                  team: 'home',
                  x: 35,
                  y: 40,
                  shirtNo: '20',
                  focus: {
                    enabled: true,
                    color: '#f59e0b',
                    radius: 26,
                    opacity: 0.9,
                    style: 'ring',
                  },
                }),
                makePlayer({
                  id: 'p2',
                  team: 'home',
                  x: 55,
                  y: 40,
                  name: 'Cole Palmer',
                  focus: {
                    enabled: true,
                    color: '#f59e0b',
                    radius: 26,
                    opacity: 0.9,
                    style: 'ring',
                  },
                }),
                makePlayer({ id: 'p3', team: 'away', x: 50, y: 65 }),
              ],
            }
          : slide,
      ),
    };

    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.2,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const p1 = frame.players.find((p) => p.id === 'p1');
    const p2 = frame.players.find((p) => p.id === 'p2');
    const p3 = frame.players.find((p) => p.id === 'p3');
    expect(p1?.focusBadgeLabel).toBe('20');
    expect(p2?.focusBadgeLabel).toBe('Palmer');
    expect(p3?.focusBadgeLabel).toBeUndefined();
    expect(p1?.opacity).toBe(1);
    expect(p3?.opacity).toBeCloseTo(0.28 / 0.45, 4);
  });

  it('applies nonFocusDimOpacity, slideOverrides/overlayOverrides dimOthersOpacity, and protects away effective floor', () => {
    const base = makeBasePhase();
    const focusedPhase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              players: [
                makePlayer({
                  id: 'h-focus',
                  team: 'home',
                  x: 35,
                  y: 40,
                  focus: {
                    enabled: true,
                    color: '#f59e0b',
                    radius: 26,
                    opacity: 0.9,
                    style: 'ring',
                  },
                }),
                makePlayer({ id: 'h-dim', team: 'home', x: 55, y: 40 }),
                makePlayer({ id: 'a-dim', team: 'away', x: 50, y: 65 }),
              ],
            }
          : slide,
      ),
    };

    const evalPhase = (
      phase: DomainTacticalPhase,
      overlayOverrides: Parameters<
        typeof evaluate25DFrame
      >[0]['overlayOverrides'],
    ) =>
      evaluate25DFrame({
        phase,
        timeSec: 0.2,
        totalSec: 3.0,
        width: 720,
        height: 1280,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides,
      });

    // Default 1-player focus: home 0.38, away floor 0.28 / 0.45 (effective 0.28)
    const defaultDim = evalPhase(focusedPhase, null);
    expect(defaultDim.players.find((p) => p.id === 'h-focus')?.opacity).toBe(1);
    expect(
      defaultDim.players.find((p) => p.id === 'h-dim')?.opacity,
    ).toBeCloseTo(0.38, 4);
    const awayDefault = defaultDim.players.find(
      (p) => p.id === 'a-dim',
    )?.opacity;
    expect(awayDefault).toBeCloseTo(0.28 / 0.45, 4);
    expect((awayDefault ?? 0) * 0.45).toBeCloseTo(0.28, 4);

    // slideOverrides.dimOthersOpacity = 0.7 -> home 0.7, away 0.7 (0.7 * 0.45 = 0.315 >= 0.28)
    const slideDim = evalPhase(focusedPhase, {
      slideOverrides: { s1: { dimOthersOpacity: 0.7 } },
    });
    expect(slideDim.players.find((p) => p.id === 'h-dim')?.opacity).toBeCloseTo(
      0.7,
      4,
    );
    expect(slideDim.players.find((p) => p.id === 'a-dim')?.opacity).toBeCloseTo(
      0.7,
      4,
    );

    // overlayOverrides.dimOthersOpacity = 0.2 -> home 0.2, away protected at 0.28 / 0.45
    const strongDim = evalPhase(focusedPhase, { dimOthersOpacity: 0.2 });
    expect(
      strongDim.players.find((p) => p.id === 'h-dim')?.opacity,
    ).toBeCloseTo(0.2, 4);
    expect(
      strongDim.players.find((p) => p.id === 'a-dim')?.opacity,
    ).toBeCloseTo(0.28 / 0.45, 4);

    // 0 focused players + dimOthersOpacity = 0.3 -> everyone stays 1
    const zeroFocus = evalPhase(base, { dimOthersOpacity: 0.3 });
    for (const p of zeroFocus.players) {
      expect(p.opacity).toBe(1);
    }
  });

  it('keeps all players at opacity 1 when zero players are focused', () => {
    const phase = makeBasePhase();
    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.2,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(frame.players.length).toBeGreaterThan(0);
    for (const p of frame.players) {
      expect(p.opacity).toBe(1);
    }
  });

  it('resolves focusBadgeLabel according to focusBadgeMode and slideOverrides', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              players: [
                makePlayer({
                  id: 'lavia',
                  team: 'home',
                  x: 40,
                  y: 45,
                  name: 'Romeo Lavia',
                  shirtNo: '45',
                  focus: {
                    enabled: true,
                    color: '#f59e0b',
                    radius: 26,
                    opacity: 0.9,
                    style: 'ring',
                  },
                }),
                makePlayer({
                  id: 'num-only',
                  team: 'home',
                  x: 55,
                  y: 45,
                  shirtNo: '20',
                  focus: {
                    enabled: true,
                    color: '#f59e0b',
                    radius: 26,
                    opacity: 0.9,
                    style: 'ring',
                  },
                }),
                makePlayer({
                  id: 'empty',
                  team: 'home',
                  x: 65,
                  y: 45,
                  focus: {
                    enabled: true,
                    color: '#f59e0b',
                    radius: 26,
                    opacity: 0.9,
                    style: 'ring',
                  },
                }),
              ],
            }
          : slide,
      ),
    };

    const evalWith = (
      overlayOverrides: Parameters<
        typeof evaluate25DFrame
      >[0]['overlayOverrides'],
    ) =>
      evaluate25DFrame({
        phase,
        timeSec: 0.2,
        totalSec: 3.0,
        width: 720,
        height: 1280,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides,
      });

    const defaultFrame = evalWith(null);
    expect(
      defaultFrame.players.find((p) => p.id === 'lavia')?.focusBadgeLabel,
    ).toBe('Lavia');
    expect(
      defaultFrame.players.find((p) => p.id === 'num-only')?.focusBadgeLabel,
    ).toBe('20');
    expect(
      defaultFrame.players.find((p) => p.id === 'empty')?.focusBadgeLabel,
    ).toBeUndefined();

    const shirtNoFrame = evalWith({ focusBadgeMode: 'shirtNo' });
    expect(
      shirtNoFrame.players.find((p) => p.id === 'lavia')?.focusBadgeLabel,
    ).toBe('45');

    const bothFrame = evalWith({ focusBadgeMode: 'number_and_name' });
    expect(
      bothFrame.players.find((p) => p.id === 'lavia')?.focusBadgeLabel,
    ).toBe('#45 Lavia');

    const hiddenFrame = evalWith({
      focusBadgeMode: 'name',
      slideOverrides: {
        s1: { showFocusBadge: false },
      },
    });
    const hiddenLavia = hiddenFrame.players.find((p) => p.id === 'lavia');
    expect(hiddenLavia?.highlightRing).toBe(true);
    expect(hiddenLavia?.focusBadgeLabel).toBeUndefined();
  });

  it('shortens arrow start away from sourcePlayerId center', () => {
    const phase = makeBasePhase();
    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.25,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const arrow = frame.arrows.find((a) => a.id === 'arr-1');
    const source = frame.players.find((p) => p.id === 'h1');
    expect(arrow).toBeDefined();
    expect(source).toBeDefined();

    const match = arrow?.d.match(/^M\s+([-\d.]+)\s+([-\d.]+)/);
    expect(match).not.toBeNull();
    const startX = Number(match![1]);
    const startY = Number(match![2]);
    const distFromSource = Math.hypot(
      startX - source!.pitchX,
      startY - source!.pitchY,
    );
    expect(distFromSource).toBeGreaterThanOrEqual(2.7);
  });

  it('generates lofted 3D arc arrow on layer 2 elevated by maxLoftPx at midpoint progress', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 1
          ? {
              ...slide,
              arrows: base.slides[0].arrows.map((arrow) => ({
                ...arrow,
                lofted: true,
              })),
            }
          : idx === 0
            ? { ...slide, arrows: [] }
            : slide,
      ),
    };

    // s2 starts at 0.5s with ball-sync lofted arrow progress linearly tracking tMid = 1.0
    const tMid = 1.0;
    const frame = evaluate25DFrame({
      phase,
      timeSec: tMid,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(frame.arrows[0]?.isLofted).toBe(true);
    expect(frame.loftedArrows).toHaveLength(1);

    const lofted = frame.loftedArrows[0];
    expect(lofted.progress).toBeCloseTo(0.5, 2);

    const groundProj = projectPitchToScreen(
      { x: frame.ball!.pitchX, y: frame.ball!.pitchY },
      frame.camera,
      frame.layout,
    );
    expect(lofted.headY).toBeLessThan(groundProj.sy);
    expect(groundProj.sy - lofted.headY).toBeGreaterThan(0);
  });

  it('lands lofted arrow head on ground projection when progress reaches 1', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              arrows: slide.arrows.map((arrow) => ({
                ...arrow,
                lofted: true,
              })),
            }
          : slide,
      ),
    };

    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.45,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(frame.loftedArrows).toHaveLength(1);
    const lofted = frame.loftedArrows[0];
    expect(lofted.progress).toBe(1);

    const groundProj = projectPitchToScreen(
      { x: frame.arrows[0].headX, y: frame.arrows[0].headY },
      frame.camera,
      frame.layout,
    );
    const expectedHeadY =
      groundProj.sy -
      computeBallCenterOffsetY(
        groundProj.depthScale,
        frame.ball?.sizeScale ?? 1,
        frame.layout.uiScale,
      );
    expect(Math.abs(lofted.headY - expectedHeadY)).toBeLessThan(1);
  });

  it('keeps ground pass arrows out of loftedArrows when neither arrow nor ball is lofted', () => {
    const phase = makeBasePhase();
    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.25,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(frame.arrows[0]?.isLofted).toBe(false);
    expect(frame.loftedArrows).toHaveLength(0);
  });

  it('computes beatProgress across 3 beat spans', () => {
    const base = makeBasePhase();
    const s0 = {
      ...base.slides[0],
      id: 'b0',
      index: 0,
      transitionDurationMs: 600,
      pauseMs: 1200,
    };
    const s1 = {
      ...base.slides[0],
      id: 'b1',
      index: 1,
      transitionDurationMs: 1200,
      pauseMs: 1200,
    };
    const s2 = {
      ...base.slides[0],
      id: 'b2',
      index: 2,
      transitionDurationMs: 1200,
      pauseMs: 1200,
    };
    const phase = {
      ...base,
      slides: [s0, s1, s2],
    };

    const atBeat0Mid = evaluate25DFrame({
      phase,
      timeSec: 0.6,
      totalSec: 6.6,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(atBeat0Mid.beatProgress).toEqual({
      totalBeats: 3,
      activeBeatIndex: 0,
      activeBeatProgress: 0.5,
    });

    const atBeat1Mid = evaluate25DFrame({
      phase,
      timeSec: 2.4,
      totalSec: 6.6,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(atBeat1Mid.beatProgress.totalBeats).toBe(3);
    expect(atBeat1Mid.beatProgress.activeBeatIndex).toBe(1);
    expect(atBeat1Mid.beatProgress.activeBeatProgress).toBeCloseTo(0.5, 6);
  });

  it('exempts active man_mark source and target players from non-focus dimming without adding focus rings', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              players: [
                makePlayer({
                  id: 'h-focus',
                  team: 'home',
                  x: 35,
                  y: 40,
                  focus: {
                    enabled: true,
                    color: '#f59e0b',
                    radius: 26,
                    opacity: 0.9,
                    style: 'ring',
                  },
                }),
                makePlayer({ id: 'h-src', team: 'home', x: 50, y: 40 }),
                makePlayer({ id: 'a-target', team: 'away', x: 50, y: 60 }),
                makePlayer({ id: 'a-other', team: 'away', x: 70, y: 65 }),
              ],
              arrows: [
                {
                  id: 'mm-1',
                  annotationType: 'arrow',
                  arrowType: 'defend',
                  curveType: 'straight',
                  points: [
                    { x: clampToScreenNorm(50), y: clampToScreenNorm(40) },
                    { x: clampToScreenNorm(50), y: clampToScreenNorm(60) },
                  ],
                  color: '#f59e0b',
                  strokeWidth: 2,
                  dashArray: [],
                  startMarker: 'none',
                  endMarker: 'none',
                  sourcePlayerId: 'h-src',
                  targetPlayerId: 'a-target',
                },
              ],
            }
          : slide,
      ),
    };

    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.25,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const src = frame.players.find((p) => p.id === 'h-src');
    const target = frame.players.find((p) => p.id === 'a-target');
    const other = frame.players.find((p) => p.id === 'a-other');

    expect(src?.opacity).toBe(1);
    expect(src?.highlightRing).toBe(false);
    expect(src?.focusBadgeLabel).toBeUndefined();

    expect(target?.opacity).toBe(1);
    expect(target?.highlightRing).toBe(false);
    expect(target?.focusBadgeLabel).toBeUndefined();

    expect(other?.opacity).toBeCloseTo(0.28 / 0.45, 4);
  });

  it('shortens raw-coordinate arrow start when starting near a player pin', () => {
    const base = makeBasePhase();
    const rawArrow = {
      id: 'arr-raw',
      annotationType: 'arrow' as const,
      arrowType: 'pass' as const,
      curveType: 'straight' as const,
      points: [
        { x: clampToScreenNorm(40), y: clampToScreenNorm(40) },
        { x: clampToScreenNorm(60), y: clampToScreenNorm(40) },
      ],
      color: '#ffffff',
      strokeWidth: 3,
      dashArray: [] as number[],
      startMarker: 'none' as const,
      endMarker: 'arrow' as const,
    };

    const nearPlayerPhase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              players: [makePlayer({ id: 'h1', team: 'home', x: 40, y: 40 })],
              arrows: [rawArrow],
            }
          : slide,
      ),
    };
    const awayPlayerPhase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide, idx) =>
        idx === 0
          ? {
              ...slide,
              players: [makePlayer({ id: 'h1', team: 'home', x: 10, y: 90 })],
              arrows: [rawArrow],
            }
          : slide,
      ),
    };

    const nearFrame = evaluate25DFrame({
      phase: nearPlayerPhase,
      timeSec: 0.25,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    const awayFrame = evaluate25DFrame({
      phase: awayPlayerPhase,
      timeSec: 0.25,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const nearMatch = nearFrame.arrows
      .find((a) => a.id === 'arr-raw')
      ?.d.match(/^M\s+([-\d.]+)\s+([-\d.]+)/);
    const awayMatch = awayFrame.arrows
      .find((a) => a.id === 'arr-raw')
      ?.d.match(/^M\s+([-\d.]+)\s+([-\d.]+)/);
    expect(nearMatch).not.toBeNull();
    expect(awayMatch).not.toBeNull();

    const startDelta = Math.hypot(
      Number(nearMatch![1]) - Number(awayMatch![1]),
      Number(nearMatch![2]) - Number(awayMatch![2]),
    );
    expect(startDelta).toBeGreaterThanOrEqual(2.7);
  });

  it('computes lofted arrow headAngleDeg aligned with movement tangent without +90 offset', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: [
        {
          ...base.slides[0],
          ball: {
            ...base.slides[0].ball,
            x: clampToScreenNorm(30),
            y: clampToScreenNorm(50),
            visible: true,
          },
          arrows: [
            {
              id: 'arr-loft-angle',
              annotationType: 'arrow',
              arrowType: 'pass',
              points: [
                { x: clampToScreenNorm(30), y: clampToScreenNorm(50) },
                { x: clampToScreenNorm(70), y: clampToScreenNorm(50) },
              ],
              color: '#facc15',
              strokeWidth: 2,
              curveType: 'straight',
              dashArray: [],
              startMarker: 'none',
              endMarker: 'arrow',
              lofted: true,
            },
          ],
        },
      ],
    };

    const frame = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 2.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    const lofted = frame.loftedArrows.find((a) => a.id === 'arr-loft-angle');
    expect(lofted).toBeDefined();
    expect(lofted!.progress).toBe(1);

    const coords = [...lofted!.d.matchAll(/[-\d.]+/g)].map((m) => Number(m[0]));
    expect(coords.length).toBeGreaterThanOrEqual(4);
    const headX = coords[coords.length - 2];
    const headY = coords[coords.length - 1];
    const prevX = coords[coords.length - 4];
    const prevY = coords[coords.length - 3];
    const expectedAngleDeg =
      (Math.atan2(headY - prevY, headX - prevX) * 180) / Math.PI;
    expect(lofted!.headAngleDeg).toBeCloseTo(expectedAngleDeg, 2);
    expect(
      Math.abs(lofted!.headAngleDeg - (expectedAngleDeg + 90)),
    ).toBeGreaterThan(80);
  });

  it('synchronizes lofted pass arrow tip and height with moving ball trajectory during transition', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: [
        {
          ...base.slides[0],
          id: 's1',
          pauseMs: toMilliseconds(500),
          transitionDurationMs: toMilliseconds(0),
          ball: {
            ...base.slides[0].ball,
            x: clampToScreenNorm(25),
            y: clampToScreenNorm(65),
            visible: true,
          },
          arrows: [],
        },
        {
          ...base.slides[1],
          id: 's2',
          pauseMs: toMilliseconds(1000),
          transitionDurationMs: toMilliseconds(1000),
          easing: 'ease-in-out',
          ball: {
            ...base.slides[1].ball,
            x: clampToScreenNorm(75),
            y: clampToScreenNorm(35),
            visible: true,
            trajectory: {
              type: 'arc_right',
              curveOffset: 25,
              lofted: true,
            },
          },
          arrows: [
            {
              id: 'arr-sync-pass',
              annotationType: 'arrow',
              arrowType: 'pass',
              points: [
                { x: clampToScreenNorm(25), y: clampToScreenNorm(65) },
                { x: clampToScreenNorm(75), y: clampToScreenNorm(35) },
              ],
              color: '#facc15',
              strokeWidth: 2,
              curveType: 'straight',
              dashArray: [],
              startMarker: 'none',
              endMarker: 'arrow',
              lofted: true,
            },
          ],
        },
      ],
    };

    // s1 pauseMs = 500 -> s2 transition runs from 0.5s to 1.5s
    for (const frac of [0.25, 0.5, 0.75]) {
      const timeSec = 0.5 + frac;
      const timelineFrame = evaluateTimelineFrame(
        phase,
        toMilliseconds(timeSec * 1000),
      );
      const frame = evaluate25DFrame({
        phase,
        timeSec,
        totalSec: 2.5,
        width: 720,
        height: 1280,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides: null,
      });

      const lofted = frame.loftedArrows.find((a) => a.id === 'arr-sync-pass');
      expect(lofted).toBeDefined();
      expect(frame.ball).not.toBeNull();
      expect(lofted!.progress).toBeCloseTo(timelineFrame.easedProgress, 4);
      expect(Math.abs(lofted!.headX - frame.ball!.screenX)).toBeLessThanOrEqual(
        0.5,
      );
      const expectedBallCenterY =
        frame.ball!.screenY -
        computeBallCenterOffsetY(
          frame.ball!.depthScale,
          frame.ball!.sizeScale,
          frame.layout.uiScale,
        ) -
        frame.ball!.loftHeightPx;
      expect(Math.abs(lofted!.headY - expectedBallCenterY)).toBeLessThanOrEqual(
        0.5,
      );
    }

    // Paused after arrival (t = 1.8s)
    const pausedFrame = evaluate25DFrame({
      phase,
      timeSec: 1.8,
      totalSec: 2.5,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    const pausedLofted = pausedFrame.loftedArrows.find(
      (a) => a.id === 'arr-sync-pass',
    );
    expect(pausedLofted).toBeDefined();
    expect(pausedLofted!.progress).toBe(1);
    expect(pausedFrame.ball).not.toBeNull();
    const distToBall = Math.hypot(
      pausedLofted!.headX - pausedFrame.ball!.screenX,
      pausedLofted!.headY - pausedFrame.ball!.screenY,
    );
    expect(distToBall).toBeGreaterThan(0);
    expect(distToBall).toBeLessThan(40);
  });

  it('evaluates focusBadgeOpacity for always, dim_during_move, and hide_during_move across move and pause', () => {
    // Move beat mid-transition (elapsedMoveSec = 0.4)
    expect(
      computeFocusBadgeOpacity({
        behavior: 'always',
        isMoveBeat: true,
        isPaused: false,
        elapsedMoveSec: 0.4,
        elapsedPauseSec: 0,
      }),
    ).toBe(1);
    expect(
      computeFocusBadgeOpacity({
        behavior: 'dim_during_move',
        isMoveBeat: true,
        isPaused: false,
        elapsedMoveSec: 0.4,
        elapsedPauseSec: 0,
      }),
    ).toBeCloseTo(0.3, 4);
    expect(
      computeFocusBadgeOpacity({
        behavior: 'hide_during_move',
        isMoveBeat: true,
        isPaused: false,
        elapsedMoveSec: 0.4,
        elapsedPauseSec: 0,
      }),
    ).toBeCloseTo(0, 4);

    // Pause recovery mid-way (elapsedPauseSec = 0.1)
    expect(
      computeFocusBadgeOpacity({
        behavior: 'dim_during_move',
        isMoveBeat: true,
        isPaused: true,
        elapsedMoveSec: 1.0,
        elapsedPauseSec: 0.1,
      }),
    ).toBeCloseTo(0.65, 4);
    expect(
      computeFocusBadgeOpacity({
        behavior: 'hide_during_move',
        isMoveBeat: true,
        isPaused: true,
        elapsedMoveSec: 1.0,
        elapsedPauseSec: 0.1,
      }),
    ).toBeCloseTo(0.5, 4);

    // Pause settled (elapsedPauseSec = 0.3, matching still preview)
    for (const behavior of [
      'always',
      'dim_during_move',
      'hide_during_move',
    ] as const) {
      expect(
        computeFocusBadgeOpacity({
          behavior,
          isMoveBeat: true,
          isPaused: true,
          elapsedMoveSec: 1.0,
          elapsedPauseSec: 0.3,
        }),
      ).toBe(1);
      // Hold beat always 1
      expect(
        computeFocusBadgeOpacity({
          behavior,
          isMoveBeat: false,
          isPaused: false,
          elapsedMoveSec: 0.4,
          elapsedPauseSec: 0,
        }),
      ).toBe(1);
    }
  });

  it('advances ball spinAngleDeg proportionally to travel distance and preserves final angle on pause', () => {
    const phase = makeBasePhase();
    const srcPitch = screenNormToPitchLocal(
      { x: phase.slides[0].ball.x, y: phase.slides[0].ball.y },
      '9:16',
    );
    const dstPitch = screenNormToPitchLocal(
      { x: phase.slides[1].ball.x, y: phase.slides[1].ball.y },
      '9:16',
    );
    const distPitch = Math.hypot(
      dstPitch.x - srcPitch.x,
      dstPitch.y - srcPitch.y,
    );

    // s1 pauseMs = 500, s2 transitionDurationMs = 1000 (linear) -> at t = 1.0s easedProgress = 0.5
    const mid = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(mid.ball).not.toBeNull();
    expect(mid.ball!.spinAngleDeg).toBeCloseTo((distPitch * 0.5 * 12) % 360, 4);

    const expectedLanding = projectPitchToScreen(
      dstPitch,
      mid.camera,
      mid.layout,
    );
    expect(mid.ball!.landingScreenX).toBeCloseTo(expectedLanding.sx, 4);
    expect(mid.ball!.landingScreenY).toBeCloseTo(expectedLanding.sy, 4);

    // Paused after arrival on s2 (t = 1.75s) -> preserves final spin angle, no landingScreenX/Y
    const paused = evaluate25DFrame({
      phase,
      timeSec: 1.75,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    expect(paused.ball).not.toBeNull();
    expect(paused.ball!.spinAngleDeg).toBeCloseTo((distPitch * 12) % 360, 4);
    expect(paused.ball!.landingScreenX).toBeUndefined();
    expect(paused.ball!.landingScreenY).toBeUndefined();
  });

  it('produces deterministic preferredBadgeSlots from the beat pause midpoint', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: base.slides.map((slide) => ({
        ...slide,
        players: slide.players.map((p) =>
          p.id === 'h1'
            ? {
                ...p,
                name: 'Cole Palmer',
                focus: {
                  enabled: true,
                  color: '#f59e0b',
                  radius: 26,
                  opacity: 0.9,
                  style: 'ring',
                },
              }
            : p,
        ),
      })),
    };

    // Same beat (s2: [0.5..2.0], move 1.0s, pause 0.5s) at two different times with auto_cinematic drift
    const t1 = evaluate25DFrame({
      phase,
      timeSec: 1.55,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });
    const t2 = evaluate25DFrame({
      phase,
      timeSec: 1.95,
      totalSec: 3.0,
      width: 720,
      height: 1280,
      cameraPreset: 'auto_cinematic',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(t1.preferredBadgeSlots.size).toBe(1);
    expect(t1.preferredBadgeSlots.get('h1')).toBeDefined();
    expect(t1.preferredBadgeSlots).toEqual(t2.preferredBadgeSlots);
  });

  it('resolves preferredBadgeSlots avoiding space/highlight/pressing/danger EllipseZones without NaN', () => {
    const zoneTypes = ['space', 'highlight', 'pressing', 'danger'] as const;
    for (const zoneType of zoneTypes) {
      const base = makeBasePhase();
      const phase: DomainTacticalPhase = {
        ...base,
        slides: [
          {
            ...base.slides[0],
            players: [
              makePlayer({
                id: 'h1',
                team: 'home',
                x: 50,
                y: 50,
                name: 'Focus Player',
                focus: {
                  enabled: true,
                  color: '#f59e0b',
                  radius: 26,
                  opacity: 0.9,
                  style: 'ring',
                },
              }),
            ],
            arrows: [],
            zones: [
              {
                id: `z-${zoneType}`,
                annotationType: 'zone',
                shapeType: 'ellipse',
                zoneType,
                color: '#ef4444',
                opacity: 0.3,
                strokeWidth: 0,
                x: clampToScreenNorm(50),
                y: clampToScreenNorm(44),
                width: 22,
                height: 18,
              },
            ],
            ball: {
              x: clampToScreenNorm(20),
              y: clampToScreenNorm(80),
              visible: false,
            },
          },
        ],
      };

      const frame = evaluate25DFrame({
        phase,
        timeSec: 0.2,
        totalSec: 1.5,
        width: 720,
        height: 1280,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides: null,
      });

      const slot = frame.preferredBadgeSlots.get('h1');
      expect(slot).toBeDefined();
      expect(slot).not.toBe('top');
    }
  });

  it('outputs finite loftedArrows startX/startY and avoids callout and lofted arrow in preferredBadgeSlots', () => {
    const base = makeBasePhase();
    const phase: DomainTacticalPhase = {
      ...base,
      slides: [
        {
          ...base.slides[0],
          players: [
            makePlayer({
              id: 'h1',
              team: 'home',
              x: 50,
              y: 55,
              name: 'Runner',
              focus: {
                enabled: true,
                color: '#f59e0b',
                radius: 26,
                opacity: 0.9,
                style: 'ring',
              },
            }),
            makePlayer({ id: 'h2', team: 'home', x: 50, y: 30 }),
          ],
          arrows: [
            {
              id: 'loft-1',
              annotationType: 'arrow',
              arrowType: 'pass',
              curveType: 'straight',
              points: [
                { x: clampToScreenNorm(50), y: clampToScreenNorm(55) },
                { x: clampToScreenNorm(50), y: clampToScreenNorm(30) },
              ],
              color: '#ffffff',
              strokeWidth: 3,
              dashArray: [],
              startMarker: 'none',
              endMarker: 'arrow',
              sourcePlayerId: 'h1',
              targetPlayerId: 'h2',
              lofted: true,
            },
          ],
          zones: [],
          texts: [
            {
              id: 'txt-1',
              annotationType: 'text',
              content: 'Over the top ball',
              x: clampToScreenNorm(50),
              y: clampToScreenNorm(42),
              fontSize: 20,
              color: '#ffffff',
              bold: false,
              italic: false,
            },
          ],
          ball: {
            x: clampToScreenNorm(50),
            y: clampToScreenNorm(55),
            visible: true,
          },
        },
      ],
    };

    const frame = evaluate25DFrame({
      phase,
      timeSec: 0.5,
      totalSec: 1.5,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides: null,
    });

    expect(frame.loftedArrows.length).toBeGreaterThan(0);
    expect(Number.isFinite(frame.loftedArrows[0].startX)).toBe(true);
    expect(Number.isFinite(frame.loftedArrows[0].startY)).toBe(true);
    const slot = frame.preferredBadgeSlots.get('h1');
    expect(slot).toBeDefined();
  });

  it('computeFlowDashOffset shifts negatively and wraps by cycle length', () => {
    const cycle = FLOW_DASH_LEN_PITCH + FLOW_DASH_GAP_PITCH;
    expect(cycle).toBeCloseTo(2.7, 6);
    expect(computeFlowDashOffset(0, 48, 1000, 1)).toBe(0);

    const o1 = computeFlowDashOffset(0.2, 48, 1000, 1);
    const o2 = computeFlowDashOffset(0.4, 48, 1000, 1);
    expect(o1).toBeLessThan(0);
    expect(o2).toBeLessThan(o1);

    // Full cycle wrap: speedPitchUnitsPerSec = 48 / 10 = 4.8 -> period = 2.7 / 4.8
    const period = cycle / 4.8;
    expect(computeFlowDashOffset(period, 48, 1000, 1)).toBeCloseTo(0, 6);
  });

  it('handles flowDash + hideOnMoveStart with preMoveMs = 600', () => {
    const phase = makeBasePhase();
    const s1 = phase.slides[0];
    const s2 = {
      ...s1,
      id: 's2',
      index: 1,
      transitionDurationMs: toMilliseconds(1000),
      pauseMs: toMilliseconds(1000),
      preMoveMs: toMilliseconds(600),
      players: s1.players.map((p) =>
        p.id === 'h1' ? { ...p, x: clampToScreenNorm(55) } : p,
      ),
    };
    const p2: DomainTacticalPhase = {
      ...phase,
      slides: [{ ...s1, pauseMs: toMilliseconds(500) }, s2],
    };
    // s1: 0..0.5, s2: startSec = 0.5, preMoveSec = 0.6, moveStartSec = 1.1
    const moveStartSec = 1.1;
    const overlayOverrides = {
      arrowTimings: {
        'arr-1': {
          startSec: 0.5,
          endSec: moveStartSec + 0.15,
          fadeInSec: 0.1,
          fadeOutSec: 0.15,
          flowDash: true,
        },
      },
    };

    const evalAt = (timeSec: number) =>
      evaluate25DFrame({
        phase: p2,
        timeSec,
        totalSec: 3.1,
        width: 720,
        height: 1280,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides,
      });

    const fPre1 = evalAt(0.8);
    const fPre2 = evalAt(0.9);
    const arr1 = fPre1.arrows.find((a) => a.id === 'arr-1');
    const arr2 = fPre2.arrows.find((a) => a.id === 'arr-1');
    expect(arr1?.opacity).toBe(1);
    expect(arr1?.flowDash).toBe(true);
    expect(arr1?.dashArray).toBe(
      `${FLOW_DASH_LEN_PITCH} ${FLOW_DASH_GAP_PITCH}`,
    );
    expect(arr1?.dashOffset).toBeDefined();
    expect(arr2?.dashOffset).toBeDefined();
    expect(arr2!.dashOffset!).not.toBe(arr1!.dashOffset!);

    const fFade = evalAt(moveStartSec + 0.075);
    const arrFade = fFade.arrows.find((a) => a.id === 'arr-1');
    expect(arrFade?.opacity).toBeCloseTo(0.5, 2);

    const fGone = evalAt(moveStartSec + 0.16);
    expect(fGone.arrows.find((a) => a.id === 'arr-1')).toBeUndefined();
  });

  it('animates flowDash continuously during a hold beat (transitionDurationMs = 0)', () => {
    const phase = makeBasePhase();
    const s1 = {
      ...phase.slides[0],
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(2000),
    };
    const pHold: DomainTacticalPhase = {
      ...phase,
      slides: [s1],
    };
    const overlayOverrides = {
      arrowTimings: {
        'arr-1': {
          startSec: 0,
          endSec: 2,
          flowDash: true,
        },
      },
    };
    const f1 = evaluate25DFrame({
      phase: pHold,
      timeSec: 0.5,
      totalSec: 2,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides,
    });
    const f2 = evaluate25DFrame({
      phase: pHold,
      timeSec: 0.6,
      totalSec: 2,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides,
    });
    const a1 = f1.arrows.find((a) => a.id === 'arr-1');
    const a2 = f2.arrows.find((a) => a.id === 'arr-1');
    expect(a1?.flowDash).toBe(true);
    expect(a1?.dashOffset).toBeDefined();
    expect(a2?.dashOffset).toBeDefined();
    expect(a2!.dashOffset!).not.toBe(a1!.dashOffset!);
  });

  it('evaluates motionTrails for none, focus, moving, preMoveMs, and fadeAfterMove', () => {
    const phase = makeBasePhase();
    const s1 = {
      ...phase.slides[0],
      pauseMs: toMilliseconds(500),
      players: [
        makePlayer({
          id: 'h1',
          team: 'home',
          x: 40,
          y: 40,
          focus: {
            enabled: true,
            color: '#f59e0b',
            radius: 26,
            opacity: 0.9,
            style: 'ring',
          },
        }),
        makePlayer({
          id: 'h2',
          team: 'home',
          x: 60,
          y: 40,
        }),
        makePlayer({
          id: 'a1',
          team: 'away',
          x: 50,
          y: 65,
        }),
      ],
    };
    const s2 = {
      ...s1,
      id: 's2',
      index: 1,
      preMoveMs: toMilliseconds(600),
      transitionDurationMs: toMilliseconds(1000),
      pauseMs: toMilliseconds(1000),
      players: [
        // Focus player moves 10 pitch units
        makePlayer({
          id: 'h1',
          team: 'home',
          x: 50,
          y: 40,
          focus: {
            enabled: true,
            color: '#f59e0b',
            radius: 26,
            opacity: 0.9,
            style: 'ring',
          },
        }),
        // Non-focus home player moves 10 pitch units
        makePlayer({
          id: 'h2',
          team: 'home',
          x: 70,
          y: 40,
        }),
        // Away player moves only 2 pitch units (below threshold)
        makePlayer({
          id: 'a1',
          team: 'away',
          x: 52,
          y: 65,
        }),
      ],
    };
    const pTrail: DomainTacticalPhase = {
      ...phase,
      slides: [s1, s2],
    };

    const evalWith = (
      timeSec: number,
      motionTrail: 'none' | 'focus' | 'moving',
      motionTrailFadeAfterMove = false,
      focusBadgeBehavior:
        | 'always'
        | 'dim_during_move'
        | 'hide_during_move' = 'hide_during_move',
    ) =>
      evaluate25DFrame({
        phase: pTrail,
        timeSec,
        totalSec: 3.1,
        width: 720,
        height: 1280,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides: {
          motionTrail,
          motionTrailFadeAfterMove,
          focusBadgeBehavior,
        },
      });

    // 'none' -> empty
    expect(evalWith(1.6, 'none').motionTrails).toEqual([]);

    // preMoveMs (0.5..1.1) -> empty trails & focusBadgeOpacity === 1
    const fPre = evalWith(0.8, 'moving');
    expect(fPre.motionTrails).toEqual([]);
    expect(fPre.focusBadgeOpacity).toBe(1);

    // 'focus' during mid-move -> only highlighted h1
    const fFocusMid = evalWith(1.6, 'focus');
    expect(fFocusMid.motionTrails).toHaveLength(1);
    expect(fFocusMid.motionTrails[0].playerId).toBe('h1');
    expect(fFocusMid.motionTrails[0].color).toBe('#FDE047');
    expect(fFocusMid.motionTrails[0].opacity).toBe(1);
    expect(fFocusMid.motionTrails[0].endX).toBeGreaterThan(
      fFocusMid.motionTrails[0].startX,
    );
    expect(fFocusMid.motionTrails[0].endX).toBeLessThan(50);

    // 'moving' during mid-move -> h1 (gold), h2 (home blue), a1
    const fMovingMid = evalWith(1.6, 'moving');
    expect(fMovingMid.motionTrails.map((t) => t.playerId)).toEqual([
      'h1',
      'h2',
      'a1',
    ]);
    expect(fMovingMid.motionTrails[0].color).toBe('#FDE047');
    expect(fMovingMid.motionTrails[1].color).toBe('#60A5FA');

    // pauseMs starts at 0.5 + 0.6 + 1.0 = 2.1
    // 0.3s after arrival with fadeAfterMove: false -> opacity 0.60
    const fRest = evalWith(2.4, 'focus', false);
    expect(fRest.motionTrails).toHaveLength(1);
    expect(fRest.motionTrails[0].opacity).toBeCloseTo(0.6, 2);

    // 0.65s after arrival with fadeAfterMove: true -> faded out (empty)
    const fGone = evalWith(2.75, 'focus', true);
    expect(fGone.motionTrails).toEqual([]);
  });

  it('filters focusBadgeLabel by slideOverrides.labeledPlayerIds without affecting highlightRing or opacity', () => {
    const phase = makeBasePhase();
    const s1 = phase.slides[0];
    s1.players[0].name = 'Saka';
    s1.players[1].name = 'Odegaard';
    if (s1.players[0].area === 'pitch') {
      s1.players[0].focus = {
        enabled: true,
        color: '#f59e0b',
        radius: 26,
        opacity: 0.9,
        style: 'ring',
      };
    }
    if (s1.players[1].area === 'pitch') {
      s1.players[1].focus = {
        enabled: true,
        color: '#f59e0b',
        radius: 26,
        opacity: 0.9,
        style: 'ring',
      };
    }

    const evalWithLabeled = (labeledPlayerIds?: string[]) =>
      evaluate25DFrame({
        phase,
        timeSec: 0.2,
        totalSec: 1.0,
        width: 1080,
        height: 1920,
        cameraPreset: 'static_tilt',
        autoSlideLabelCard: false,
        teamVisibility: 'both',
        overlayOverrides: {
          slideOverrides: {
            [s1.id]: {
              showFocusBadge: true,
              ...(labeledPlayerIds !== undefined ? { labeledPlayerIds } : {}),
            },
          },
        },
      });

    // case 1: subset
    const subsetFrame = evalWithLabeled(['h1']);
    const subsetH1 = subsetFrame.players.find((p) => p.id === 'h1');
    const subsetH2 = subsetFrame.players.find((p) => p.id === 'h2');
    expect(subsetH1?.highlightRing).toBe(true);
    expect(subsetH1?.opacity).toBe(1);
    expect(subsetH1?.focusBadgeLabel).toBeDefined();
    expect(subsetH2?.highlightRing).toBe(true);
    expect(subsetH2?.opacity).toBe(1);
    expect(subsetH2?.focusBadgeLabel).toBeUndefined();

    // case 2: empty array
    const emptyFrame = evalWithLabeled([]);
    const emptyH1 = emptyFrame.players.find((p) => p.id === 'h1');
    const emptyH2 = emptyFrame.players.find((p) => p.id === 'h2');
    expect(emptyH1?.highlightRing).toBe(true);
    expect(emptyH1?.opacity).toBe(1);
    expect(emptyH1?.focusBadgeLabel).toBeUndefined();
    expect(emptyH2?.highlightRing).toBe(true);
    expect(emptyH2?.opacity).toBe(1);
    expect(emptyH2?.focusBadgeLabel).toBeUndefined();

    // case 3: omitted (default all highlighted)
    const omittedFrame = evalWithLabeled(undefined);
    const omittedH1 = omittedFrame.players.find((p) => p.id === 'h1');
    const omittedH2 = omittedFrame.players.find((p) => p.id === 'h2');
    expect(omittedH1?.focusBadgeLabel).toBeDefined();
    expect(omittedH2?.focusBadgeLabel).toBeDefined();
  });

  it('draws lofted pass arrow during preMoveMs and clears it after move starts (v2.5 two-stage E2E)', () => {
    const base = makeBasePhase();
    const s1 = base.slides[0];
    const s2 = base.slides[1];
    const phase: DomainTacticalPhase = {
      ...base,
      slides: [
        {
          ...s1,
          id: 's1',
          pauseMs: toMilliseconds(500),
          transitionDurationMs: toMilliseconds(0),
          ball: {
            ...s1.ball,
            x: clampToScreenNorm(25),
            y: clampToScreenNorm(65),
            visible: true,
          },
          arrows: [],
        },
        {
          ...s2,
          id: 's2',
          pauseMs: toMilliseconds(1000),
          transitionDurationMs: toMilliseconds(1000),
          preMoveMs: toMilliseconds(600),
          easing: 'ease-in-out',
          ball: {
            ...s2.ball,
            x: clampToScreenNorm(75),
            y: clampToScreenNorm(35),
            visible: true,
            trajectory: {
              type: 'arc_right',
              curveOffset: 25,
              lofted: true,
            },
          },
          arrows: [
            {
              id: 'arr-v25-lofted',
              annotationType: 'arrow',
              arrowType: 'pass',
              points: [
                { x: clampToScreenNorm(25), y: clampToScreenNorm(65) },
                { x: clampToScreenNorm(75), y: clampToScreenNorm(35) },
              ],
              color: '#facc15',
              strokeWidth: 2,
              curveType: 'straight',
              dashArray: [],
              startMarker: 'none',
              endMarker: 'arrow',
              lofted: true,
            },
          ],
        },
      ],
    };

    const overlayOverrides = {
      arrowTimings: {
        'arr-v25-lofted': {
          startSec: 0.5,
          drawDurationSec: 0.39,
          endSec: 1.28,
          fadeInSec: 0.0975,
          fadeOutSec: 0.18,
          hideOnMoveStart: true,
        },
      },
    };

    // During preMove end (0.5s + 0.5s = 1.0s): arrow fully drawn before move starts at 1.1s
    const preMoveEndFrame = evaluate25DFrame({
      phase,
      timeSec: 1.0,
      totalSec: 3.1,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides,
    });
    const preMoveArrow = preMoveEndFrame.loftedArrows.find(
      (a) => a.id === 'arr-v25-lofted',
    );
    expect(preMoveArrow).toBeDefined();
    expect(preMoveArrow!.progress).toBe(1);

    // 0.25s after move starts (1.1s + 0.25s = 1.35s): arrow gone, ball flying
    const midMoveFrame = evaluate25DFrame({
      phase,
      timeSec: 1.35,
      totalSec: 3.1,
      width: 720,
      height: 1280,
      cameraPreset: 'static_tilt',
      autoSlideLabelCard: false,
      teamVisibility: 'both',
      overlayOverrides,
    });
    expect(midMoveFrame.loftedArrows).toHaveLength(0);
    expect(midMoveFrame.ball).not.toBeNull();
    expect(midMoveFrame.ball!.loftHeightPx).toBeGreaterThan(0);
  });
});
