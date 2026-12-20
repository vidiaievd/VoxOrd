import { deckRepository, type Deck } from '../repositories/DeckRepository';
import { authStore } from '../store/authStore';

/**
 * The word sets with the signed-in learner's counts — platform sets by the copy of their
 * server cards (platform plan 91, 1.8-162, Г). Screens read sets through this, not the
 * repository, so no count is taken without the learner.
 */
export function loadDecks(): Promise<Deck[]> {
  return deckRepository.getAll(authStore.getState().user?.id ?? null);
}

/** One set, counted afresh — a set page comes back from a session to new figures. */
export async function loadDeck(deckId: number): Promise<Deck | null> {
  return (await loadDecks()).find(deck => deck.id === deckId) ?? null;
}
