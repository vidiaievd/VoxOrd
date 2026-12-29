/**
 * Which way round a flash card is shown (platform plan 106, Р4).
 *
 * `forward` shows the word and asks what it means; `reverse` shows the meaning and asks for the
 * word. A word not learned yet is always shown forward; of the familiar ones every second is
 * reversed, starting with the first, so that even a sitting with one of them has it.
 */
export type CardDirection = 'forward' | 'reverse';

/**
 * One picker per sitting: a word keeps the direction it was first given, however often it
 * is asked about.
 */
export function createDirectionPicker() {
  const picked = new Map<number, CardDirection>();
  let familiar = 0;

  return (wordId: number, isFamiliar: boolean, reverseAllowed: boolean): CardDirection => {
    const before = picked.get(wordId);
    if (before) return before;
    const direction: CardDirection =
      reverseAllowed && isFamiliar && familiar++ % 2 === 0 ? 'reverse' : 'forward';
    picked.set(wordId, direction);
    return direction;
  };
}
