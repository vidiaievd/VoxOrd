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

import { useOnboardingGate, type OnboardingGate } from './useOnboardingGate';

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
});
