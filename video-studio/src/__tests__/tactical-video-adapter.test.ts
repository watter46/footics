import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolvePlaybackDurationMs } from '@/lib/tactical/engine/slide-timing';
import { DomainTacticalProjectSchema } from '@/lib/types/tactical/domain-hierarchy';
import type { AspectRatio } from '@/lib/types/tactical/primitives';
import sampleProject from '../sample-project.json';
import {
  resolveTacticalVideoFrame,
  resolveTacticalVideoMetadata,
  VIDEO_FPS,
} from '../tactical-video-adapter';

function createBaseProject(aspectRatio: AspectRatio = '4:5') {
  return {
    id: 'test-project',
    version: '3.0.0' as const,
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    phases: [
      {
        id: 'p1',
        name: 'Phase 1',
        aspectRatio,
        boundaryBox: { x: 0, y: 0, width: 100, height: 100, enabled: false },
        slides: [
          {
            id: 's0',
            index: 0,
            transitionDurationMs: 1000,
            pauseMs: 500,
            ball: { x: 20, y: 20, visible: true },
            players: [
              {
                id: 'p-home-1',
                area: 'pitch' as const,
                team: 'home' as const,
                name: 'A',
                shirtNo: '10',
                x: 20,
                y: 30,
                style: {
                  color: '#034694',
                  strokeColor: '#ffffff',
                  strokeWidth: 2,
                },
              },
              {
                id: 'p-bench-1',
                area: 'bench' as const,
                team: 'home' as const,
                name: 'Bench',
                shirtNo: '12',
                x: 5,
                y: 5,
                style: {
                  color: '#034694',
                  strokeColor: '#ffffff',
                  strokeWidth: 2,
                },
              },
            ],
          },
          {
            id: 's1',
            index: 1,
            transitionDurationMs: 1000,
            pauseMs: 500,
            ball: { x: 80, y: 60, visible: true },
            players: [
              {
                id: 'p-home-1',
                area: 'pitch' as const,
                team: 'home' as const,
                name: 'A',
                shirtNo: '10',
                x: 60,
                y: 70,
                style: {
                  color: '#034694',
                  strokeColor: '#ffffff',
                  strokeWidth: 2,
                },
              },
            ],
          },
        ],
      },
      {
        id: 'p2',
        name: 'Phase 2',
        aspectRatio: '16:9' as const,
        boundaryBox: { x: 0, y: 0, width: 100, height: 100, enabled: false },
        slides: [
          {
            id: 'p2-s0',
            index: 0,
            transitionDurationMs: 1000,
            pauseMs: 500,
            ball: { x: 50, y: 50, visible: true },
            players: [],
          },
        ],
      },
    ],
  };
}

