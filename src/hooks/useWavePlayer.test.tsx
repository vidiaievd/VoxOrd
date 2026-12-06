import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { DRIFT_MS, POLL_MS, useWavePlayer, type WavePlayer, type WaveSound, type WaveSoundFactory } from './useWavePlayer';

jest.mock('react-native-sound', () => {
  function Sound() {}
  Sound.setCategory = () => undefined;
  return Sound;
});

/** One sound that loads at once; the test says where it is and when it ends. */
function fakeSound(durationS = 3, fail = false) {
  const calls: string[] = [];
  let at = 0;
  let end: ((ok: boolean) => void) | null = null;
  const factory: WaveSoundFactory = (url, onLoad) => {
    calls.push(`load ${url}`);
    const sound: WaveSound = {
      play: onEnd => {
        calls.push('play');
        end = onEnd;
      },
      stop: () => calls.push('stop'),
      release: () => calls.push('release'),
      setSpeed: speed => calls.push(`speed ${speed}`),
      setCurrentTime: seconds => {
        calls.push(`seek ${seconds}`);
        at = seconds;
      },
      getCurrentTime: cb => cb(at),
      getDuration: () => durationS,
    };
    onLoad(fail ? new Error('nope') : null);
    return sound;
  };
  return { factory, calls, setAt: (s: number) => (at = s), end: () => end?.(true) };
}

function mount(factory: WaveSoundFactory) {
  const ref: { current: WavePlayer | null } = { current: null };
  function Probe() {
    ref.current = useWavePlayer(factory);
    return null;
  }
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(<Probe />);
  });
  return { player: () => ref.current!, renderer };
}

const value = (p: WavePlayer) => (p.position as unknown as { __getValue(): number }).__getValue();

describe('useWavePlayer', () => {
  beforeEach(() => jest.useFakeTimers({ now: 0 }));
  afterEach(() => jest.useRealTimers());

  it('plays a stretch of a file at the speed asked, setting the speed only once it plays', async () => {
    const s = fakeSound();
    const { player } = mount(s.factory);
    let played: boolean | undefined;
    await act(async () => {
      played = await player().play({ key: 'try', url: '/take.m4a', fromMs: 800, toMs: 1550, speed: 0.75 });
    });
    expect(played).toBe(true);
    expect(s.calls).toEqual(['load /take.m4a', 'seek 0.8', 'play', 'speed 0.75']);
    expect(player().key).toBe('try');
    expect(player().loading).toBe(false);
  });

  it('stops at the end of the stretch, not of the file', async () => {
    const s = fakeSound();
    const { player } = mount(s.factory);
    await act(async () => {
      await player().play({ key: 'try', url: 'u', fromMs: 800, toMs: 1550, speed: 1 });
    });
    s.setAt(1.56);
    act(() => {
      jest.advanceTimersByTime(POLL_MS);
    });
    expect(player().key).toBeNull();
    expect(s.calls).toContain('stop');
  });

  it('puts the cursor back where the sound is when the two drift apart', async () => {
    const s = fakeSound();
    const { player } = mount(s.factory);
    await act(async () => {
      await player().play({ key: 'reference', url: 'u', speed: 1 });
    });
    // The sound stalled at the start while the clock ran on: the cursor follows the sound.
    jest.setSystemTime(DRIFT_MS * 3);
    s.setAt(0.01);
    act(() => {
      jest.advanceTimersByTime(POLL_MS);
    });
    expect(value(player())).toBeCloseTo(10, 0);
  });

  it('answers false for a file it cannot load and rests', async () => {
    const s = fakeSound(3, true);
    const { player } = mount(s.factory);
    let played: boolean | undefined;
    await act(async () => {
      played = await player().play({ key: 'reference', url: 'bad', speed: 1 });
    });
    expect(played).toBe(false);
    expect(player().key).toBeNull();
  });

  it('rests when the sound ends and silences it on unmount', async () => {
    const s = fakeSound();
    const { player, renderer } = mount(s.factory);
    await act(async () => {
      await player().play({ key: 'reference', url: 'u', speed: 1 });
    });
    act(() => s.end());
    expect(player().key).toBeNull();
    await act(async () => {
      await player().play({ key: 'reference', url: 'u', speed: 1 });
    });
    s.calls.length = 0;
    act(() => renderer.unmount());
    expect(s.calls).toEqual(['stop', 'release']);
  });

  it('says when a stretch played to its end, not when it was stopped (plan 91, П-24)', async () => {
    const s = fakeSound();
    const { player } = mount(s.factory);
    const onEnd = jest.fn();
    await act(async () => {
      await player().play({ key: 'try', url: 'u', fromMs: 800, toMs: 1000, speed: 1, onEnd });
    });
    s.setAt(1.01);
    act(() => {
      jest.advanceTimersByTime(POLL_MS);
    });
    expect(onEnd).toHaveBeenCalledTimes(1);

    const stopped = jest.fn();
    await act(async () => {
      await player().play({ key: 'reference', url: 'u', speed: 1, onEnd: stopped });
    });
    act(() => player().stop());
    act(() => s.end());
    expect(stopped).not.toHaveBeenCalled();
  });
});

