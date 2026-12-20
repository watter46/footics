import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createDocumentStore } from '@/features/tactical-unified/stores/document-store';
import { selectDomainActiveSlide } from '@/features/tactical-unified/stores/domain-selectors';
import { createPlaybackStore } from '@/features/tactical-unified/stores/playback-store';
import { createSessionStore } from '@/features/tactical-unified/stores/session-store';
import {
  createDefaultTacticalProject,
  TacticalStoreProvider,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import { FormationPanel } from '../formation-panel';

function createBulkStyleTestStores() {
  const project = createDefaultTacticalProject();
  const p0 = project.phases[0]!;
  const s0 = p0.slides[0]!;
  const s1 = {
    ...structuredClone(s0),
    id: `${s0.id}-slide-2`,
    name: 'Slide 2',
  };
  const projectWithTwoSlides = {
    ...project,
    phases: [
      {
        ...p0,
        slides: [s0, s1],
      },
      ...project.phases.slice(1),
    ],
  };

  return {
    phaseId: p0.id,
    slideId: s0.id,
    secondSlideId: s1.id,
    stores: {
      documentStore: createDocumentStore(projectWithTwoSlides),
      sessionStore: createSessionStore({
        activePhaseId: p0.id,
        activeSlideId: s0.id,
      }),
      playbackStore: createPlaybackStore(),
    },
  };
}

describe('FormationPanel bulk color & border style', () => {
  it('case 1: toggles Home transparentBackground via Color accordion and restores on color select', () => {
    const { stores, phaseId, slideId } = createBulkStyleTestStores();
    render(
      <TacticalStoreProvider stores={stores}>
        <FormationPanel />
      </TacticalStoreProvider>,
    );

    const colorToggle = screen.getByRole('button', { name: /^Color$/i });
    fireEvent.click(colorToggle);

    const noneBtn = screen.getByRole('button', {
      name: /Home カラー無し/i,
    });
    fireEvent.click(noneBtn);

    let activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    const homePlayersAfterNone = activeSlide?.players.filter(
      (p) => p.team === 'home',
    );
    const awayPlayersAfterNone = activeSlide?.players.filter(
      (p) => p.team === 'away',
    );
    expect(
      homePlayersAfterNone?.every(
        (p) => p.style.transparentBackground === true,
      ),
    ).toBe(true);
    expect(
      awayPlayersAfterNone?.every((p) => !p.style.transparentBackground),
    ).toBe(true);

    const homeGroup = screen.getByRole('group', { name: 'Home Team Color' });
    expect(within(homeGroup).getByText('NONE')).toBeDefined();

    // Select a normal color (#22c55e) -> transparentBackground resets to false & color updates
    const greenSwatch = within(homeGroup).getByTitle('#22c55e');
    fireEvent.click(greenSwatch);

    activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    const homePlayersAfterColor = activeSlide?.players.filter(
      (p) => p.team === 'home',
    );
    expect(
      homePlayersAfterColor?.every(
        (p) =>
          p.style.transparentBackground === false &&
          p.style.color === '#22c55e',
      ),
    ).toBe(true);
  });

  it('case 2: updates border color and sets strokeWidth to 2 across Home / Away / Both modes', () => {
    const { stores, phaseId, slideId } = createBulkStyleTestStores();
    render(
      <TacticalStoreProvider stores={stores}>
        <FormationPanel />
      </TacticalStoreProvider>,
    );

    // Open Color first, then Border -> exclusive accordion switches to Border
    fireEvent.click(screen.getByRole('button', { name: /^Color$/i }));
    expect(
      screen.getByRole('group', { name: 'Home Team Color' }),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Border Color' }));
    expect(screen.queryByRole('group', { name: 'Home Team Color' })).toBeNull();

    // Home mode: set border to #eab308
    const homeBorderGroup = screen.getByRole('group', {
      name: 'Home Border Color',
    });
    fireEvent.click(within(homeBorderGroup).getByTitle('#eab308'));

    let activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    expect(
      activeSlide?.players
        .filter((p) => p.team === 'home')
        .every(
          (p) => p.style.strokeColor === '#eab308' && p.style.strokeWidth === 2,
        ),
    ).toBe(true);
    expect(
      activeSlide?.players
        .filter((p) => p.team === 'away')
        .every((p) => (p.style.strokeWidth ?? 0) === 0),
    ).toBe(true);

    // Away mode: set border to #06b6d4
    fireEvent.click(screen.getByRole('button', { name: /^AWAY\s*\(/i }));
    const awayBorderGroup = screen.getByRole('group', {
      name: 'Away Border Color',
    });
    fireEvent.click(within(awayBorderGroup).getByTitle('#06b6d4'));

    activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    expect(
      activeSlide?.players
        .filter((p) => p.team === 'away')
        .every(
          (p) => p.style.strokeColor === '#06b6d4' && p.style.strokeWidth === 2,
        ),
    ).toBe(true);

    // Both mode: update Home border to #f97316 and Away border to #a855f7
    fireEvent.click(screen.getByRole('button', { name: /^BOTH\s*\(/i }));
    const bothHomeGroup = screen.getByRole('group', {
      name: 'Home Border Color',
    });
    const bothAwayGroup = screen.getByRole('group', {
      name: 'Away Border Color',
    });
    fireEvent.click(within(bothHomeGroup).getByTitle('#f97316'));
    fireEvent.click(within(bothAwayGroup).getByTitle('#a855f7'));

    activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    expect(
      activeSlide?.players
        .filter((p) => p.team === 'home')
        .every(
          (p) => p.style.strokeColor === '#f97316' && p.style.strokeWidth === 2,
        ),
    ).toBe(true);
    expect(
      activeSlide?.players
        .filter((p) => p.team === 'away')
        .every(
          (p) => p.style.strokeColor === '#a855f7' && p.style.strokeWidth === 2,
        ),
    ).toBe(true);
  });

  it('case 3: resets strokeWidth to 0 when clicking border off button', () => {
    const { stores, phaseId, slideId } = createBulkStyleTestStores();
    render(
      <TacticalStoreProvider stores={stores}>
        <FormationPanel />
      </TacticalStoreProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Border Color' }));
    const homeBorderGroup = screen.getByRole('group', {
      name: 'Home Border Color',
    });
    fireEvent.click(within(homeBorderGroup).getByTitle('#ef4444'));

    let activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    expect(
      activeSlide?.players
        .filter((p) => p.team === 'home')
        .every((p) => p.style.strokeWidth === 2),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Home 枠線なし/i }));

    activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    expect(
      activeSlide?.players
        .filter((p) => p.team === 'home')
        .every((p) => p.style.strokeWidth === 0),
    ).toBe(true);
    expect(within(homeBorderGroup).getByText('NONE')).toBeDefined();
  });

  it('case 4: Apply to All Slides in Phase propagates border and transparentBackground per team', () => {
    const { stores, phaseId, secondSlideId } = createBulkStyleTestStores();
    render(
      <TacticalStoreProvider stores={stores}>
        <FormationPanel />
      </TacticalStoreProvider>,
    );

    // Switch to BOTH mode
    fireEvent.click(screen.getByRole('button', { name: /^BOTH\s*\(/i }));

    // Home: transparent background
    fireEvent.click(screen.getByRole('button', { name: /^Color$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Home カラー無し/i }));

    // Home: border #eab308 (width 2), Away: border stays OFF (width 0)
    fireEvent.click(screen.getByRole('button', { name: 'Border Color' }));
    const homeBorderGroup = screen.getByRole('group', {
      name: 'Home Border Color',
    });
    fireEvent.click(within(homeBorderGroup).getByTitle('#eab308'));

    // Click Apply to All Slides in Phase
    fireEvent.click(
      screen.getByRole('button', { name: /Apply to All Slides in Phase/i }),
    );

    const secondSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      secondSlideId,
    );
    expect(
      secondSlide?.players
        .filter((p) => p.team === 'home')
        .every(
          (p) =>
            p.style.transparentBackground === true &&
            p.style.strokeColor === '#eab308' &&
            p.style.strokeWidth === 2,
        ),
    ).toBe(true);
    expect(
      secondSlide?.players
        .filter((p) => p.team === 'away')
        .every(
          (p) =>
            p.style.transparentBackground === false &&
            p.style.strokeWidth === 0,
        ),
    ).toBe(true);
  });
});
