import { describe, expect, it } from 'vitest';
import type { SelectedObject } from '../session-ui-state';
import {
  CLEARED_SELECTION,
  selectObjectsTransition,
  selectObjectTransition,
} from '../session-ui-transitions';

const player: SelectedObject = { id: 'p1', kind: 'player' };
const arrow: SelectedObject = { id: 'a1', kind: 'arrow' };

describe('selectObjectTransition', () => {
  it('null でマーカーオプションタブごと選択を解除する', () => {
    const patch = selectObjectTransition(
      { selectedObjects: [player] },
      null,
      false,
    );
    expect(patch).toEqual(CLEARED_SELECTION);
  });

  it('単一選択は対象のみを選択し ObjectOptions を開く', () => {
    const patch = selectObjectTransition(
      { selectedObjects: [player] },
      arrow,
      false,
    );
    expect(patch).toEqual({
      selectedObjects: [arrow],
      isObjectOptionsOpen: true,
    });
  });

  it('複数選択モードでは未選択なら追加し、選択済みなら除外する', () => {
    const added = selectObjectTransition(
      { selectedObjects: [player] },
      arrow,
      true,
    );
    expect(added.selectedObjects).toEqual([player, arrow]);
    const removed = selectObjectTransition(
      { selectedObjects: [player, arrow] },
      player,
      true,
    );
    expect(removed.selectedObjects).toEqual([arrow]);
  });
});

describe('selectObjectsTransition', () => {
  it('空配列の単一選択は選択を解除する', () => {
    const patch = selectObjectsTransition(
      { selectedObjects: [player] },
      [],
      false,
    );
    expect(patch).toEqual(CLEARED_SELECTION);
  });

  it('選手1件の単一選択は視野角タブを開き ObjectOptions を開く', () => {
    const patch = selectObjectsTransition(
      { selectedObjects: [] },
      [player],
      false,
    );
    expect(patch.selectedObjects).toEqual([player]);
    expect(patch.activeMarkerOptionTab).toBe('vision');
    expect(patch.isObjectOptionsOpen).toBe(true);
  });

  it('矢印1件の単一選択はマーカーオプションタブを null にする', () => {
    const patch = selectObjectsTransition(
      { selectedObjects: [] },
      [arrow],
      false,
    );
    expect(patch.activeMarkerOptionTab).toBeNull();
  });

  it('複数選択モードでは既存と重複しないものだけを追加する', () => {
    const patch = selectObjectsTransition(
      { selectedObjects: [player] },
      [player, arrow],
      true,
    );
    expect(patch.selectedObjects).toEqual([player, arrow]);
  });
});
