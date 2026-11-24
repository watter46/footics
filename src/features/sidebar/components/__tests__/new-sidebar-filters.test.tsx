import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EventTypeCount } from '@/services/pass-receiver';
import { EventTypeFilter } from '../event-type-filter';
import { KeywordSearchFilter } from '../keyword-search-filter';
import { TimeRangeFilter } from '../time-range-filter';

describe('EventTypeFilter', () => {
  const sampleCounts: EventTypeCount[] = [
    { typeName: 'Pass', count: 420 },
    { typeName: 'Tackle', count: 35 },
    { typeName: 'Interception', count: 20 },
  ];

  it('0件のときは何も描画しない', () => {
    const { container } = render(
      <EventTypeFilter
        eventTypeCounts={[]}
        selectedEventTypes={new Set()}
        onToggle={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('チップクリックで onToggle、Clear クリックで onClear を呼ぶ', () => {
    const onToggle = vi.fn();
    const onClear = vi.fn();

    render(
      <EventTypeFilter
        eventTypeCounts={sampleCounts}
        selectedEventTypes={new Set(['Pass'])}
        onToggle={onToggle}
        onClear={onClear}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Pass/i }));
    expect(onToggle).toHaveBeenCalledWith('Pass');

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('10種渡すと初期8種のみ表示し、Show all (10) クリックで全10種表示する', () => {
    const tenCounts: EventTypeCount[] = Array.from({ length: 10 }, (_, i) => ({
      typeName: `Type${i + 1}`,
      count: 100 - i,
    }));

    render(
      <EventTypeFilter
        eventTypeCounts={tenCounts}
        selectedEventTypes={new Set()}
        onToggle={vi.fn()}
        onClear={vi.fn()}
      />,
    );

    expect(screen.getByText('Type8')).toBeInTheDocument();
    expect(screen.queryByText('Type9')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show all (10)' }));

    expect(screen.getByText('Type9')).toBeInTheDocument();
    expect(screen.getByText('Type10')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Show less' }),
    ).toBeInTheDocument();
  });
});

describe('TimeRangeFilter', () => {
  it('1H クリックで onPeriodChange(1) を呼ぶ', () => {
    const onPeriodChange = vi.fn();
    render(
      <TimeRangeFilter
        periodFilter="all"
        minuteRange={{ min: null, max: null }}
        onPeriodChange={onPeriodChange}
        onMinuteRangeChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: '1H' }));
    expect(onPeriodChange).toHaveBeenCalledWith(1);
  });

  it('Min 入力 45 で { min: 45, max: null }、空文字で { min: null, max: null } を渡す', () => {
    const onMinuteRangeChange = vi.fn();
    const { rerender } = render(
      <TimeRangeFilter
        periodFilter="all"
        minuteRange={{ min: null, max: null }}
        onPeriodChange={vi.fn()}
        onMinuteRangeChange={onMinuteRangeChange}
      />,
    );

    const minInput = screen.getByLabelText('Min minute');
    fireEvent.change(minInput, { target: { value: '45' } });
    expect(onMinuteRangeChange).toHaveBeenCalledWith({ min: 45, max: null });

    rerender(
      <TimeRangeFilter
        periodFilter="all"
        minuteRange={{ min: 45, max: null }}
        onPeriodChange={vi.fn()}
        onMinuteRangeChange={onMinuteRangeChange}
      />,
    );

    fireEvent.change(minInput, { target: { value: '' } });
    expect(onMinuteRangeChange).toHaveBeenLastCalledWith({
      min: null,
      max: null,
    });
  });
});

describe('KeywordSearchFilter', () => {
  it('入力で onChange("build up")、クリアボタンクリックで onChange("") を呼ぶ', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <KeywordSearchFilter value="" onChange={onChange} />,
    );

    const input = screen.getByLabelText('Search memos');
    fireEvent.change(input, { target: { value: 'build up' } });
    expect(onChange).toHaveBeenCalledWith('build up');

    rerender(<KeywordSearchFilter value="build up" onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Clear search'));
    expect(onChange).toHaveBeenLastCalledWith('');
  });
});
