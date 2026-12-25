import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createDocumentStore } from '@/features/tactical-unified/stores/document-store';
import { createSessionStore } from '@/features/tactical-unified/stores/session-store';
import {
  createDefaultTacticalProject,
  TacticalStoreProvider,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import { clampToScreenNorm } from '@/lib/types/tactical/branded';
import type { DomainTacticalProject } from '@/lib/types/tactical/domain-hierarchy';
import { BallHud } from '../ball-hud';

function createProjectWithCurvedBall(): DomainTacticalProject {
  const base = createDefaultTacticalProject();
  const phase = base.phases[0];
  const slide = phase?.slides[0];
  if (!phase || !slide) {
    throw new Error('Default project must have at least one phase and slide');
  }
  return {
    ...base,
    phases: [
      {
        ...phase,
        slides: [
          {
            ...slide,
            ball: {
              ...slide.ball,
              trajectory: {
                type: 'custom',
                controlPoint: {
                  x: clampToScreenNorm(62),
                  y: clampToScreenNorm(35),
                },
                lofted: false,
              },
            },
          },
        ],
      },
    ],
  };
}

describe('BallHud', () => {
  it('toggles ball trajectory lofted flag while preserving existing controlPoint', () => {
    const initialProject = createProjectWithCurvedBall();
    const phaseId = initialProject.phases[0]?.id ?? '';
    const slideId = initialProject.phases[0]?.slides[0]?.id ?? '';

    const documentStore = createDocumentStore(initialProject);
    const sessionStore = createSessionStore({
      activePhaseId: phaseId,
      activeSlideId: slideId,
    });

    render(
      <TacticalStoreProvider stores={{ documentStore, sessionStore }}>
        <BallHud />
      </TacticalStoreProvider>,
    );

    const toggleButton = screen.getByRole('button', { name: '浮き球パス' });
    expect(toggleButton.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(toggleButton);

    const afterEnable =
      documentStore.getState().project.phases[0]?.slides[0]?.ball?.trajectory;
    expect(toggleButton.getAttribute('aria-pressed')).toBe('true');
    expect(afterEnable).toEqual({
      type: 'custom',
      controlPoint: { x: 62, y: 35 },
      lofted: true,
    });

    fireEvent.click(toggleButton);

    const afterDisable =
      documentStore.getState().project.phases[0]?.slides[0]?.ball?.trajectory;
    expect(toggleButton.getAttribute('aria-pressed')).toBe('false');
    expect(afterDisable).toEqual({
      type: 'custom',
      controlPoint: { x: 62, y: 35 },
      lofted: false,
    });
  });
});
