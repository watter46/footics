import { describe, expect, it } from 'vitest';
import { toMilliseconds } from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type {
  DomainTacticalPhase,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import { evaluate25DFrame } from '../../timeline-25d';
import { resolveSpanLabeledPlayerIds } from '../focus-badge-opacity';
import type { SlideSpan } from '../timeline-types';

type TestSlide = DomainTacticalPhase['slides'][number];
type TestSlideInput = Partial<TestSlide> & {
  durationMs?: ReturnType<typeof toMilliseconds>;
  pauseMs?: ReturnType<typeof toMilliseconds>;
  preMoveMs?: ReturnType<typeof toMilliseconds>;
};

function makePlayer(
  id: string,
  name: string,
  x: number,
  y: number,
  focused = true,
): PitchPlayer {
  return {
    id,
    team: 'home',
    area: 'pitch',
    x: x as PitchPlayer['x'],
    y: y as PitchPlayer['y'],
    shirtNo: '10',
    name,
    position: 'MF',
    connectLines: [],
    badges: [],
    style: { color: '#ff0000', borderColor: '#ffffff', textColor: '#ffffff' },
    focus: {
      enabled: focused,
      color: '#ffffff',
      radius: 1,
      opacity: 1,
      style: 'ring',
    },
  } as unknown as PitchPlayer;
}

function makeSlide(
  id: string,
  players: PitchPlayer[],
  overrides: TestSlideInput = {},
): TestSlide {
  return {
    id,
    label: id,
    durationMs: toMilliseconds(1000),
    pauseMs: toMilliseconds(1000),
    players,
    ball: { x: 0.5, y: 0.5, visible: true },
    arrows: [],
    zones: [],
    callouts: [],
    texts: [],
    ...overrides,
  } as TestSlide;
}

function makePhase(
  slides: TestSlide[],
  overlayOverrides?: Tactical25DOverlayOverrides | null,
): DomainTacticalPhase {
  return {
    id: 'phase-v25',
    title: 'v2.5 badge test',
    aspectRatio: '16:9',
    slides,
    ...(overlayOverrides ? { overlayOverrides } : {}),
  } as unknown as DomainTacticalPhase;
}

function evalFrame(
  phase: DomainTacticalPhase,
  timeSec: number,
  totalSec: number,
  overlayOverrides: Parameters<
    typeof evaluate25DFrame
  >[0]['overlayOverrides'] = null,
) {
  return evaluate25DFrame({
    phase,
    timeSec,
    totalSec,
    width: 1280,
    height: 720,
    cameraPreset: 'static_tilt',
    autoSlideLabelCard: false,
    teamVisibility: 'both',
    overlayOverrides,
  });
}

describe('v2.5 focus badge boundary fades, pre_move_only, arrows end fade, and slot continuity', () => {
  it('case 1 (beat boundary 1F fade-in): new player on beat 1 fades in from <0.25 at 1F to 1 mid-beat', () => {
    const s0 = makeSlide('s0', [makePlayer('p1', 'Saka', 0.4, 0.5)], {
      durationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s1 = makeSlide(
      's1',
      [
        makePlayer('p1', 'Saka', 0.4, 0.5),
        makePlayer('p2', 'Odegaard', 0.6, 0.5),
      ],
      {
        durationMs: toMilliseconds(0),
        pauseMs: toMilliseconds(1000),
      },
    );
    const phase = makePhase([s0, s1]);

    const firstFrame = evalFrame(phase, 1 + 1 / 60, 2);
    const p2Start = firstFrame.players.find((p) => p.id === 'p2');
    expect(p2Start?.focusBadgeOpacity).toBeDefined();
    expect(p2Start?.focusBadgeOpacity ?? 1).toBeLessThan(0.25);

    const midFrame = evalFrame(phase, 1.5, 2);
    const p2Mid = midFrame.players.find((p) => p.id === 'p2');
    expect(p2Mid?.focusBadgeOpacity).toBe(1);
  });

  it('case 2 (continuous & fade-out): continuous player stays 1 across boundary; leaving player fades out', () => {
    const s0 = makeSlide(
      's0',
      [makePlayer('p1', 'Saka', 0.4, 0.5), makePlayer('p2', 'Rice', 0.6, 0.5)],
      {
        durationMs: toMilliseconds(0),
        pauseMs: toMilliseconds(1000),
      },
    );
    const s1 = makeSlide('s1', [makePlayer('p1', 'Saka', 0.4, 0.5)], {
      durationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const phase = makePhase([s0, s1]);

    const leavingFrame = evalFrame(phase, 0.95, 2);
    const p1Leave = leavingFrame.players.find((p) => p.id === 'p1');
    const p2Leave = leavingFrame.players.find((p) => p.id === 'p2');
    expect(p1Leave?.focusBadgeOpacity).toBe(1);
    expect(p2Leave?.focusBadgeOpacity ?? 0).toBeGreaterThan(0);
    expect(p2Leave?.focusBadgeOpacity ?? 1).toBeLessThan(1);

    const nextBeatFrame = evalFrame(phase, 1 + 1 / 60, 2);
    const p1Next = nextBeatFrame.players.find((p) => p.id === 'p1');
    expect(p1Next?.focusBadgeOpacity).toBe(1);
  });

  it('case 3 (pre_move_only): opacity is 1 during preMove, 0 after 0.2s move and during pause', () => {
    const s0 = makeSlide('s0', [makePlayer('p1', 'Saka', 0.3, 0.5)], {
      durationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s1 = makeSlide('s1', [makePlayer('p1', 'Saka', 0.6, 0.5)], {
      preMoveMs: toMilliseconds(600),
      durationMs: toMilliseconds(1000),
      pauseMs: toMilliseconds(1000),
    });
    const phase = makePhase([s0, s1]);
    const overrides = {
      focusBadgeBehavior: 'pre_move_only' as const,
    };

    const preMoveFrame = evalFrame(phase, 1.3, 3.6, overrides);
    expect(preMoveFrame.focusBadgeOpacity).toBe(1);

    const moveFrame = evalFrame(phase, 1.8, 3.6, overrides);
    expect(moveFrame.focusBadgeOpacity).toBe(0);

    const pauseFrame = evalFrame(phase, 3.0, 3.6, overrides);
    expect(pauseFrame.focusBadgeOpacity).toBe(0);
  });

  it('case 4 (focusBadgeEndWithArrows): badge fades out when non-man-mark arrows end', () => {
    const s0 = makeSlide('s0', [makePlayer('p1', 'Saka', 0.4, 0.5)], {
      durationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(2000),
      arrows: [
        {
          id: 'arr-1',
          kind: 'pass',
          from: { x: 0.4, y: 0.5 },
          to: { x: 0.6, y: 0.5 },
          points: [
            { x: 0.4, y: 0.5 },
            { x: 0.6, y: 0.5 },
          ],
          color: '#ffffff',
          style: 'solid',
        } as unknown as TestSlide['arrows'][number],
      ],
    });
    const phase = makePhase([s0]);
    const overrides = {
      focusBadgeEndWithArrows: true,
      arrowTimings: {
        'arr-1': { startSec: 0, endSec: 1.2, fadeOutSec: 0.15 },
      },
    };

    const activeFrame = evalFrame(phase, 0.5, 2, overrides);
    expect(activeFrame.focusBadgeOpacity).toBe(1);

    const endedFrame = evalFrame(phase, 1.25, 2, overrides);
    expect(endedFrame.focusBadgeOpacity).toBe(0);
  });

  it('case 5 (slot continuity): continuing player keeps preferredBadgeSlots across consecutive beats', () => {
    const s0 = makeSlide('s0', [makePlayer('p1', 'Saka', 0.5, 0.5)], {
      durationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s1 = makeSlide(
      's1',
      [
        makePlayer('p1', 'Saka', 0.5, 0.5),
        makePlayer('p2', 'Odegaard', 0.5, 0.44, false),
      ],
      {
        durationMs: toMilliseconds(0),
        pauseMs: toMilliseconds(1000),
      },
    );
    const phase = makePhase([s0, s1]);

    const beat0 = evalFrame(phase, 0.5, 2);
    const beat1 = evalFrame(phase, 1.5, 2);
    const slot0 = beat0.preferredBadgeSlots.get('p1');
    const slot1 = beat1.preferredBadgeSlots.get('p1');
    expect(slot0).toBeDefined();
    expect(slot1).toBe(slot0);
  });

  it('case 6 (real-board 22 players with focus.enabled toggling): fades in newly focused and fades out leaving focused player', () => {
    const buildRoster = (focusedIds: ReadonlySet<string>): PitchPlayer[] => {
      const players: PitchPlayer[] = [];
      for (let i = 1; i <= 11; i++) {
        const id = `p${i}`;
        players.push(
          makePlayer(id, `Home${i}`, 0.1 + i * 0.06, 0.35, focusedIds.has(id)),
        );
      }
      for (let i = 1; i <= 11; i++) {
        const id = `a${i}`;
        players.push({
          ...makePlayer(
            id,
            `Away${i}`,
            0.1 + i * 0.06,
            0.65,
            focusedIds.has(id),
          ),
          team: 'away',
        } as unknown as PitchPlayer);
      }
      return players;
    };

    const s0 = makeSlide('s0', buildRoster(new Set(['p1'])), {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s1 = makeSlide('s1', buildRoster(new Set(['p1', 'p2'])), {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s2 = makeSlide('s2', buildRoster(new Set(['p2'])), {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const phase = makePhase([s0, s1, s2]);

    const beat1Start = evalFrame(phase, 1 + 1 / 60, 3);
    const p1Start = beat1Start.players.find((p) => p.id === 'p1');
    const p2Start = beat1Start.players.find((p) => p.id === 'p2');
    const p3Start = beat1Start.players.find((p) => p.id === 'p3');
    expect(p2Start?.focusBadgeOpacity ?? 1).toBeLessThan(0.25);
    expect(p1Start?.focusBadgeOpacity).toBe(1);
    expect(p3Start?.focusBadgeOpacity).toBeUndefined();
    expect(p3Start?.focusBadgeLabel).toBeUndefined();

    const beat1Mid = evalFrame(phase, 1.5, 3);
    expect(beat1Mid.players.find((p) => p.id === 'p2')?.focusBadgeOpacity).toBe(
      1,
    );

    const beat1End = evalFrame(phase, 1.92, 3);
    const p1End = beat1End.players.find((p) => p.id === 'p1');
    const p2End = beat1End.players.find((p) => p.id === 'p2');
    expect(p1End?.focusBadgeOpacity ?? 0).toBeGreaterThan(0);
    expect(p1End?.focusBadgeOpacity ?? 1).toBeLessThan(1);
    expect(p2End?.focusBadgeOpacity).toBe(1);
  });

  it('case 7 (slideOverrides[slide.id] labeledPlayerIds / empty array / showFocusBadge: false)', () => {
    const players = [
      makePlayer('p1', 'Saka', 0.3, 0.5, true),
      makePlayer('p2', 'Odegaard', 0.5, 0.5, true),
      makePlayer('p3', 'Rice', 0.7, 0.5, true),
    ];
    const s0 = makeSlide('s0', players, {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s1 = makeSlide('s1', players, {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s2 = makeSlide('s2', players, {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s3 = makeSlide('s3', players, {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s4 = makeSlide('s4', players, {
      transitionDurationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const phase = makePhase([s0, s1, s2, s3, s4]);
    const overrides: Tactical25DOverlayOverrides = {
      slideOverrides: {
        s0: { labeledPlayerIds: ['p1'] },
        s1: { labeledPlayerIds: ['p1', 'p2'] },
        s2: { labeledPlayerIds: ['p2'] },
        s3: { showFocusBadge: false },
        s4: { labeledPlayerIds: [] },
      },
    };

    const s1Start = evalFrame(phase, 1 + 1 / 60, 5, overrides);
    expect(
      s1Start.players.find((p) => p.id === 'p2')?.focusBadgeOpacity ?? 1,
    ).toBeLessThan(0.25);
    expect(s1Start.players.find((p) => p.id === 'p1')?.focusBadgeOpacity).toBe(
      1,
    );

    const s1End = evalFrame(phase, 1.92, 5, overrides);
    const p1S1End = s1End.players.find((p) => p.id === 'p1');
    expect(p1S1End?.focusBadgeOpacity ?? 0).toBeGreaterThan(0);
    expect(p1S1End?.focusBadgeOpacity ?? 1).toBeLessThan(1);
    expect(s1End.players.find((p) => p.id === 'p2')?.focusBadgeOpacity).toBe(1);

    const s2End = evalFrame(phase, 2.92, 5, overrides);
    const p2S2End = s2End.players.find((p) => p.id === 'p2');
    expect(p2S2End?.focusBadgeOpacity ?? 0).toBeGreaterThan(0);
    expect(p2S2End?.focusBadgeOpacity ?? 1).toBeLessThan(1);

    const s3Span: SlideSpan = {
      slide: s3,
      slideIndex: 3,
      startSec: 3,
      endSec: 4,
      preMoveSec: 0,
      transitionSec: 0,
    };
    const s4Span: SlideSpan = {
      slide: s4,
      slideIndex: 4,
      startSec: 4,
      endSec: 5,
      preMoveSec: 0,
      transitionSec: 0,
    };
    expect(resolveSpanLabeledPlayerIds(s3Span, overrides).size).toBe(0);
    expect(resolveSpanLabeledPlayerIds(s4Span, overrides).size).toBe(0);

    const s3Frame = evalFrame(phase, 3.5, 5, overrides);
    const s4Frame = evalFrame(phase, 4.5, 5, overrides);
    expect(s3Frame.players.every((p) => p.focusBadgeLabel === undefined)).toBe(
      true,
    );
    expect(s4Frame.players.every((p) => p.focusBadgeLabel === undefined)).toBe(
      true,
    );
  });

  it('case 8 (targetRing callout highlight & pitch/labelable parity)', () => {
    const p1Unfocused = makePlayer('p1', 'Saka', 0.4, 0.5, false);
    const benchPlayer = {
      ...makePlayer('benchPlayer', 'Sub', 0.2, 0.2, true),
      area: 'bench',
    } as unknown as PitchPlayer;
    const shirtOnly = {
      ...makePlayer('shirtOnly', '', 0.6, 0.5, true),
      shirtNo: '7',
    } as unknown as PitchPlayer;
    const nameless = {
      ...makePlayer('nameless', '   ', 0.8, 0.5, true),
      shirtNo: '',
    } as unknown as PitchPlayer;

    const s0 = makeSlide('s0', [p1Unfocused], {
      durationMs: toMilliseconds(0),
      pauseMs: toMilliseconds(1000),
    });
    const s1 = makeSlide(
      's1',
      [p1Unfocused, benchPlayer, shirtOnly, nameless],
      {
        durationMs: toMilliseconds(0),
        pauseMs: toMilliseconds(1000),
        callouts: [
          {
            id: 'c1',
            targetRing: true,
            targetPlayerId: 'p1',
            lines: ['Watch Saka'],
            phase: 'structure',
            screenX: 0.4,
            screenY: 0.5,
          } as unknown as NonNullable<TestSlide['callouts']>[number],
        ],
      },
    );
    const phase = makePhase([s0, s1]);

    const s1Start = evalFrame(phase, 1 + 1 / 60, 2);
    const p1Start = s1Start.players.find((p) => p.id === 'p1');
    expect(p1Start?.focusBadgeOpacity ?? 1).toBeLessThan(0.25);

    const s1Span: SlideSpan = {
      slide: s1,
      slideIndex: 1,
      startSec: 1,
      endSec: 2,
      preMoveSec: 0,
      transitionSec: 0,
    };
    const labeled = resolveSpanLabeledPlayerIds(s1Span, null);
    expect(labeled.has('p1')).toBe(true);
    expect(labeled.has('shirtOnly')).toBe(true);
    expect(labeled.has('benchPlayer')).toBe(false);
    expect(labeled.has('nameless')).toBe(false);
  });
});
