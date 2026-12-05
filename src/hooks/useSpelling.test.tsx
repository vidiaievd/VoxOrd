import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { useSpelling, type UseSpellingResult } from './useSpelling';

/**
 * 1.8-82: the hook learned the verdict inside a `setState` updater and reported it right after
 * the call. Typing leaves the component with pending work, React then defers the updater, and
 * the report found nothing — no typed answer reached the review's grading («Написание 0 %»
 * after a right answer). Typing and checking in one batch reproduces the deferral.
 */

jest.mock('../repositories/SessionRepository', () => ({
  sessionRepository: {
    create: jest.fn().mockResolvedValue(1),
    finish: jest.fn(),
    recordResult: jest.fn(),
  },
}));
jest.mock('../repositories/SpellingRepository', () => ({
  spellingRepository: {
    getQuestionsForDeck: jest.fn().mockResolvedValue([
      { wordId: 1, word: 'smidig', translation: 'гибкий', hint: 's…' },
      { wordId: 2, word: 'hus', translation: 'дом', hint: 'h…' },
    ]),
  },
}));
jest.mock('../repositories/WordModeStrengthRepository', () => ({
  wordModeStrengthRepository: { recordAnswer: jest.fn() },
}));
jest.mock('../store/settingsStore', () => ({
  settingsStore: { get: () => 'after_mistake' },
}));

async function renderSpelling(onAnswer: jest.Mock, onComplete: jest.Mock) {
  const hook: { current: UseSpellingResult | null } = { current: null };
  function Probe() {
    hook.current = useSpelling(1, [1, 2], onComplete, { onAnswer });
    return null;
  }
  await act(async () => {
    ReactTestRenderer.create(<Probe />);
  });
  return () => hook.current!;
}

describe('useSpelling reports what was typed', () => {
  it('reports a right answer typed just before the check', async () => {
    const onAnswer = jest.fn();
    const get = await renderSpelling(onAnswer, jest.fn());

    act(() => {
      get().setInput('smid');
      get().setInput('smidig');
      get().submit();
    });

    expect(onAnswer).toHaveBeenCalledWith(1, expect.objectContaining({ correct: true }));
    expect(get().state.isAnswered).toBe(true);
  });

  it('reports a wrong one, once', async () => {
    const onAnswer = jest.fn();
    const get = await renderSpelling(onAnswer, jest.fn());

    act(() => {
      get().setInput('smi');
      get().submit();
    });

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith(1, expect.objectContaining({ correct: false }));
  });

  it('finishes the phase after the last word', async () => {
    const onComplete = jest.fn();
    const get = await renderSpelling(jest.fn(), onComplete);

    act(() => {
      get().setInput('smidig');
      get().submit();
      get().next();
    });
    act(() => {
      get().setInput('hus');
      get().submit();
      get().next();
    });

    expect(onComplete).toHaveBeenCalledWith(2);
  });
});
