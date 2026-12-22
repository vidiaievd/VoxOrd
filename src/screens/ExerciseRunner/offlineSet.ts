/**
 * A set walked offline (platform plan 91, 1.8-170; owner, 20.12): an exercise the phone cannot
 * work — a template without a judge here, or one never downloaded — is passed by unopened, so
 * the counter and «last» count only what can be worked. `blocked` is empty while the server is
 * reachable (or its state unknown): then every item counts, as before.
 */
export function setProgress(
  exerciseIds: readonly string[],
  idx: number,
  blocked: ReadonlySet<string>,
): { current: number; total: number } {
  if (blocked.size === 0) return { current: idx + 1, total: exerciseIds.length };
  const total = exerciseIds.filter(id => !blocked.has(id)).length;
  const before = exerciseIds.slice(0, idx + 1).filter(id => !blocked.has(id)).length;
  // On a blocked item (shown only for the instant before it is passed by) the next one's number.
  const current = blocked.has(exerciseIds[idx] ?? '') ? before + 1 : before;
  return { current: Math.max(1, Math.min(current, Math.max(total, 1))), total: Math.max(total, 1) };
}

/** Whether nothing after `idx` can be worked — Continue then closes the set. */
export function isLastWorkable(
  exerciseIds: readonly string[],
  idx: number,
  blocked: ReadonlySet<string>,
): boolean {
  return exerciseIds.slice(idx + 1).every(id => blocked.has(id));
}

/** The set ended offline with nothing answered and something passed by: «needs the network». */
export function endedOnNetwork(state: { phase: string; results: unknown[]; skipped: string[] }): boolean {
  return state.phase === 'complete' && state.results.length === 0 && state.skipped.length > 0;
}
