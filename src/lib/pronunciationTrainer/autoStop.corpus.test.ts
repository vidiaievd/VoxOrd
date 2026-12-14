import corpus from './__fixtures__/background-takes.json';
import {
  AUTO_STOP_POLL_MS,
  createAutoStop,
  createBackgroundEar,
  FRAME_TIMING,
  WORD_TIMING,
} from './autoStop';

/*
 * The auto-stop on the Ф8 corpus over Android's meter (plan 91, pronunciation phase 9, M2): 432 takes
 * of a synthesised learner (carrier frames, words alone; three voices; at 1.5 s, at once, and after
 * muttering between takes) over music, a song, TV speech in four languages, a café, noise and dishes, the
 * background 25, 18 and 12 dB under the voice. Readings are `getMaxAmplitude`'s, emulated on the mix: the
 * peak of 90 ms in dBFS, the first none, the recording fading in over its first second — one character per
 * reading, char code 135 + dBFS (−100 = no reading). Made by
 * `infrastructure/scripts/plan-91-f8/product-android.mts --fixture` (platform repo).
 */

interface Row {
  id: string;
  kind: 'frame' | 'word';
  voiceTo: number | null;
  outcome: 'ok' | 'late' | 'missed';
  pre: string;
  take: string;
}

const rows = (corpus as { rows: Row[] }).rows;
const decode = (s: string) => Array.from(s, c => c.charCodeAt(0) - 135);

function outcomeOf(row: Row) {
  const timing = row.kind === 'frame' ? FRAME_TIMING : WORD_TIMING;
  const ear = createBackgroundEar();
  const pre = decode(row.pre);
  pre.forEach((db, i) => ear.hear(db, (i + 1) * AUTO_STOP_POLL_MS));
  const auto = createAutoStop(timing, ear.heard(pre.length * AUTO_STOP_POLL_MS));
  const take = decode(row.take);
  let verdict: 'stop' | 'silent' = 'stop';
  let atMs = take.length * AUTO_STOP_POLL_MS;
  for (let i = 0; i < take.length; i++) {
    const v = auto.feed(take[i]!, (i + 1) * AUTO_STOP_POLL_MS);
    if (v !== 'go') {
      verdict = v;
      atMs = (i + 1) * AUTO_STOP_POLL_MS;
      break;
    }
  }
  if (row.voiceTo === null) return verdict === 'silent' ? 'ok' : 'sent';
  if (verdict === 'silent') return 'missed';
  if (atMs < row.voiceTo - 100) return 'cut';
  if (atMs > row.voiceTo + timing.silenceAfterSpeechMs + 1000) return 'late';
  return 'ok';
}

describe('createAutoStop on voice against a background, Android meter (plan 91, phase 9, M2)', () => {
  it('has the whole corpus', () => {
    expect(rows).toHaveLength(432);
  });

  it('never sends a take of background alone and never cuts the voice', () => {
    const wrong = rows
      .map(row => ({ id: row.id, outcome: outcomeOf(row) }))
      .filter(r => r.outcome === 'sent' || r.outcome === 'cut');
    expect(wrong).toEqual([]);
  });

  it('keeps the outcome the research measured, take by take', () => {
    // A peak meter gives one voice in 432 away on music at SNR 12 (the learner sees «nothing heard», the try
    // is not spent); the rest stops in time, except where dishes clatter after the voice.
    const now = rows.map(row => ({ id: row.id, outcome: outcomeOf(row) }));
    expect(now.filter(r => r.outcome === 'missed').map(r => r.id)).toEqual(
      rows.filter(row => row.outcome === 'missed').map(row => row.id),
    );
    const late = now.filter(r => r.outcome === 'late').map(r => r.id);
    expect(late).toEqual(rows.filter(row => row.outcome === 'late').map(row => row.id));
    expect(late.every(id => id.startsWith('kitchen@'))).toBe(true);
    expect(now.filter(r => r.outcome === 'missed').length).toBeLessThanOrEqual(1);
  });
});
