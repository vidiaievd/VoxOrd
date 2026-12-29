import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { AUTOPLAY_DELAY_MS, useCardSound } from './useWordSound';
import { wordPlayer } from '../services/wordPlayer';

jest.mock('../services/wordPlayer', () => ({
  wordPlayer: { say: jest.fn(async () => undefined), stop: jest.fn() },
  prefetchWordSounds: jest.fn(async () => undefined),
}));

let mockAutoplay = true;
jest.mock('./useSettings', () => ({ useSettings: () => ({ autoplayAudio: mockAutoplay }) }));

let api!: ReturnType<typeof useCardSound>;
function Probe({ id, revealed }: { id: number; revealed: boolean }) {
  api = useCardSound({ key: id, text: `word ${id}`, language: 'no' }, revealed);
  return null;
}

function mount() {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<Probe id={1} revealed={false} />);
  });
  const show = (id: number, revealed: boolean) =>
    act(() => tree.update(<Probe id={id} revealed={revealed} />));
  return { tree, show };
}

const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

describe('useCardSound', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockAutoplay = true;
  });
  afterEach(() => jest.useRealTimers());

  it('says the word a moment after the card turns, not before', () => {
    const { show } = mount();
    wait(2000);
    expect(wordPlayer.say).not.toHaveBeenCalled();
    show(1, true);
    wait(AUTOPLAY_DELAY_MS - 1);
    expect(wordPlayer.say).not.toHaveBeenCalled();
    wait(1);
    expect(wordPlayer.say).toHaveBeenCalledTimes(1);
  });

  it('says it once however often the card turns', () => {
    const { show } = mount();
    show(1, true);
    show(1, false);
    show(1, true);
    wait(AUTOPLAY_DELAY_MS * 3);
    show(1, false);
    show(1, true);
    wait(AUTOPLAY_DELAY_MS * 3);
    expect(wordPlayer.say).toHaveBeenCalledTimes(1);
  });

  it('keeps silent when swiped before its time', () => {
    const { show } = mount();
    show(1, true);
    wait(AUTOPLAY_DELAY_MS - 100);
    act(() => api.cancel());
    wait(1000);
    expect(wordPlayer.say).not.toHaveBeenCalled();
    expect(wordPlayer.stop).toHaveBeenCalled();
  });

  it('keeps silent when the next word takes the card', () => {
    const { show } = mount();
    show(1, true);
    show(2, false);
    wait(AUTOPLAY_DELAY_MS * 2);
    expect(wordPlayer.say).not.toHaveBeenCalled();
  });

  it('leaves the button alone to speak when «Play words aloud» is off', () => {
    mockAutoplay = false;
    const { show } = mount();
    show(1, true);
    wait(AUTOPLAY_DELAY_MS * 2);
    expect(wordPlayer.say).not.toHaveBeenCalled();
    act(() => api.say());
    expect(wordPlayer.say).toHaveBeenCalledTimes(1);
  });
});
