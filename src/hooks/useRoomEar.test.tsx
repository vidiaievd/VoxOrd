import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { AUTO_STOP_POLL_MS } from '../lib/pronunciationTrainer/autoStop';
import { createMockRecorder, type MockRecorder } from '../services/recorder';
import { resetPlaybackGate, setPlaying } from '../services/recorder/playbackGate';
import { useRoomEar, type RoomEar } from './useRoomEar';

/*
 * The microphone's «ear» between takes (platform plan 91, pronunciation phase 9, M2): listens only when it
 * may without asking, only while no take records, and never while the app itself plays a sound.
 */

let clock = 0;
let ear!: RoomEar;

function Probe({ listening, mic, permitted }: { listening: boolean; mic: MockRecorder; permitted: boolean }) {
  ear = useRoomEar({
    listening,
    createPort: () => mic,
    canListen: async () => permitted,
    now: () => clock,
  });
  return null;
}

async function mount(listening: boolean, mic: MockRecorder, permitted = true) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<Probe listening={listening} mic={mic} permitted={permitted} />);
  });
  return tree;
}

/** The room at `db` for `ms`, at the meter's pace. */
async function listen(mic: MockRecorder, db: number | null, ms: number) {
  mic.setLoudness(db);
  for (let at = 0; at < ms; at += AUTO_STOP_POLL_MS) {
    clock += AUTO_STOP_POLL_MS;
    await act(async () => {
      jest.advanceTimersByTime(AUTO_STOP_POLL_MS);
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  clock = 10_000;
  resetPlaybackGate();
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('useRoomEar', () => {
  it('runs the level check and remembers the room it heard', async () => {
    const mic = createMockRecorder();
    const tree = await mount(true, mic);
    expect(mic.calls).toEqual(expect.arrayContaining(['open', 'meter:on']));
    await listen(mic, -34, 3_000);
    const heard = ear.heard();
    expect(heard.length).toBeGreaterThan(20);
    expect(heard.every(db => db === -34)).toBe(true);
    await act(async () => tree.unmount());
    expect(mic.calls).toContain('close');
  });

  it('does not open the microphone without the permission — no dialog before «Record»', async () => {
    const mic = createMockRecorder();
    await mount(true, mic, false);
    expect(mic.calls).toEqual([]);
    await listen(mic, -34, 2_000);
    expect(ear.heard()).toEqual([]);
  });

  it('stops the level check while a take records, and starts it again after', async () => {
    const mic = createMockRecorder();
    const tree = await mount(true, mic);
    await act(async () => {
      tree.update(<Probe listening={false} mic={mic} permitted />);
    });
    expect(mic.calls.at(-1)).toBe('meter:off');
    await act(async () => {
      tree.update(<Probe listening mic={mic} permitted />);
    });
    expect(mic.calls.at(-1)).toBe('meter:on');
  });

  it('is deaf while the app plays a sound and a moment after — Android has no echo cancellation', async () => {
    const mic = createMockRecorder();
    await mount(true, mic);
    setPlaying('clip', true, clock);
    await listen(mic, -20, 2_000);
    setPlaying('clip', false, clock);
    await listen(mic, -20, 400);
    expect(ear.heard()).toEqual([]);
    await listen(mic, -45, 3_000);
    const heard = ear.heard();
    expect(heard.length).toBeGreaterThan(20);
    // Nothing of the clip's -20 is in what it heard.
    expect(Math.max(...heard)).toBe(-45);
  });

  it('skips a meter that gave no reading', async () => {
    const mic = createMockRecorder();
    await mount(true, mic);
    await listen(mic, null, 3_000);
    expect(ear.heard()).toEqual([]);
  });
});
