import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ACCESS_RETRY_MS, resetSpentWordChecks, useWordCheckAccess, type WordChecks } from './useWordCheckAccess';

const mockAccess = jest.fn();
jest.mock('../api/wordChecks', () => ({ fetchWordCheckAccess: () => mockAccess() }));
let mockUser = 'u1';
jest.mock('./useAuth', () => ({ useAuth: () => ({ status: 'signedIn', user: { id: mockUser } }) }));
let mockNet = 'online';
jest.mock('./useConnectivity', () => ({ useConnectivity: () => mockNet }));
let mockExperiments = {};
jest.mock('./useSettings', () => ({ useSettings: () => ({ experiments: mockExperiments }) }));

let checks!: WordChecks;
let tree: renderer.ReactTestRenderer;
function Probe() {
  checks = useWordCheckAccess();
  return null;
}
const mount = () => act(async () => void (tree = renderer.create(<Probe />)));
const YES = { available: true, periodEnd: null, languages: ['nb'] };

describe('useWordCheckAccess', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetSpentWordChecks();
    mockUser = 'u1';
    mockNet = 'online';
    mockExperiments = {};
    mockAccess.mockResolvedValue(YES);
  });
  afterEach(() => {
    act(() => tree.unmount());
    jest.useRealTimers();
  });

  it('offers a microphone for the languages that are heard', async () => {
    await mount();
    expect(checks.offeredFor('no')).toBe(true);
    expect(checks.offeredFor('nb')).toBe(true);
    expect(checks.offeredFor('en')).toBe(false);
    expect(checks.offeredFor(null)).toBe(false);
  });

  it('asks nothing with the switch off or no network', async () => {
    mockExperiments = { cardPronunciation: false };
    await mount();
    expect(checks.offeredFor('no')).toBe(false);
    act(() => tree.unmount());
    mockExperiments = {};
    mockNet = 'offline';
    await mount();
    expect(checks.offeredFor('no')).toBe(false);
    expect(mockAccess).not.toHaveBeenCalled();
  });

  it('lets the pronunciation mode check with the cards\' switch off', async () => {
    mockExperiments = { cardPronunciation: false };
    function Mode() {
      checks = useWordCheckAccess({ experiment: false });
      return null;
    }
    await act(async () => void (tree = renderer.create(<Mode />)));
    expect(checks.offeredFor('no')).toBe(true);
  });

  it('hides it when the server says no', async () => {
    mockAccess.mockResolvedValue({ available: false, periodEnd: null, languages: [] });
    await mount();
    expect(checks.offeredFor('no')).toBe(false);
  });

  it('asks again later when it was not known', async () => {
    jest.useFakeTimers();
    mockAccess.mockRejectedValueOnce(new Error('503'));
    await mount();
    expect(checks.offeredFor('no')).toBe(false);
    await act(async () => void jest.advanceTimersByTime(ACCESS_RETRY_MS));
    expect(checks.offeredFor('no')).toBe(true);
  });

  it('hides it until the credits renew, in the next sitting too, and for that learner only', async () => {
    await mount();
    act(() => checks.markSpent(new Date(Date.now() + 60_000).toISOString()));
    expect(checks.offeredFor('no')).toBe(false);
    act(() => tree.unmount());
    await mount();
    expect(checks.offeredFor('no')).toBe(false);
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    expect(checks.offeredFor('no')).toBe(true);
    now.mockRestore();
    act(() => tree.unmount());
    mockUser = 'u2';
    await mount();
    expect(checks.offeredFor('no')).toBe(true);
  });
});
