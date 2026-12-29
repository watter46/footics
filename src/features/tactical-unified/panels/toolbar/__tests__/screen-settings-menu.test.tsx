import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createDocumentStore } from '@/features/tactical-unified/stores/document-store';
import { createPlaybackStore } from '@/features/tactical-unified/stores/playback-store';
import { createSessionStore } from '@/features/tactical-unified/stores/session-store';
import {
  createDefaultTacticalProject,
  TacticalStoreProvider,
} from '@/features/tactical-unified/stores/tactical-store-provider';
import { createXBoundaryBox } from '@/lib/types/tactical/pitch-config';
import { ScreenSettingsMenu } from '../screen-settings-menu';

function renderScreenSettingsMenu() {
  const project = createDefaultTacticalProject();
  const p0 = project.phases[0]!;
  const documentStore = createDocumentStore(project);
  const stores = {
    documentStore,
    sessionStore: createSessionStore({
      activePhaseId: p0.id,
      activeSlideId: p0.slides[0]?.id ?? '',
    }),
    playbackStore: createPlaybackStore(),
  };
  return {
    stores,
    ...render(
      <TacticalStoreProvider stores={stores}>
        <ScreenSettingsMenu />
      </TacticalStoreProvider>,
    ),
  };
}

describe('ScreenSettingsMenu', () => {
  it('shows 4:5 initially and toggles boundary box visibility to OFF and back', () => {
    const { stores } = renderScreenSettingsMenu();

    const trigger = screen.getByRole('button', { name: 'Screen設定' });
    expect(trigger.textContent).toContain('4:5');

    fireEvent.click(trigger);

    const toggle = screen.getByRole('switch', { name: '境界線表示' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(toggle);
    const offBox =
      stores.documentStore.getState().project.phases[0]?.boundaryBox;
    expect(offBox?.enabled).toBe(false);
    expect(offBox?.visible).toBe(false);
    expect(trigger.textContent).toContain('OFF');

    fireEvent.click(toggle);
    const onBox =
      stores.documentStore.getState().project.phases[0]?.boundaryBox;
    expect(onBox?.enabled).toBe(true);
    expect(onBox?.visible).toBe(true);
    expect(trigger.textContent).toContain('4:5');
  });

  it('applies 16:9, 9:16, 1:1, and 4:5 boundary box presets', () => {
    const { stores } = renderScreenSettingsMenu();

    const trigger = screen.getByRole('button', { name: 'Screen設定' });
    fireEvent.click(trigger);

    for (const ratio of ['16:9', '9:16', '1:1', '4:5'] as const) {
      fireEvent.click(screen.getByRole('button', { name: ratio }));
      const box =
        stores.documentStore.getState().project.phases[0]?.boundaryBox;
      expect(box).toEqual({
        ...createXBoundaryBox(ratio),
        enabled: true,
        visible: true,
      });
      expect(trigger.textContent).toContain(ratio);
    }
  });

  it('switches screen background between dark and cinematic', () => {
    const { stores } = renderScreenSettingsMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Screen設定' }));

    fireEvent.click(screen.getByRole('button', { name: '単色ダーク' }));
    expect(stores.documentStore.getState().project.screenBackground?.type).toBe(
      'dark',
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'ダークシネマティック' }),
    );
    expect(stores.documentStore.getState().project.screenBackground?.type).toBe(
      'cinematic',
    );
  });
});
