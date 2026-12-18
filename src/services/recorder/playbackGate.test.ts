import { PLAYBACK_TAIL_MS, resetPlaybackGate, roomIsQuiet, setPlaying } from './playbackGate';

beforeEach(resetPlaybackGate);

describe('playbackGate (platform plan 91, phase 9, M2)', () => {
  it('is quiet until something plays', () => {
    expect(roomIsQuiet(0)).toBe(true);
    setPlaying('clip', true, 0);
    expect(roomIsQuiet(5_000)).toBe(false);
  });

  it('stays deaf for the echo\'s tail after the last sound ends', () => {
    setPlaying('clip', true, 0);
    setPlaying('wave', true, 0);
    setPlaying('clip', false, 1_000);
    expect(roomIsQuiet(5_000)).toBe(false);
    setPlaying('wave', false, 2_000);
    expect(roomIsQuiet(2_000 + PLAYBACK_TAIL_MS - 1)).toBe(false);
    expect(roomIsQuiet(2_000 + PLAYBACK_TAIL_MS)).toBe(true);
  });

  it('a stop that never started changes nothing', () => {
    setPlaying('clip', false, 100);
    expect(roomIsQuiet(100)).toBe(true);
  });
});
