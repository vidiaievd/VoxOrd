/* A check asked before media has converted the take is answered «not ready» (platform plan 106). */

/** A few times only: each ask counts among the word's tries of the day. */
const RETRIES = 3;
const WAIT_MS = 700;

/** Asks again with the same take while the answer says the recording is not ready yet. */
export async function retryNotReady<T>(ask: () => Promise<T>, notReady: (answer: T) => boolean): Promise<T> {
  for (let tried = 0; ; tried++) {
    const answer = await ask();
    if (!notReady(answer) || tried >= RETRIES) return answer;
    await new Promise<void>(resolve => setTimeout(resolve, WAIT_MS));
  }
}
