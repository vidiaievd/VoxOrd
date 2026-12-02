import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { useExerciseAudio, type ExerciseAudioEngine } from './useExerciseAudio';

/**
 * Android starts a paused MediaPlayer on `setSpeed`. A speed picked before «play» started the
 * clip behind the kernel's back, «play» then returned without a completion callback and the
 * questions stayed locked at 2:27 / 2:27 (plan 91, 1.8-61). The speed waits for the start.
 */

const calls: string[] = [];
let finish: ((ok: boolean) => void) | null = null;

jest.mock('react-native-sound', () => {
  function Sound(this: Record<string, unknown>, _src: string, _base: unknown, onLoad: (e: unknown) => void) {
    this.play = (cb: (ok: boolean) => void) => {
      calls.push('play');
      finish = cb;
    };
    this.pause = () => calls.push('pause');
    this.setSpeed = (s: number) => calls.push(`speed ${s}`);
    this.setCurrentTime = (s: number) => calls.push(`seek ${s}`);
    this.getCurrentTime = (cb: (s: number) => void) => cb(0);
    this.getDuration = () => 147;
    this.release = () => undefined;
    setTimeout(() => onLoad(null), 0);
  }
  (Sound as unknown as { setCategory: () => void }).setCategory = () => undefined;
  return Sound;
});

jest.mock('./useLessonClip', () => ({ useLessonClip: () => null }));
jest.mock('../api/media', () => ({ getMediaAsset: jest.fn() }));

const CONTENT = {
  audio: { enabled: true, source: 'link', url: 'https://example.test/clip.mp3', settings: { plays: 2 } },
};

function mount() {
  const ref: { current: ExerciseAudioEngine | null } = { current: null };
  function Probe() {
    ref.current = useExerciseAudio(CONTENT);
    return null;
  }
  act(() => {
    ReactTestRenderer.create(<Probe />);
  });
  act(() => {
    jest.runOnlyPendingTimers();
  });
  return () => ref.current!;
}

describe('useExerciseAudio — speed', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    calls.length = 0;
    finish = null;
  });
  afterEach(() => jest.useRealTimers());

  it('does not touch a standing clip when the speed is picked; sets it once it plays', () => {
    const engine = mount();

    act(() => engine().cycleSpeed());
    expect(engine().speed).not.toBe(1);
    expect(calls.filter(c => c.startsWith('speed'))).toEqual([]);

    act(() => engine().toggle());
    expect(calls.filter(c => !c.startsWith('seek'))).toEqual(['play', `speed ${engine().speed}`]);
  });

  it('changes the speed of a clip that is playing at once', () => {
    const engine = mount();
    act(() => engine().toggle());
    calls.length = 0;

    act(() => engine().cycleSpeed());
    expect(calls).toEqual([`speed ${engine().speed}`]);
  });

  it('counts the listen when the clip ends after a speed picked beforehand', () => {
    const engine = mount();
    act(() => engine().cycleSpeed());
    act(() => engine().toggle());
    act(() => finish?.(true));
    expect(engine().heard).toBe(true);
  });
});
