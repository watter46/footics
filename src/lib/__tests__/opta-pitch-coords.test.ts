import { describe, expect, it } from 'vitest';
import {
  formatQualifierLabel,
  getOptaZoneBounds,
  OPTA_ZONE_LABELS,
  optaToPitchCoords,
} from '@/lib/opta-pitch-coords';
import { TargetedPassStrategy } from '@/registry/events/targeted-pass';
import type { EventRow } from '@/types';

describe('opta-pitch-coords', () => {
  it('OPTA_ZONE_LABELS has 20 zone labels', () => {
    expect(OPTA_ZONE_LABELS).toHaveLength(20);
    expect(OPTA_ZONE_LABELS[3]).toBe('AL');
    expect(OPTA_ZONE_LABELS[19]).toBe('AR');
  });

  it('optaToPitchCoords maps (0, 100) to top-left (0, 0)', () => {
    expect(optaToPitchCoords(0, 100, 100, 68, false)).toEqual({ x: 0, y: 0 });
  });

  it('optaToPitchCoords maps (100, 0) to bottom-right (100, 68)', () => {
    expect(optaToPitchCoords(100, 0, 100, 68, false)).toEqual({
      x: 100,
      y: 68,
    });
  });

  it('optaToPitchCoords flips attack direction when flipAttackDirection is true', () => {
    const point = optaToPitchCoords(80, 90, 100, 68, true);
    expect(point.x).toBeCloseTo(20, 5);
    expect(point.y).toBeCloseTo(61.2, 5);
  });

  it('getOptaZoneBounds(3) returns AL (attacking left) bounds', () => {
    expect(getOptaZoneBounds(3)).toEqual({
      xMin: 75,
      xMax: 100,
      yMin: 80,
      yMax: 100,
    });
  });

  it('getOptaZoneBounds(19) returns AR (attacking right) bounds', () => {
    expect(getOptaZoneBounds(19)).toEqual({
      xMin: 75,
      xMax: 100,
      yMin: 0,
      yMax: 20,
    });
  });

  it('formatQualifierLabel formats displayName with optional value', () => {
    expect(
      formatQualifierLabel({
        type: { displayName: 'PassEndX', value: 140 },
        value: '85.2',
      }),
    ).toBe('PassEndX: 85.2');
    expect(formatQualifierLabel({ type: { displayName: 'Longball' } })).toBe(
      'Longball',
    );
    expect(formatQualifierLabel(null)).toBeNull();
    expect(formatQualifierLabel({})).toBeNull();
  });

  it('TargetedPassStrategy.predicate matches zone 3 (AL) and rejects zone 19 (AR) for passEndX=85, passEndY=90', () => {
    const passEvent = {
      id: 1,
      match_id: 'm1',
      source: 'whoscored',
      event_type: 'Pass',
      type_value: 1,
      minute: 10,
      second: 0,
      period: 1,
      team_id: 1,
      player_id: 10,
      x: 50,
      y: 50,
      end_x: 85,
      end_y: 90,
      outcome: true,
      is_shot: false,
      is_goal: false,
      qualifiers: [
        { type: { displayName: 'PassEndX', value: 140 }, value: '85' },
        { type: { displayName: 'PassEndY', value: 141 }, value: '90' },
      ],
    } as unknown as EventRow;

    expect(TargetedPassStrategy.predicate(passEvent, { zone: [3] })).toBe(true);
    expect(TargetedPassStrategy.predicate(passEvent, { zone: [19] })).toBe(
      false,
    );
  });
});
