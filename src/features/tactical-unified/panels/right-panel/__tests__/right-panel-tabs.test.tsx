import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDocumentStore } from '@/features/tactical-unified/stores/document-store';
import { selectDomainActiveSlide } from '@/features/tactical-unified/stores/domain-selectors';
import { createPlaybackStore } from '@/features/tactical-unified/stores/playback-store';
import { createSessionStore } from '@/features/tactical-unified/stores/session-store';
import {
  createDefaultTacticalProject,
  TacticalStoreProvider,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import { FormationPanel } from '../formation-panel';
import { RightPanel } from '../right-panel';
import { SquadSubPanel } from '../squad-sub-panel';

function setupRightPanelStores() {
  const project = createDefaultTacticalProject();
  const p0 = project.phases[0]!;
  const s0 = p0.slides[0]!;
  const stores = {
    documentStore: createDocumentStore(project),
    sessionStore: createSessionStore({
      activePhaseId: p0.id,
      activeSlideId: s0.id,
    }),
    playbackStore: createPlaybackStore(),
  };
  return { stores, phaseId: p0.id, slideId: s0.id };
}

describe('RightPanel Tab & Sub-components Architecture', () => {
  beforeEach(() => {
    const mockCtx = new Proxy(
      {
        getImageData: () => ({ data: new Array(4) }),
        createImageData: () => [],
        getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        measureText: () => ({ width: 0 }),
        getLineDash: () => [],
        isPointInPath: () => true,
      } as Record<string, unknown>,
      {
        get: (target, prop: string) =>
          prop in target ? target[prop] : () => {},
      },
    );
    HTMLCanvasElement.prototype.getContext = (() =>
      mockCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  it('renders RightPanel collapsed by default and opens only Formation, Squad, Pitch tabs', () => {
    const { stores } = setupRightPanelStores();
    render(
      <TacticalStoreProvider stores={stores}>
        <RightPanel />
      </TacticalStoreProvider>,
    );

    // Initially collapsed: board tabs exist, camera/screen tabs do not
    expect(screen.getByRole('button', { name: /formation/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /squad/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /pitch/i })).toBeDefined();
    expect(screen.queryByRole('button', { name: /camera/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /screen/i })).toBeNull();
    expect(screen.queryByText('Formation Presets')).toBeNull();

    // Clicking formation rail button expands panel and shows content
    fireEvent.click(screen.getByRole('button', { name: /formation/i }));
    expect(screen.getByText('Formation Presets')).toBeDefined();
    expect(screen.queryByRole('radio', { name: /camera/i })).toBeNull();
    expect(screen.queryByRole('radio', { name: /screen/i })).toBeNull();

    // Switch to Squad tab
    fireEvent.click(screen.getByRole('radio', { name: /squad/i }));
    expect(screen.getByText('Squad & Bench')).toBeDefined();

    // Switch to Pitch tab
    fireEvent.click(screen.getByRole('radio', { name: /pitch/i }));
    expect(screen.queryByText('Squad & Bench')).toBeNull();

    // Collapse panel with collapse button
    fireEvent.click(screen.getByRole('button', { name: /collapse panel/i }));
    expect(screen.queryByText('Formation Presets')).toBeNull();
  });

  it('FormationPanel allows applying formation and changing team', () => {
    const { stores, phaseId, slideId } = setupRightPanelStores();
    render(
      <TacticalStoreProvider stores={stores}>
        <FormationPanel />
      </TacticalStoreProvider>,
    );

    expect(screen.getByText('Formation Presets')).toBeDefined();
    // Open More Formations accordion
    const moreBtn = screen.getByText(/More Formations/i);
    fireEvent.click(moreBtn);
    expect(screen.getByPlaceholderText('Search formations...')).toBeDefined();

    // Switch team to AWAY using text match
    const awayBtn = screen.getByText('AWAY').closest('button');
    expect(awayBtn).toBeDefined();
    if (awayBtn) fireEvent.click(awayBtn);

    // Apply a formation like 4-4-2
    const formation442 = screen.getAllByRole('button', { name: '4-4-2' })[0];
    fireEvent.click(formation442);

    const activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    const awayPitch = activeSlide?.players.filter(
      (p) => p.team === 'away' && p.area === 'pitch',
    );
    expect(awayPitch?.length).toBe(11);
  });

  it('SquadSubPanel renders bench player in tactical-bench-canvas sub-canvas', () => {
    const { stores, phaseId, slideId } = setupRightPanelStores();
    const playerId = 'bench-deploy-sub';
    const baseSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    )!;
    const templatePlayer = baseSlide.players[0]!;

    // Add custom bench player
    stores.documentStore.getState().dispatch({
      type: 'APPLY_SLIDE_COMMAND',
      phaseId,
      slideId,
      command: {
        type: 'ADD_PLAYER',
        player: {
          ...templatePlayer,
          id: playerId,
          team: 'home',
          name: 'Deploy Sub',
          shirtNo: '12',
          position: 'GK',
          area: 'bench',
          style: {
            ...templatePlayer.style,
            color: '#3b82f6',
            insideContent: 'number',
            bottomLabel: 'name',
            sizeScale: 1,
          },
        },
      },
    });

    const { container } = render(
      <TacticalStoreProvider stores={stores}>
        <SquadSubPanel />
      </TacticalStoreProvider>,
    );

    expect(screen.getByText('Squad & Bench')).toBeDefined();

    // Sub-canvas container exists
    const canvas = container.querySelector('#tactical-bench-canvas');
    expect(canvas).not.toBeNull();

    // Old bench DOM card Remove button does not exist
    expect(screen.queryByTitle('Remove')).toBeNull();

    // Player can be removed via store action
    stores.documentStore.getState().dispatch({
      type: 'APPLY_SLIDE_COMMAND',
      phaseId,
      slideId,
      command: {
        type: 'REMOVE_PLAYER',
        id: playerId,
      },
    });
    const activeSlide = selectDomainActiveSlide(
      stores.documentStore.getState().project,
      phaseId,
      slideId,
    );
    const removedPlayer = activeSlide?.players.find(
      (p) => p.name === 'Deploy Sub',
    );
    expect(removedPlayer).toBeUndefined();
  });
});
