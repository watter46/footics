import { describe, expect, it } from 'vitest';
import { applyTacticalCommand } from '@/lib/tactical/domain/project-reducer';
import {
  type DomainTacticalProject,
  DomainTacticalProjectSchema,
} from '@/lib/types/tactical/domain-hierarchy';

function createBaseProject(): DomainTacticalProject {
  return DomainTacticalProjectSchema.parse({
    id: 'proj-1',
    title: 'AI Direction Test',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    homeColor: { primary: '#ef4444' },
    awayColor: { primary: '#3b82f6' },
    phases: [
      {
        id: 'phase-1',
        name: 'Phase 1',
        boundaryBox: { x: 0, y: 0, width: 100, height: 100 },
        slides: [
          {
            id: 'slide-1',
            index: 0,
            players: [],
            ball: {
              x: 50,
              y: 50,
              visible: true,
            },
          },
        ],
      },
      {
        id: 'phase-2',
        name: 'Phase 2',
        boundaryBox: { x: 0, y: 0, width: 100, height: 100 },
        aiDirection: '既存フェーズ2の演出',
        slides: [
          {
            id: 'slide-2',
            index: 0,
            players: [],
            ball: {
              x: 50,
              y: 50,
              visible: true,
            },
          },
        ],
      },
    ],
  });
}

describe('SET_PHASE_AI_DIRECTION', () => {
  it('sets aiDirection on target phase without mutating other phases', () => {
    const project = createBaseProject();
    const next = applyTacticalCommand(project, {
      type: 'SET_PHASE_AI_DIRECTION',
      phaseId: 'phase-1',
      aiDirection: 'スライド1で4-4-2ブロックを強調\n',
    });

    expect(next.phases[0]?.aiDirection).toBe(
      'スライド1で4-4-2ブロックを強調\n',
    );
    expect(next.phases[1]).toBe(project.phases[1]);
    expect(next.phases[0]?.slides).toBe(project.phases[0]?.slides);
    expect(next.updatedAt).not.toBe(project.updatedAt);
    expect(DomainTacticalProjectSchema.safeParse(next).success).toBe(true);
  });

  it('clears aiDirection to undefined when input is whitespace only', () => {
    const project = createBaseProject();
    const next = applyTacticalCommand(project, {
      type: 'SET_PHASE_AI_DIRECTION',
      phaseId: 'phase-2',
      aiDirection: '   \n  ',
    });

    expect(next.phases[1]?.aiDirection).toBeUndefined();
    expect(next.updatedAt).not.toBe(project.updatedAt);
  });

  it('truncates aiDirection to 4000 characters', () => {
    const project = createBaseProject();
    const longText = 'あ'.repeat(4500);
    const next = applyTacticalCommand(project, {
      type: 'SET_PHASE_AI_DIRECTION',
      phaseId: 'phase-1',
      aiDirection: longText,
    });

    expect(next.phases[0]?.aiDirection).toHaveLength(4000);
  });

  it('returns the original project reference when phaseId does not exist', () => {
    const project = createBaseProject();
    const next = applyTacticalCommand(project, {
      type: 'SET_PHASE_AI_DIRECTION',
      phaseId: 'non-existent',
      aiDirection: 'test',
    });

    expect(next).toBe(project);
  });
});
