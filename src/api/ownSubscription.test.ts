import { isFreeOwnPlan, parseOwnSubscription, type OwnSubscription } from './ownSubscription';

describe('parseOwnSubscription', () => {
  it('reads a subscription', () => {
    expect(
      parseOwnSubscription({
        source: 'subscription',
        plan: { code: 'pro', name: 'Pro', version: 1 },
        subscription: {
          id: 'x',
          status: 'active',
          periodStart: '2026-10-01T00:00:00Z',
          periodEnd: '2026-12-01T00:00:00Z',
        },
        features: {},
      }),
    ).toEqual({
      source: 'subscription',
      planName: 'Pro',
      planCode: 'pro',
      status: 'active',
      endsAt: '2026-12-01T00:00:00Z',
    });
  });

  it('reads the free plan, and an open-ended subscription', () => {
    expect(
      parseOwnSubscription({
        source: 'free_plan',
        plan: { name: 'Free' },
        subscription: null,
      }),
    ).toEqual({
      source: 'free_plan',
      planName: 'Free',
      planCode: null,
      status: null,
      endsAt: null,
    });
    expect(
      parseOwnSubscription({
        source: 'subscription',
        plan: null,
        subscription: { status: 'trial', periodEnd: null },
      }),
    ).toEqual({
      source: 'subscription',
      planName: null,
      planCode: null,
      status: 'trial',
      endsAt: null,
    });
  });

  it('is null for anything else', () => {
    expect(parseOwnSubscription(null)).toBeNull();
    expect(parseOwnSubscription({ source: 'other' })).toBeNull();
    expect(parseOwnSubscription([])).toBeNull();
  });
});

// Platform plan 91, 1.8-67 (the web's 1.8-17): registration opens a subscription to `free_individual`.
describe('isFreeOwnPlan', () => {
  const sub = (over: Partial<OwnSubscription>): OwnSubscription => ({
    source: 'subscription',
    planName: 'Free',
    planCode: 'free_individual',
    status: 'active',
    endsAt: null,
    ...over,
  });

  it('is true with nothing assigned and on a subscription to a free plan', () => {
    expect(isFreeOwnPlan(sub({ source: 'free_plan', planCode: null, status: null }))).toBe(true);
    expect(isFreeOwnPlan(sub({}))).toBe(true);
  });

  it('is false on a paid plan, a trial, an unknown code and when nothing is known', () => {
    expect(isFreeOwnPlan(sub({ planCode: 'student_plus', planName: 'Plus' }))).toBe(false);
    expect(isFreeOwnPlan(sub({ status: 'trial' }))).toBe(false);
    expect(isFreeOwnPlan(sub({ planCode: null }))).toBe(false);
    expect(isFreeOwnPlan(null)).toBe(false);
    expect(isFreeOwnPlan(undefined)).toBe(false);
  });
});
