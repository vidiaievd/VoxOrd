import React from 'react';
import renderer, { act } from 'react-test-renderer';

let mockSplit: { words: number; exercises: number } | null | undefined;
jest.mock('./useDueCount', () => ({ useDueCount: () => ({ split: mockSplit }) }));
jest.mock('./useCourseReviewSets', () => ({
  useCourseReviewSets: () => ({ overview: { totalDue: 54 } }),
}));

import { useDueWords } from './useDueWords';

async function read(): Promise<number> {
  let seen = -1;
  function Probe() {
    seen = useDueWords();
    return null;
  }
  await act(async () => {
    renderer.create(<Probe />);
  });
  return seen;
}

it('counts every due word, not those of the queue’s first hundred cards (1.8-184)', async () => {
  mockSplit = { words: 98, exercises: 40 };
  expect(await read()).toBe(98);
});

it('says nothing is due when no word is, whatever the queue holds', async () => {
  mockSplit = { words: 0, exercises: 3 };
  expect(await read()).toBe(0);
});

it('falls back to the queue for a server that does not split its count', async () => {
  mockSplit = null;
  expect(await read()).toBe(54);
});
