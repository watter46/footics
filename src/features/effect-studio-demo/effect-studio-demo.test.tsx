import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EffectStudioDemo } from './effect-studio-demo';

describe('EffectStudioDemo', () => {
  it('初期表示でエフェクト未付与オブジェクトはタイムライン行に表示されない', () => {
    render(<EffectStudioDemo />);

    const timeline = screen.getByRole('region', {
      name: 'タイムライン＆シークバー',
    });

    // 初期エフェクトの2件は表示される
    expect(
      within(timeline).getByText('味方 #6 (アンカー) / 波紋'),
    ).toBeInTheDocument();
    expect(within(timeline).getByText(/伸長/)).toBeInTheDocument();

    // エフェクト未付与オブジェクトはタイムライン行に表示されない
    expect(within(timeline).queryByText(/敵 #4/)).toBeNull();
    expect(within(timeline).queryByText(/ボール/)).toBeNull();
  });

  it('中央プレビューでオブジェクトを選択し、右インスペクターから「波紋」を追加するとタイムラインに行が追加される', () => {
    render(<EffectStudioDemo />);

    const main = screen.getByRole('main');
    const enemyBtn = within(main).getByRole('button', {
      name: /敵 #4/,
    });
    fireEvent.click(enemyBtn);

    const inspector = screen
      .getByText('エフェクト・インスペクター')
      .closest('aside') as HTMLElement;
    const addRippleBtn = within(inspector).getByRole('button', {
      name: /\+ 波紋/,
    });
    fireEvent.click(addRippleBtn);

    const timeline = screen.getByRole('region', {
      name: 'タイムライン＆シークバー',
    });
    expect(within(timeline).getByText(/敵 #4.*\/ 波紋/)).toBeInTheDocument();
  });

  it('同一オブジェクトに複数エフェクトを追加すると別行として並び、片方を削除すると該当行のみ消える', () => {
    render(<EffectStudioDemo />);

    const main = screen.getByRole('main');
    fireEvent.click(within(main).getByRole('button', { name: /敵 #4 \(CB\)/ }));

    const inspector = screen
      .getByText('エフェクト・インスペクター')
      .closest('aside') as HTMLElement;

    fireEvent.click(within(inspector).getByRole('button', { name: /\+ 波紋/ }));
    fireEvent.click(
      within(inspector).getByRole('button', { name: /\+ ハイライト/ }),
    );

    const timeline = screen.getByRole('region', {
      name: 'タイムライン＆シークバー',
    });
    expect(within(timeline).getAllByText(/敵 #4/)).toHaveLength(2);

    // ハイライト行の削除ボタンをクリック
    const deleteHighlightBtn = within(timeline).getByRole('button', {
      name: /敵 #4.*ハイライト を削除/,
    });
    fireEvent.click(deleteHighlightBtn);

    expect(within(timeline).getAllByText(/敵 #4/)).toHaveLength(1);
    expect(within(timeline).getByText(/敵 #4.*\/ 波紋/)).toBeInTheDocument();
  });

  it('タイムラインのズーム操作（「拡大」「縮小」「全体」）で timeline-visible-range の表示時間幅が切り替わる', () => {
    render(<EffectStudioDemo />);

    const rangeEl = screen.getByTestId('timeline-visible-range');
    const initialText = rangeEl.textContent;

    fireEvent.click(screen.getByRole('button', { name: '拡大' }));
    const zoomedInText = rangeEl.textContent;
    expect(zoomedInText).not.toBe(initialText);

    fireEvent.click(screen.getByRole('button', { name: '縮小' }));
    expect(rangeEl.textContent).toBe(initialText);

    fireEvent.click(screen.getByRole('button', { name: '拡大' }));
    fireEvent.click(screen.getByRole('button', { name: '全体' }));
    expect(rangeEl.textContent).toBe(initialText);
  });

  it('シーク位置がエフェクト区間内のときのみプレビューに data-effect-type 要素が描画され、区間外へシークすると非適用になる', () => {
    const { container } = render(<EffectStudioDemo />);

    // 初期時刻 0s はスライド1 (0..4s) のエフェクト区間内
    expect(
      container.querySelectorAll('[data-effect-type]').length,
    ).toBeGreaterThan(0);

    // スライド2以降 (例: 5s) へシークすると、スライド1のエフェクトは区間外となり非適用
    const seekBar = screen.getByRole('slider', { name: 'シークバー' });
    fireEvent.change(seekBar, { target: { value: '5' } });

    expect(container.querySelectorAll('[data-effect-type]')).toHaveLength(0);
  });

  it('コピー／ペースト／リセット操作および再生・シーク操作が正常に機能する', () => {
    render(<EffectStudioDemo />);

    const timeline = screen.getByRole('region', {
      name: 'タイムライン＆シークバー',
    });
    const inspector = screen
      .getByText('エフェクト・インスペクター')
      .closest('aside') as HTMLElement;

    // 初期エフェクト（味方 #6 (アンカー) / 波紋）の行を選択
    const rippleRow = within(timeline).getByText('味方 #6 (アンカー) / 波紋');
    fireEvent.click(rippleRow);

    // 点滅を ON にしてコピー
    const blinkCheckbox = within(inspector).getByRole('checkbox', {
      name: /点滅/,
    });
    expect(blinkCheckbox).not.toBeChecked();
    fireEvent.click(blinkCheckbox);
    expect(blinkCheckbox).toBeChecked();

    fireEvent.click(within(inspector).getByRole('button', { name: 'コピー' }));

    // 伸長エフェクトの行を選択してペースト
    const arrowRow = within(timeline).getByText(/伸長/);
    fireEvent.click(arrowRow);
    expect(
      within(inspector).getByRole('checkbox', { name: /点滅/ }),
    ).not.toBeChecked();

    fireEvent.click(
      within(inspector).getByRole('button', { name: 'ペースト' }),
    );
    expect(
      within(inspector).getByRole('checkbox', { name: /点滅/ }),
    ).toBeChecked();

    // リセットで点滅が OFF に戻る
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'リセット' }),
    );
    expect(
      within(inspector).getByRole('checkbox', { name: /点滅/ }),
    ).not.toBeChecked();

    // 再生ボタン押下・シーク操作後もタイムラインとインスペクターが維持される
    const playBtn = screen.getByRole('button', { name: /再生 \(Space\)/ });
    fireEvent.click(playBtn);
    expect(
      screen.getByRole('button', { name: /停止 \(Space\)/ }),
    ).toBeInTheDocument();

    const seekBar = screen.getByRole('slider', { name: 'シークバー' });
    fireEvent.change(seekBar, { target: { value: '2' } });
    expect(screen.getByText('タイムライン')).toBeInTheDocument();
    expect(screen.getByText('エフェクト・インスペクター')).toBeInTheDocument();
  });
});
