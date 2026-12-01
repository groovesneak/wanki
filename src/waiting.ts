import * as db from './db';

export interface DeckProgress {
  total: number;
  /** Studied today and coming back soon (e.g. rated Again/Hard) - "need a little more time". */
  waiting: number;
}

const HALF_DAY = 12 * 60 * 60 * 1000;

/**
 * Cards that are not due yet but are on a short cooldown: studied today and returning within ~12h.
 * Cards not studied today are handled by getDueCards (they become due when the new day starts).
 */
export async function getDeckProgress(deckId: string): Promise<DeckProgress> {
  const now = Date.now();
  const cards = await db.getCardsByDeck(deckId);
  const due = new Set((await db.getDueCards(deckId)).map((c) => c.id));
  let waiting = 0;
  for (const c of cards) {
    if (c.completed || due.has(c.id)) continue;
    if (c.dueDate > now && c.dueDate - now < HALF_DAY) waiting++;
  }
  return { total: cards.length, waiting };
}
