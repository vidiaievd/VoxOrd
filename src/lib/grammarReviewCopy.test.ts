const mockSnapshots = new Map<string, unknown>();
jest.mock('./swrCache', () => ({
  readCacheSnapshot: async (key: string) => mockSnapshots.get(key) ?? null,
  writeCacheSnapshot: async (key: string, value: unknown) => {
    mockSnapshots.set(key, value);
  },
}));
jest.mock('../api/grammarReview', () => ({ getGrammarRuleReview: jest.fn() }));

import { ApiError } from '../api/client';
import { getGrammarRuleReview } from '../api/grammarReview';
import { authStore } from '../store/authStore';
import { getGrammarRuleReviewOrCopy } from './grammarReviewCopy';

const mockGet = getGrammarRuleReview as jest.Mock;
const review = { grammarRuleId: 'r1', reviewPool: ['e1', 'e2'], masteryPercent: 40 };

beforeEach(() => {
  mockSnapshots.clear();
  mockGet.mockReset();
  authStore.setSignedIn({ id: 'user-1', email: 'a@b.c', roles: ['student'] });
});

describe('getGrammarRuleReviewOrCopy (1.8-169)', () => {
  it('keeps what the server built, per learner and rule', async () => {
    mockGet.mockResolvedValue(review);
    await expect(getGrammarRuleReviewOrCopy('r1')).resolves.toEqual({ review, fromCopy: false });
    expect(mockSnapshots.get('grammar-review:user-1:r1')).toEqual(review);
  });

  it('out of reach — answers with the kept copy', async () => {
    mockSnapshots.set('grammar-review:user-1:r1', review);
    mockGet.mockRejectedValue(new ApiError({ message: 'x', status: null, code: 'NETWORK_ERROR' }));
    await expect(getGrammarRuleReviewOrCopy('r1')).resolves.toEqual({ review, fromCopy: true });
  });

  it('out of reach with no copy, or a refusal — the error stands', async () => {
    mockGet.mockRejectedValue(new ApiError({ message: 'x', status: null, code: 'NETWORK_ERROR' }));
    await expect(getGrammarRuleReviewOrCopy('r1')).rejects.toBeInstanceOf(ApiError);
    mockSnapshots.set('grammar-review:user-1:r1', review);
    mockGet.mockRejectedValue(new ApiError({ message: 'x', status: 404 }));
    await expect(getGrammarRuleReviewOrCopy('r1')).rejects.toBeInstanceOf(ApiError);
  });
});
