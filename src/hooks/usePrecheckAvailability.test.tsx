import React from 'react';
import renderer, { act } from 'react-test-renderer';

/**
 * Who pays for «Check» decides whether it is drawn (platform plan 84; plan 91, 1a.5): a school
 * that switched it on, or — without a school — the learner's own plan.
 */

let mockLoader: (() => Promise<boolean>) | null = null;
let mockKey: string | null = null;
let mockData: boolean | null = null;
jest.mock('./useSwrResource', () => ({
  useSwrResource: (key: string | null, loader: () => Promise<boolean>) => {
    mockKey = key;
    mockLoader = loader;
    return { status: 'loaded', data: mockData, error: null, stale: false, refreshing: false, refresh: jest.fn() };
  },
}));

let mockOffline = false;
jest.mock('./useAuth', () => ({
  useAuth: () => ({ status: 'signedIn', user: { id: 'u1' }, offline: mockOffline }),
}));

let mockCourses: { enrollment: { containerId: string; schoolId: string | null } }[] = [];
jest.mock('./useMyCourses', () => ({ useMyCourses: () => ({ courses: mockCourses }) }));

const mockGetEntitlements = jest.fn();
jest.mock('../api/entitlements', () => ({ getEntitlements: (...a: unknown[]) => mockGetEntitlements(...a) }));
const mockGetSetting = jest.fn();
jest.mock('../api/precheck', () => ({ getPrecheckSetting: (...a: unknown[]) => mockGetSetting(...a) }));

import { usePrecheckAvailability } from './usePrecheckAvailability';

let seen = false;
function Probe() {
  seen = usePrecheckAvailability('course-1');
  return null;
}

async function render() {
  await act(async () => {
    renderer.create(<Probe />);
  });
}

const rights = (on: boolean) => ({ features: { 'ai.practice': { enabled: on, monthlyCredits: '150' } }, validUntil: '2099-01-01T00:00:00Z' });

beforeEach(() => {
  mockLoader = null;
  mockKey = null;
  mockData = null;
  mockOffline = false;
  mockGetEntitlements.mockReset();
  mockGetSetting.mockReset();
});

it('a learner on their own: the own plan decides', async () => {
  mockCourses = [{ enrollment: { containerId: 'course-1', schoolId: null } }];
  await render();
  expect(mockKey).toBe('precheck-avail:u1:self');
  mockGetEntitlements.mockResolvedValue(rights(true));
  expect(await mockLoader!()).toBe(true);
  expect(mockGetEntitlements).toHaveBeenCalledWith();
  expect(mockGetSetting).not.toHaveBeenCalled();
  mockGetEntitlements.mockResolvedValue(rights(false));
  expect(await mockLoader!()).toBe(false);
});

it('at a school: its setting and its plan, both', async () => {
  mockCourses = [{ enrollment: { containerId: 'course-1', schoolId: 's1' } }];
  await render();
  expect(mockKey).toBe('precheck-avail:u1:s1');
  mockGetEntitlements.mockResolvedValue(rights(true));
  mockGetSetting.mockResolvedValue({ enabled: false });
  expect(await mockLoader!()).toBe(false);
  mockGetSetting.mockResolvedValue({ enabled: true });
  expect(await mockLoader!()).toBe(true);
  expect(mockGetEntitlements).toHaveBeenCalledWith('s1');
});

it('nothing while the enrolment is not known, and nothing offline', async () => {
  mockCourses = [];
  await render();
  expect(mockKey).toBeNull();
  expect(seen).toBe(false);

  mockCourses = [{ enrollment: { containerId: 'course-1', schoolId: null } }];
  mockData = true;
  mockOffline = true;
  await render();
  expect(seen).toBe(false);
  mockOffline = false;
  await render();
  expect(seen).toBe(true);
});
