/**
 * Features still on trial, each with its own switch on «Experimental features» in settings
 * (platform plan 106, Р5): test users decide for themselves, and everything is on until they
 * do. Add a feature here; its row, and the way into the page, follow from the list.
 */
export interface Experiment {
  key: 'reverseCards' | 'cardPronunciation';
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
];

export function isExperimentOn(
  key: ExperimentKey,
  chosen: Partial<Record<ExperimentKey, boolean>>,
): boolean {
  return chosen[key] ?? EXPERIMENTS.find(e => e.key === key)?.defaultOn ?? false;
}
