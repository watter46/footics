import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EffectStudioDemo } from './effect-studio-demo';

describe('EffectStudioDemo', () => {
  it('左リスト・中央プレビューのクリックで選択状態が同期し、右インスペクターに反映される', () => {
    render(<EffectStudioDemo />);

    // 初期状態は未選択
    expect(
      screen.getByText(
        /左のリストまたは中央のプレビューからオブジェクトを選択してください/,
      ),
    ).toBeInTheDocument();

    // 左リストから味方選手1を選択
    const listPanel = screen.getByText('オブジェクト一覧').closest('aside');
    expect(listPanel).not.toBeNull();
    const allyBtn = within(listPanel as HTMLElement).getByRole('button', {
      name: /味方 #6/,
    });
    fireEvent.click(allyBtn);

    // 右インスペクターに選択オブジェクト名が表示される
    const inspector = screen
      .getByText('エフェクト・インスペクター')
      .closest('aside');
    expect(inspector).not.toBeNull();
    expect(
      within(inspector as HTMLElement).getByText(/味方 #6/),
    ).toBeInTheDocument();

    // 中央プレビューから敵選手1を選択（単一選択で切り替わる）
    const main = screen.getByRole('main');
    const enemyBtn = within(main).getByRole('button', { name: /敵 #9/ });
    fireEvent.click(enemyBtn);

    expect(
      within(inspector as HTMLElement).getByText(/敵 #9/),
    ).toBeInTheDocument();
  });

  it('右インスペクターの値変更が即座に反映され、左リストにエフェクトバッジが付く', () => {
    render(<EffectStudioDemo />);

    const listPanel = screen
      .getByText('オブジェクト一覧')
      .closest('aside') as HTMLElement;
    const allyBtn = within(listPanel).getByRole('button', { name: /味方 #6/ });
    fireEvent.click(allyBtn);

    // 最初は Effect バッジがない
    expect(within(allyBtn).queryByText('Effect')).toBeNull();

    // 右インスペクターで強調トグルを ON にする
    const inspector = screen
      .getByText('エフェクト・インスペクター')
      .closest('aside') as HTMLElement;
    const highlightBtn = within(inspector).getByRole('checkbox', {
      name: /強調/,
    });
    fireEvent.click(highlightBtn);

    // 左リストに Effect バッジが付く
    expect(within(allyBtn).getByText('Effect')).toBeInTheDocument();
  });

  it('「コピー」「ペースト」「リセット」が機能する', () => {
    render(<EffectStudioDemo />);

    const listPanel = screen
      .getByText('オブジェクト一覧')
      .closest('aside') as HTMLElement;
    const inspector = screen
      .getByText('エフェクト・インスペクター')
      .closest('aside') as HTMLElement;

    // 味方 #10 を選択して強調を ON にし、コピーする
    const allyBtn = within(listPanel).getByRole('button', { name: /味方 #6/ });
    fireEvent.click(allyBtn);
    fireEvent.click(within(inspector).getByRole('checkbox', { name: /強調/ }));
    expect(within(allyBtn).getByText('Effect')).toBeInTheDocument();

    fireEvent.click(within(inspector).getByRole('button', { name: 'コピー' }));

    // 敵 #9 を選択してペーストする
    const enemyBtn = within(listPanel).getByRole('button', { name: /敵 #9/ });
    fireEvent.click(enemyBtn);
    expect(within(enemyBtn).queryByText('Effect')).toBeNull();

    fireEvent.click(
      within(inspector).getByRole('button', { name: 'ペースト' }),
    );
    expect(within(enemyBtn).getByText('Effect')).toBeInTheDocument();

    // リセットで Effect バッジが消える
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'リセット' }),
    );
    expect(within(enemyBtn).queryByText('Effect')).toBeNull();
  });

  it('再生ボタン押下やシーク操作後も選択状態と左右パネルが維持される', () => {
    render(<EffectStudioDemo />);

    const listPanel = screen
      .getByText('オブジェクト一覧')
      .closest('aside') as HTMLElement;
    const inspector = screen
      .getByText('エフェクト・インスペクター')
      .closest('aside') as HTMLElement;

    // 味方 #10 を選択
    const allyBtn = within(listPanel).getByRole('button', { name: /味方 #6/ });
    fireEvent.click(allyBtn);
    expect(within(inspector).getByText(/味方 #6/)).toBeInTheDocument();

    // 再生ボタン押下
    const playBtn = screen.getByRole('button', { name: /再生 \(Space\)/ });
    fireEvent.click(playBtn);
    expect(
      screen.getByRole('button', { name: /停止 \(Space\)/ }),
    ).toBeInTheDocument();

    // シークバー操作
    const seekBar = screen.getByRole('slider', { name: 'シークバー' });
    fireEvent.change(seekBar, { target: { value: '3' } });

    // 左右パネルと選択状態が維持されている
    expect(screen.getByText('オブジェクト一覧')).toBeInTheDocument();
    expect(screen.getByText('エフェクト・インスペクター')).toBeInTheDocument();
    expect(within(inspector).getByText(/味方 #6/)).toBeInTheDocument();
  });
});
