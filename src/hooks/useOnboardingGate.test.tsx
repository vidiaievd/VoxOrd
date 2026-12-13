import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({
    getItem: async (k: string) => mockStorage.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mockStorage.set(k, v);
    },
    removeItem: async (k: string) => {
      mockStorage.delete(k);
    },
  }),
}));
const mockGetIntake = jest.fn();
jest.mock('../api/intake', () => ({ getMyIntake: () => mockGetIntake() }));

import { RESTORE_WINDOW_MS, useOnboardingGate, type OnboardingGate } from './useOnboardingGate';

const LEARNER = { id: 'u1', email: 'a@b.c', roles: ['student'] };
const EMPTY = { onboardingCompletedAt: null, displayName: '', languages: [] };

async function gateFor(user: typeof LEARNER | null, offline = false): Promise<OnboardingGate> {
  let seen!: OnboardingGate;
  function Probe() {
    seen = useOnboardingGate(user, offline);
    return null;
  }
  await act(async () => {
    ReactTestRenderer.create(<Probe />);
  });
  return seen;
}

describe('useOnboardingGate (plan 97, step 16)', () => {
  beforeEach(() => {
    mockStorage.clear();
    mockGetIntake.mockReset();
  });

  it('opens the questionnaire for a learner without onboardingCompletedAt', async () => {
    mockGetIntake.mockResolvedValue(EMPTY);
    expect((await gateFor(LEARNER)).status).toBe('needed');
  });

  it('lets a finished learner in and remembers it for offline starts', async () => {
    mockGetIntake.mockResolvedValue({ ...EMPTY, onboardingCompletedAt: '2026-12-03T10:00:00Z' });
    expect((await gateFor(LEARNER)).status).toBe('done');

    mockGetIntake.mockRejectedValue(new Error('offline'));
    expect((await gateFor(LEARNER, true)).status).toBe('done');
    expect(mockGetIntake).toHaveBeenCalledTimes(1);
  });

  it('never locks the app on an unreadable questionnaire, and asks again next time', async () => {
    mockGetIntake.mockRejectedValue(new Error('502'));
    expect((await gateFor(LEARNER)).status).toBe('done');
    mockGetIntake.mockResolvedValue(EMPTY);
    expect((await gateFor(LEARNER)).status).toBe('needed');
  });

  it('asks nobody but students', async () => {
    expect((await gateFor({ ...LEARNER, roles: ['tutor'] })).status).toBe('done');
    expect(mockGetIntake).not.toHaveBeenCalled();
  });

  describe('a cold start restored offline first (1.8-65)', () => {
    /** Renders the gate offline, then flips it online after `elapsed` ms of the clock. */
    async function startThenOnline(elapsed: number): Promise<{ before: OnboardingGate; after: OnboardingGate }> {
      let clock = 1_000_000;
      let seen!: OnboardingGate;
      function Probe({ offline }: { offline: boolean }) {
        seen = useOnboardingGate(LEARNER, offline, () => clock);
        return null;
      }
      let tree!: ReactTestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = ReactTestRenderer.create(<Probe offline />);
      });
      const before = seen;
      clock += elapsed;
      await act(async () => {
        tree.update(<Probe offline={false} />);
      });
      return { before, after: seen };
    }

    it('opens a questionnaire left half-way once the refresh gets through', async () => {
      mockGetIntake.mockResolvedValue(EMPTY);
      const { before, after } = await startThenOnline(1_500);
      expect(before.status).toBe('done');
      expect(after.status).toBe('needed');
      expect(mockGetIntake).toHaveBeenCalledTimes(1);
    });

    it('does not pull a learner busy in the app into it when the network comes back late', async () => {
      mockGetIntake.mockResolvedValue(EMPTY);
      const { after } = await startThenOnline(RESTORE_WINDOW_MS + 1);
      expect(after.status).toBe('done');
      expect(mockGetIntake).not.toHaveBeenCalled();
    });

    it('asks the server once, however often the connection flips', async () => {
      mockGetIntake.mockResolvedValue({ ...EMPTY, onboardingCompletedAt: '2026-12-03T10:00:00Z' });
      let seen!: OnboardingGate;
      function Probe({ offline }: { offline: boolean }) {
        seen = useOnboardingGate(LEARNER, offline, () => 0);
        return null;
      }
      let tree!: ReactTestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = ReactTestRenderer.create(<Probe offline={false} />);
      });
      for (const offline of [true, false, true, false]) {
        await act(async () => {
          tree.update(<Probe offline={offline} />);
        });
      }
      expect(seen.status).toBe('done');
      expect(mockGetIntake).toHaveBeenCalledTimes(1);
    });
  });
});
