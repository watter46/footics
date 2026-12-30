import { describe, expect, it } from 'vitest';
import type { TacticalSceneLike } from '@/lib/tactical/export/share-payload';
import {
  applyPlayerPatches,
  convertArrowPatch,
  convertCalloutPatch,
  convertZonePatch,
  mergeConnectLines,
} from '../patch-entity-converters';

describe('patch-entity-converters', () => {
  describe('convertArrowPatch', () => {
    it('inherits lofted: true for pass arrow when sourceScene.ball.trajectory.lofted is true and inheritTrajectory !== false', () => {
      const sourceScene: TacticalSceneLike = {
        ball: {
          x: 20,
          y: 30,
          trajectory: { lofted: true },
        },
        players: [],
      };

      const result = convertArrowPatch(
        {
          id: 'arr-pass-1',
          kind: 'pass',
          sourcePlayerId: 'p1',
          targetPlayerId: 'p2',
        },
        [
          { x: 20, y: 30 },
          { x: 60, y: 50 },
        ],
        '16:9',
        sourceScene,
      );

      expect(result.arrowType).toBe('pass');
      expect(result.lofted).toBe(true);
    });

    it('does not inherit lofted when inheritTrajectory is false', () => {
      const sourceScene: TacticalSceneLike = {
        ball: {
          x: 20,
          y: 30,
          trajectory: { lofted: true },
        },
        players: [],
      };

      const result = convertArrowPatch(
        {
          id: 'arr-pass-2',
          kind: 'pass',
          inheritTrajectory: false,
        },
        [
          { x: 20, y: 30 },
          { x: 60, y: 50 },
        ],
        '16:9',
        sourceScene,
      );

      expect(result.lofted).toBeUndefined();
    });
  });

  describe('mergeConnectLines', () => {
    it('preserves existing connect lines and skips duplicate toPlayerId additions', () => {
      const existing = [
        {
          id: 'existing-cl-1',
          toPlayerId: 'p2',
          lineStyle: 'dashed',
          color: '#ff0000',
          strokeWidth: 2,
          visible: true,
        },
      ];

      const merged = mergeConnectLines('p1', existing, ['p2', 'p3', 'p3']);

      expect(merged).toHaveLength(2);
      expect(merged[0]).toMatchObject({
        id: 'existing-cl-1',
        toPlayerId: 'p2',
        lineStyle: 'dashed',
        color: '#ff0000',
        strokeWidth: 2,
        visible: true,
      });
      expect(merged[1]).toMatchObject({
        id: 'ai-cl-p1-p3',
        toPlayerId: 'p3',
        lineStyle: 'solid',
        color: '#ffffff',
        strokeWidth: 3.5,
        visible: true,
      });
    });
  });

  describe('convertZonePatch / convertCalloutPatch / applyPlayerPatches', () => {
    it('converts block zone and callout patches deterministically', () => {
      const zone = convertZonePatch(
        {
          id: 'z1',
          kind: 'block',
          x: 50,
          y: 50,
          width: 20,
          height: 15,
          label: 'Block',
        },
        '16:9',
      );
      expect(zone.shapeType).toBe('rect');
      expect(zone.zoneType).toBe('buildup');
      expect(zone.label).toBe('Block');

      const callout = convertCalloutPatch(
        {
          id: 'c1',
          lines: ['Press'],
          phase: 'structure',
          targetRing: true,
        },
        '16:9',
        { screenX: 0.5, screenY: 0.4 },
      );
      expect(callout.screenX).toBe(0.5);
      expect(callout.screenY).toBe(0.4);
      expect(callout.targetRing).toBe(true);
    });

    it('applies focus and connectLines to matching players', () => {
      const players: TacticalSceneLike['players'] = [
        { id: 'p1', x: 10, y: 20 },
        { id: 'p2', x: 30, y: 40 },
      ];
      const patched = applyPlayerPatches(
        players,
        new Set(['p1']),
        new Map([['p1', ['p2']]]),
      );
      expect(Array.isArray(patched)).toBe(true);
      if (Array.isArray(patched)) {
        expect(patched[0].focus).toEqual({ enabled: true });
        expect(patched[0].connectLines).toHaveLength(1);
        expect(patched[1].focus).toBeUndefined();
      }
    });
  });
});
