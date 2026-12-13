import React from 'react';
import renderer, { act, type ReactTestRenderer } from 'react-test-renderer';

const mockFlushed = new Set<(queue: string) => void>();
const mockOutbox = { pendingCount: 0, listeners: new Set<() => void>() };

jest.mock('../services/sessionSync', () => ({
  EXERCISE_ATTEMPTS_QUEUE: 'exercise attempts',
  sessionSync: {
    onQueueFlushed: (l: (queue: string) => void) => {
      mockFlushed.add(l);
      return () => mockFlushed.delete(l);
    },
  },
}));
jest.mock('../store/exerciseOutboxStore', () => ({
  exerciseOutboxStore: {
    get pendingCount() {
      return mockOutbox.pendingCount;
    },
    subscribe: (l: () => void) => {
      mockOutbox.listeners.add(l);
      return () => mockOutbox.listeners.delete(l);
    },
  },
}));

import { useRefreshOnSync } from './useRefreshOnSync';

function Probe({ refresh, stale }: { refresh: () => void; stale: boolean }) {
  useRefreshOnSync(refresh, stale);
  return null;
}

const queueChanged = (pending: number) => {
  mockOutbox.pendingCount = pending;
  mockOutbox.listeners.forEach(l => l());
};
const flushed = (queue: string) => act(() => mockFlushed.forEach(l => l(queue)));
const render = (el: React.ReactElement): ReactTestRenderer => {
  let view: ReactTestRenderer | undefined;
  act(() => {
    view = renderer.create(el);
  });
  return view!;
};

describe('useRefreshOnSync (platform plan 91, 1.8-85)', () => {
  beforeEach(() => {
    mockOutbox.pendingCount = 2;
  });

  it('reads again once the queue delivered work done offline', () => {
    const refresh = jest.fn();
    render(<Probe refresh={refresh} stale={false} />);

    queueChanged(1);
    queueChanged(0);
    flushed('exercise attempts');

    expect(refresh).toHaveBeenCalledTimes(1);
    // Nothing more delivered: the next drain leaves a fresh screen alone.
    flushed('exercise attempts');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('reads again a saved copy once the sync is through, even with nothing queued', () => {
    const refresh = jest.fn();
    render(<Probe refresh={refresh} stale />);

    flushed('reviews');
    expect(refresh).not.toHaveBeenCalled();
    flushed('exercise attempts');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('leaves a fresh screen alone when nothing was delivered', () => {
    const refresh = jest.fn();
    render(<Probe refresh={refresh} stale={false} />);

    queueChanged(3);
    flushed('exercise attempts');

    expect(refresh).not.toHaveBeenCalled();
  });

  it('stops listening once unmounted', () => {
    const refresh = jest.fn();
    const before = { flushed: mockFlushed.size, queue: mockOutbox.listeners.size };
    const view = render(<Probe refresh={refresh} stale />);
    expect(mockFlushed.size).toBe(before.flushed + 1);
    act(() => view.unmount());

    expect(mockFlushed.size).toBe(before.flushed);
    expect(mockOutbox.listeners.size).toBe(before.queue);
    flushed('exercise attempts');
    expect(refresh).not.toHaveBeenCalled();
  });

  describe('one read at a time (1.8-89)', () => {
    /** A refresh that stays open until the test lets it land. */
    function heldRefresh() {
      const lands: Array<() => void> = [];
      const refresh = jest.fn(
        () =>
          new Promise<void>(resolve => {
            lands.push(resolve);
          }),
      );
      const land = async () => {
        await act(async () => {
          lands.shift()?.();
        });
      };
      return { refresh, land };
    }

    it('a stale screen read once, however many drains report while its read runs', async () => {
      const { refresh, land } = heldRefresh();
      render(<Probe refresh={refresh} stale />);

      flushed('exercise attempts');
      flushed('exercise attempts');
      flushed('exercise attempts');
      expect(refresh).toHaveBeenCalledTimes(1);

      await land();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('work delivered during a read gets one more read after it', async () => {
      const { refresh, land } = heldRefresh();
      render(<Probe refresh={refresh} stale />);

      flushed('exercise attempts');
      queueChanged(1);
      flushed('exercise attempts');
      queueChanged(0);
      flushed('exercise attempts');
      expect(refresh).toHaveBeenCalledTimes(1);

      await land();
      expect(refresh).toHaveBeenCalledTimes(2);
      await land();
      expect(refresh).toHaveBeenCalledTimes(2);
    });

    it('a failed read does not stop the next report', async () => {
      const refresh = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
      render(<Probe refresh={refresh} stale />);

      await act(async () => {
        mockFlushed.forEach(l => l('exercise attempts'));
      });
      await act(async () => {
        mockFlushed.forEach(l => l('exercise attempts'));
      });

      expect(refresh).toHaveBeenCalledTimes(2);
    });
  });
});