describe('tactical-video-adapter', () => {
  it('resolves all 4 aspect ratios at 60fps', () => {
    const cases: Array<[AspectRatio, number, number]> = [
      ['4:5', 1080, 1350],
      ['16:9', 1920, 1080],
      ['9:16', 1080, 1920],
      ['1:1', 1080, 1080],
    ];
    for (const [ratio, expectedW, expectedH] of cases) {
      const meta = resolveTacticalVideoMetadata(createBaseProject(ratio));
      assert.equal(meta.width, expectedW);
      assert.equal(meta.height, expectedH);
      assert.equal(meta.fps, VIDEO_FPS);
    }
  });

  it('matches durationInFrames to resolvePlaybackDurationMs', () => {
    const project = createBaseProject('4:5');
    const meta = resolveTacticalVideoMetadata(project);
    const expectedMs = resolvePlaybackDurationMs(meta.phase.slides);
    const expectedFrames = Math.max(
      1,
      Math.ceil((expectedMs / 1000) * VIDEO_FPS),
    );
    assert.equal(meta.durationInFrames, expectedFrames);
  });

  it('handles missing, negative, out-of-range, and valid phaseIndex', () => {
    const project = createBaseProject('4:5');
    assert.equal(resolveTacticalVideoMetadata(project).phase.id, 'p1');
    assert.equal(
      resolveTacticalVideoMetadata({ ...project, phaseIndex: -1 }).phase.id,
      'p1',
    );
    assert.equal(
      resolveTacticalVideoMetadata({ ...project, phaseIndex: 99 }).phase.id,
      'p1',
    );
    assert.equal(
      resolveTacticalVideoMetadata({ ...project, phaseIndex: 1 }).phase.id,
      'p2',
    );
  });

  it('interpolates player and ball coordinates across frames', () => {
    const meta = resolveTacticalVideoMetadata(createBaseProject('4:5'));
    const startFrame = resolveTacticalVideoFrame(
      meta.phase,
      0,
      meta.width,
      meta.height,
    );
    const midFrame = resolveTacticalVideoFrame(
      meta.phase,
      Math.floor(meta.durationInFrames / 2),
      meta.width,
      meta.height,
    );
    const endFrame = resolveTacticalVideoFrame(
      meta.phase,
      meta.durationInFrames,
      meta.width,
      meta.height,
    );

    const getPlayerX = (res: ReturnType<typeof resolveTacticalVideoFrame>) => {
      const item = res.sceneGraph.billboardItems.find(
        (b) => b.kind === 'player' && b.id === 'p-home-1',
      );
      assert.ok(item && item.kind === 'player');
      return item.positionPx.x;
    };

    const startX = getPlayerX(startFrame);
    const midX = getPlayerX(midFrame);
    const endX = getPlayerX(endFrame);
    assert.ok(startX < midX && midX < endX);
  });

  it('normalizes 3D pitchTransform to 2D coordinates identically', () => {
    const base = createBaseProject('4:5');
    const withTransform = createBaseProject('4:5');
    withTransform.phases[0].slides[0] = {
      ...withTransform.phases[0].slides[0],
      pitchTransform: { tilt: 45, zoom: 1.5, panX: 10, panY: 10 },
    } as (typeof withTransform.phases)[0]['slides'][0];

    const metaBase = resolveTacticalVideoMetadata(base);
    const meta3d = resolveTacticalVideoMetadata(withTransform);

    const frameBase = resolveTacticalVideoFrame(
      metaBase.phase,
      0,
      metaBase.width,
      metaBase.height,
    );
    const frame3d = resolveTacticalVideoFrame(
      meta3d.phase,
      0,
      meta3d.width,
      meta3d.height,
    );

    const pBase = frameBase.sceneGraph.billboardItems.find(
      (b) => b.kind === 'player',
    );
    const p3d = frame3d.sceneGraph.billboardItems.find(
      (b) => b.kind === 'player',
    );
    assert.ok(pBase && p3d);
    assert.equal(pBase.positionPx.x, p3d.positionPx.x);
    assert.equal(pBase.positionPx.y, p3d.positionPx.y);
  });

  it('computes cropped viewBox when boundaryBox is enabled', () => {
    const project = createBaseProject('4:5');
    project.phases[0].boundaryBox = {
      x: 10,
      y: 20,
      width: 80,
      height: 60,
      enabled: true,
    };
    const meta = resolveTacticalVideoMetadata(project);
    const frame = resolveTacticalVideoFrame(
      meta.phase,
      0,
      meta.width,
      meta.height,
    );
    assert.equal(frame.viewBox, '108 270 864 810');
  });

  it('excludes bench players from billboardItems', () => {
    const meta = resolveTacticalVideoMetadata(createBaseProject('4:5'));
    const frame = resolveTacticalVideoFrame(
      meta.phase,
      0,
      meta.width,
      meta.height,
    );
    const bench = frame.sceneGraph.billboardItems.find(
      (b) => b.kind === 'player' && b.id === 'p-bench-1',
    );
    assert.equal(bench, undefined);
  });

  it('validates sample-project.json with at least 2 slides', () => {
    const parsed = DomainTacticalProjectSchema.safeParse(sampleProject);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.ok(parsed.data.phases[0].slides.length >= 2);
    }
  });
});
