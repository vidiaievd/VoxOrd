import React from 'react';
import renderer, { act } from 'react-test-renderer';

const mockLoad = jest.fn();
jest.mock('../lib/courseReviewLoader', () => ({
  loadCourseReviewSets: (options: unknown) => mockLoad(options),
}));
jest.mock('../repositories/DeckRepository', () => ({
  deckRepository: { getAll: async () => [] },
}));
let mockTranslationLanguage = 'uk';
jest.mock('./useAccountPrefs', () => ({
  useTranslationLanguage: () => mockTranslationLanguage,
}));

import { useCourseReviewSets } from './useCourseReviewSets';

function Probe() {
  useCourseReviewSets();
  return null;
}

const overview = {
  sets: [],
  totalDue: 0,
  unresolvedCardIds: [],
  unresolvedListIds: [],
  unresolvedCountByList: {},
  reviewedToday: 0,
  dailyLimit: 0,
  fromReplica: false,
};

describe('useCourseReviewSets', () => {
  beforeEach(() => {
    mockLoad.mockReset();
    mockLoad.mockResolvedValue(overview);
  });

  it('asks for the due queue in the word-translation language, not the interface\'s (1.8-174)', async () => {
    mockTranslationLanguage = 'uk';
    let tree: renderer.ReactTestRenderer | undefined;
    await act(async () => {
      tree = renderer.create(<Probe />);
    });
    expect(mockLoad).toHaveBeenCalledWith(expect.objectContaining({ language: 'uk' }));

    mockTranslationLanguage = 'ru';
    await act(async () => {
      tree!.update(<Probe />);
    });
    expect(mockLoad).toHaveBeenLastCalledWith(expect.objectContaining({ language: 'ru' }));
    tree!.unmount();
  });
});
