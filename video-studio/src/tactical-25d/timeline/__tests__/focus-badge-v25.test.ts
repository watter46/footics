import { describe, expect, it } from 'vitest';
import { toMilliseconds } from '@/lib/types/tactical/branded';
import type { PitchPlayer } from '@/lib/types/tactical/domain-entities';
import type {
  DomainTacticalPhase,
  Tactical25DOverlayOverrides,
} from '@/lib/types/tactical/domain-hierarchy';
import { evaluate25DFrame } from '../../timeline-25d';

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
});
