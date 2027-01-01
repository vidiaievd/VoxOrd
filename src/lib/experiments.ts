/**
 * Feature flags: features still on trial, each with its own switch on «Experimental features» in
 * settings (platform plan 106, Р5). Test users decide for themselves; until they do, `defaultOn`
 * holds. Add a feature here; its row, and the way into the page, follow from the list.
 *
 * A flag that chooses between two behaviours is read in one place, which picks one of two separate
 * implementations; neither knows of the flag or of the other. Ending the trial is then deleting the
 * loser's folder, that choice, the entry here and its strings.
 */
export interface Experiment {
  key: 'reverseCards' | 'cardPronunciation' | 'cardHalves';
  /** i18n paths. */
  title: string;
  note: string;
  defaultOn: boolean;
}

export type ExperimentKey = Experiment['key'];

export const EXPERIMENTS: readonly Experiment[] = [
  {
    key: 'reverseCards',
    title: 'experiments.reverseCards',
    note: 'experiments.reverseCardsNote',
    defaultOn: true,
  },
  {
    key: 'cardPronunciation',
    title: 'experiments.cardPronunciation',
    note: 'experiments.cardPronunciationNote',
    defaultOn: true,
  },
  {
    // Read by `screens/CardScreen/faces` only.
    key: 'cardHalves',
    title: 'experiments.cardHalves',
    note: 'experiments.cardHalvesNote',
    defaultOn: false,
  },
];

export function isExperimentOn(
  key: ExperimentKey,
  chosen: Partial<Record<ExperimentKey, boolean>>,
): boolean {
  return chosen[key] ?? EXPERIMENTS.find(e => e.key === key)?.defaultOn ?? false;
}
