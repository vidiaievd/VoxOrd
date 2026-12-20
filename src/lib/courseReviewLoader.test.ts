const mockGetDueCards = jest.fn();
const mockPadding = jest.fn(async (..._args: unknown[]) => [] as unknown[]);
jest.mock('../api/srs', () => ({ getDueCards: () => mockGetDueCards() }));

const mockDueQueue = jest.fn();
jest.mock('../services/vocabularyReplica', () => ({
  ...jest.requireActual('../services/vocabularyReplica'),
  vocabularyReplica: { dueQueue: () => mockDueQueue() },
}));

jest.mock('../repositories/CourseReviewRepository', () => ({
  courseReviewRepository: {
    getLinkedWords: async () => [
      { wordId: 5, deckId: 1, platformItemId: 'item-a', deckListId: 'l1', deckLanguage: 'nb' },
      { wordId: 6, deckId: 1, platformItemId: 'item-b', deckListId: 'l1', deckLanguage: 'nb' },
      { wordId: 7, deckId: 2, platformItemId: 'item-c', deckListId: 'l2', deckLanguage: 'nb' },
    ],
    getPaddingCandidates: (...args: unknown[]) => mockPadding(...args),
  },
}));
jest.mock('../repositories/SrsReplicaRepository', () => ({ srsReplicaRepository: {} }));

import { ApiError } from '../api/client';
import { loadCourseReviewSets } from './courseReviewLoader';

const dueCard = (id: string, contentId: string, front: unknown) => ({
  id,
  userId: 'user-1',
  contentType: 'VOCABULARY_WORD',
  contentId,
  state: 'REVIEW',
  front,
  predicted: [],
});

beforeEach(() => {
  mockPadding.mockClear();
  mockGetDueCards.mockReset();
  mockDueQueue.mockReset();
});

describe('loadCourseReviewSets', () => {
  it('reviews from the server queue when it answers', async () => {
    mockGetDueCards.mockResolvedValue({
      cards: [dueCard('c1', 'item-a', { word: 'hus', listId: 'l1' })],
      reviewedToday: 2,
      dailyLimit: 200,
    });

    const overview = await loadCourseReviewSets({ language: 'ru' });

    expect(overview.fromReplica).toBe(false);
    expect(overview.totalDue).toBe(1);
    expect(mockDueQueue).not.toHaveBeenCalled();
  });

  it('reviews from the phone copy when the server is out of reach', async () => {
    mockGetDueCards.mockRejectedValue(
      new ApiError({ message: 'offline', status: null, code: 'NETWORK_ERROR' }),
    );
    mockDueQueue.mockResolvedValue({
      cards: [dueCard('c1', 'item-a', null), dueCard('c2', 'item-b', null)],
      reviewedToday: 5,
      dailyLimit: 200,
    });

    const overview = await loadCourseReviewSets({ language: 'ru' });

    expect(overview).toMatchObject({ fromReplica: true, totalDue: 2, reviewedToday: 5 });
    expect(overview.set?.due.map(w => w.cardId)).toEqual(['c1', 'c2']);
  });

  it('builds one session over words of several decks and pads it from their decks (1.8-162, А)', async () => {
    mockGetDueCards.mockResolvedValue({
      cards: [
        dueCard('c3', 'item-c', { word: 'bil', listId: 'l2' }),
        dueCard('c1', 'item-a', { word: 'hus', listId: 'l1' }),
      ],
      reviewedToday: 0,
      dailyLimit: 200,
    });
    mockPadding.mockResolvedValueOnce([
      { wordId: 6, deckId: 1 },
      { wordId: 9, deckId: 2 },
    ]);

    const overview = await loadCourseReviewSets({ language: 'uk' });

    expect(overview.set?.due.map(w => [w.cardId, w.deckId])).toEqual([
      ['c3', 2],
      ['c1', 1],
    ]);
    expect(mockPadding).toHaveBeenCalledWith([2, 1], [7, 5], 4);
    expect(overview.set?.wordIds).toEqual([7, 5, 6, 9]);
    expect(overview.totalDue).toBe(2);
  });

  it('has no session when nothing drillable is due', async () => {
    mockGetDueCards.mockResolvedValue({ cards: [], reviewedToday: 0, dailyLimit: 200 });
    const overview = await loadCourseReviewSets({ language: 'ru' });
    expect(overview.set).toBeNull();
    expect(overview.totalDue).toBe(0);
  });

  it('keeps the network failure when no copy was ever taken', async () => {
    const offline = new ApiError({ message: 'offline', status: null, code: 'NETWORK_ERROR' });
    mockGetDueCards.mockRejectedValue(offline);
    mockDueQueue.mockResolvedValue(null);

    await expect(loadCourseReviewSets({ language: 'ru' })).rejects.toBe(offline);
  });

  it('lets a refusal from the server stand', async () => {
    const refused = new ApiError({ message: 'forbidden', status: 403 });
    mockGetDueCards.mockRejectedValue(refused);

    await expect(loadCourseReviewSets({ language: 'ru' })).rejects.toBe(refused);
    expect(mockDueQueue).not.toHaveBeenCalled();
  });
});
