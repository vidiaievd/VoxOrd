import { getMyPlacements } from '../api/placements';
import { getDueCards } from '../api/srs';
import {
  dueExerciseRows,
  foldDueExercises,
  type DueExercise,
  type DueExercises,
  type ExercisePlacement,
} from '../lib/exerciseReview';
import { exerciseDisplayResource } from '../lib/courseResources';
import { readCachedAny, readCacheSnapshot, writeCacheSnapshot } from '../lib/swrCache';
import { exerciseKeyCacheKey } from '../offline/engine/grading';
import { mistakeOverlayStore } from '../store/mistakeOverlayStore';
import { shouldUseReplica, vocabularyReplica } from './vocabularyReplica';

/** As many as `/srs/due` gives in one page — the same sample the counts are drawn from. */
const DUE_LIMIT = 100;

const placementsKey = (userId: string) => `exercise-placements:${userId}`;

export interface LoadedDueExercises extends DueExercises {
  /** Drawn from the phone's copy because the server was out of reach. */
  fromReplica: boolean;
}

export interface ExerciseReviewDeps {
  dueOnline(): Promise<DueExercise[]>;
  dueFromCopy(): Promise<DueExercise[] | null>;
  fetchPlacements(exerciseIds: readonly string[]): Promise<ExercisePlacement[]>;
  readPlacements(userId: string): Promise<Record<string, ExercisePlacement>>;
  writePlacements(userId: string, placements: Record<string, ExercisePlacement>): Promise<void>;
  /** The runner's verdicts on the phone, newest last. */
  verdicts(userId: string): Promise<
    Array<Pick<ExercisePlacement, 'exerciseId' | 'courseId' | 'unitId' | 'title' | 'templateCode'> & { at: string }>
  >;
  onPhone(exerciseId: string, uiLanguage: string): Promise<boolean>;
}

/**
 * «Exercises to review» (platform plan 91, 1.8-75): the exercises of the due queue, each with
 * the course and unit the runner opens it in.
 *
 * Online the queue is the server's `/srs/due`; out of reach, the phone's copy of the cards.
 * Where an exercise sits is kept on the phone (`exercise-placements:<userId>`), learned from
 * the runner's own verdicts and, online, asked of the engine for every due one (its title is
 * the author's, 1.8-76) — so the list still opens offline. The latest verdict is kept with
 * the place, so an exercise done online stays off the offline list while the copy of the
 * cards is older than the work (1.8-77). Offline only what the download put on the phone opens; the
 * rest is counted as waiting for the connection.
 */
export async function loadDueExercises(
  userId: string,
  uiLanguage: string,
  deps: ExerciseReviewDeps = defaultDeps,
): Promise<LoadedDueExercises> {
  let due: DueExercise[];
  let offline = false;
  try {
    due = await deps.dueOnline();
  } catch (e) {
    if (!shouldUseReplica(e)) throw e;
    const copy = await deps.dueFromCopy();
    if (!copy) throw e;
    due = copy;
    offline = true;
  }

  const placements = await deps.readPlacements(userId);
  let changed = false;
  for (const verdict of await deps.verdicts(userId)) {
    const at = Date.parse(verdict.at);
    const known = placements[verdict.exerciseId];
    if (!known) {
      const { at: _at, ...placement } = verdict;
      placements[verdict.exerciseId] = { ...placement, doneAt: at };
      changed = true;
    } else if ((known.doneAt ?? 0) < at) {
      // Kept with the place, not only in the overlay: the overlay lets a verdict go once the
      // server has it, while the phone's copy may still hold the cards as due (1.8-77).
      placements[verdict.exerciseId] = { ...known, doneAt: at };
      changed = true;
    }
  }

  // Online every due exercise is asked again, not only the unknown ones: the engine's title
  // is the author's, read live, and replaces whatever the phone wrote down earlier — a
  // template name or an instruction (1.8-76).
  if (!offline && due.length > 0) {
    try {
      for (const placement of await deps.fetchPlacements(due.map(d => d.exerciseId))) {
        const known = placements[placement.exerciseId];
        placements[placement.exerciseId] =
          known?.doneAt !== undefined ? { ...placement, doneAt: known.doneAt } : placement;
        changed = true;
      }
    } catch (e) {
      // Without the places the rows cannot open; the queue itself is still true.
      console.warn('[ExerciseReview] Placements unavailable:', e);
    }
  }
  if (changed) await deps.writePlacements(userId, placements);

  const doneAt = new Map<string, number>();
  for (const [id, placement] of Object.entries(placements)) {
    if (placement.doneAt !== undefined) doneAt.set(id, placement.doneAt);
  }

  const onPhone = new Set<string>();
  if (offline) {
    const checks = await Promise.all(
      due.map(async d => [d.exerciseId, await deps.onPhone(d.exerciseId, uiLanguage)] as const),
    );
    for (const [id, yes] of checks) if (yes) onPhone.add(id);
  }

  return {
    ...dueExerciseRows(due, {
      placements: new Map(Object.entries(placements)),
      offline,
      onPhone,
      doneAt,
    }),
    fromReplica: offline,
  };
}

const defaultDeps: ExerciseReviewDeps = {
  dueOnline: async () =>
    foldDueExercises((await getDueCards({ limit: DUE_LIMIT, includeExamples: false })).cards),
  dueFromCopy: async () => {
    const rows = await vocabularyReplica.dueAll();
    return rows ? foldDueExercises(rows) : null;
  },
  fetchPlacements: getMyPlacements,
  readPlacements: async userId =>
    (await readCacheSnapshot<Record<string, ExercisePlacement>>(placementsKey(userId))) ?? {},
  writePlacements: (userId, placements) => writeCacheSnapshot(placementsKey(userId), placements),
  verdicts: async userId => {
    await mistakeOverlayStore.load();
    return mistakeOverlayStore.list(userId);
  },
  onPhone: async (exerciseId, uiLanguage) => {
    const display = exerciseDisplayResource(exerciseId, uiLanguage);
    const [shown, key] = await Promise.all([
      readCachedAny([display.key, ...(display.fallbackKeys ?? [])]),
      readCachedAny([exerciseKeyCacheKey(exerciseId)]),
    ]);
    return shown !== null && key !== null;
  },
};
