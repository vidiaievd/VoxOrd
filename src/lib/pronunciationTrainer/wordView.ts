import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import type { SoundMark } from './waves';

/* ─────────────────────────────────────────────────────────────────────────
 * Which of the word's two views is drawn — «Sounds» tiles or the «Wave» (platform plan 91,
 * pronunciation phase 4 / W1; VoxOrd phase 9, M1). Pure rules plus the choice kept on this phone;
 * the web keeps it in `ssz:pronunciation:word-view`.
 * ────────────────────────────────────────────────────────────────────── */

export type WordViewKind = 'sounds' | 'wave';

interface TrackData {
  peaks: readonly number[];
  marks: readonly SoundMark[];
}

/** Which views the two tracks have data for: tiles need a timed sound, the wave needs peaks. */
export function viewsOf(reference: TrackData | null, attempt: TrackData | null): WordViewKind[] {
  const tracks = [reference, attempt].filter((t): t is TrackData => t !== null);
  const out: WordViewKind[] = [];
  if (tracks.some(t => t.marks.length > 0)) out.push('sounds');
  if (tracks.some(t => t.peaks.length > 0)) out.push('wave');
  return out;
}

/** The view to draw: the choice when it has data, else the first that has («Sounds» leads). */
export function pickView(chosen: WordViewKind | null, views: readonly WordViewKind[]): WordViewKind | null {
  return chosen !== null && views.includes(chosen) ? chosen : views[0] ?? null;
}

/**
 * Whether the sound at `i` begins a syllable after another (F3б): tiles are grouped by syllable
 * only when every sound of the row knows its own — a clip kept before the field has none, and
 * half a grouping would mislead.
 */
export function startsSyllable(marks: readonly SoundMark[], i: number): boolean {
  if (i === 0 || marks.some(m => m.syllable === undefined)) return false;
  return marks[i]!.syllable !== marks[i - 1]!.syllable;
}

/** At or above: clear; below `WEAK_BELOW` (waves.ts): unclear; between: nearly. */
export const CLEAR_FROM = 80;

export type TileTone = 'clear' | 'near' | 'weak' | 'plain';

export function toneOf(mark: SoundMark): TileTone {
  if (mark.accuracy === undefined || mark.accuracy === null) return mark.weak ? 'weak' : 'plain';
  if (mark.weak || mark.accuracy < 60) return 'weak';
  return mark.accuracy >= CLEAR_FROM ? 'clear' : 'near';
}

/** The tile's flex-grow: the sound's length, never so small that its symbol is cut. */
export const MIN_GROW_MS = 60;
export function growOf(mark: SoundMark): number {
  return Math.max(MIN_GROW_MS, mark.durationMs);
}

// ── The choice, on this phone ───────────────────────────────────────────────

const storage = createAsyncStorage('voxord_pronunciation');
const KEY = 'wordView';

let memory: WordViewKind | null = null;
let loaded = false;
const listeners = new Set<() => void>();

export const subscribeWordView = (l: () => void) => {
  listeners.add(l);
  if (!loaded) {
    loaded = true;
    storage
      .getItem(KEY)
      .then(v => {
        if (memory === null && (v === 'sounds' || v === 'wave')) {
          memory = v;
          listeners.forEach(fn => fn());
        }
      })
      .catch(() => {
        // Unreadable: the default view.
      });
  }
  return () => {
    listeners.delete(l);
  };
};

export const readWordView = (): WordViewKind | null => memory;

export function rememberWordView(view: WordViewKind): void {
  memory = view;
  listeners.forEach(fn => fn());
  storage.setItem(KEY, view).catch(() => {
    // Kept for this session only.
  });
}

/** Test seam: forget the choice. */
export function resetWordView(): void {
  memory = null;
  loaded = false;
  listeners.forEach(fn => fn());
}
