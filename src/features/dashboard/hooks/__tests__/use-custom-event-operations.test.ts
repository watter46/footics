import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMemoOverlayStore } from '@/features/memo-overlay';
import { deleteCustomEvent } from '@/lib/db';
import { eventKeys } from '@/lib/query-keys';
import type { EventRow } from '@/types';
import { useCustomEventOperations } from '../use-custom-event-operations';

vi.mock('@/lib/db', () => ({
  deleteCustomEvent: vi.fn(),
}));

function createTestWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, wrapper };
}

describe('useCustomEventOperations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useMemoOverlayStore.getState().reset('EVENT');
  });

  it('初期状態が正しくセットアップされていること', () => {
    const { wrapper } = createTestWrapper();
    const { result } = renderHook(() => useCustomEventOperations('match-1'), {
      wrapper,
    });

    expect(typeof result.current.handleRefreshCustomEvents).toBe('function');
    expect(typeof result.current.handleDeleteCustomEvent).toBe('function');
    expect(typeof result.current.handleEditCustomEvent).toBe('function');
  });

  it('handleRefreshCustomEvents を呼ぶと eventKeys.byMatch(matchId) が invalidate されること', () => {
    const { queryClient, wrapper } = createTestWrapper();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useCustomEventOperations('match-1'), {
      wrapper,
    });

    act(() => {
      result.current.handleRefreshCustomEvents();
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: eventKeys.byMatch('match-1'),
    });
  });

  it('handleDeleteCustomEvent で confirm がキャンセルの場合は削除処理と invalidate を行わないこと', async () => {
    window.confirm = vi.fn().mockReturnValue(false);
    const { queryClient, wrapper } = createTestWrapper();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useCustomEventOperations('match-1'), {
      wrapper,
    });

    await act(async () => {
      await result.current.handleDeleteCustomEvent('evt-1');
    });

    expect(deleteCustomEvent).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('handleDeleteCustomEvent で confirm が OK の場合は削除を実行し eventKeys.byMatch(matchId) を invalidate すること', async () => {
    window.confirm = vi.fn().mockReturnValue(true);
    vi.mocked(deleteCustomEvent).mockResolvedValue(undefined);
    const { queryClient, wrapper } = createTestWrapper();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useCustomEventOperations('match-1'), {
      wrapper,
    });

    await act(async () => {
      await result.current.handleDeleteCustomEvent('evt-1');
    });

    expect(deleteCustomEvent).toHaveBeenCalledWith('evt-1');
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: eventKeys.byMatch('match-1'),
    });
  });

  it('handleEditCustomEvent で渡されたイベント情報が useMemoOverlayStore にセットされること', () => {
    const { wrapper } = createTestWrapper();
    const { result } = renderHook(() => useCustomEventOperations('match-1'), {
      wrapper,
    });

    const dummyEvent: EventRow = {
      id: 12345,
      match_id: 'match-1',
      period: 1,
      minute: 23,
      second: 4,
      custom_label: 'Pressing / Counter',
      custom_memo: 'Nice tactical interception',
    } as unknown as EventRow;

    act(() => {
      result.current.handleEditCustomEvent(dummyEvent);
    });

    const state = useMemoOverlayStore.getState();
    expect(state.eventId).toBe('12345');
    expect(state.period).toBe(1);
    expect(state.timeStr).toBe('23:04');
    expect(state.selectedLabels).toEqual(['Pressing', 'Counter']);
    expect(state.memo).toBe('Nice tactical interception');
    expect(state.phase).toBe(2);
    expect(state.isModalOpen).toBe(true);
  });
});
