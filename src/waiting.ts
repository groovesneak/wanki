import * as db from './db';

export interface DeckProgress {
  total: number;
  /** Seen today and coming back soon (e.g. rated Again/Hard) - "need a little more time". */
  waiting: number;
  /** Not seen yet today, but scheduled for later today - "due later today". */
  dueLater: number;
}

const HALF_DAY = 12 * 60 * 60 * 1000;

/**
 * Splits not-yet-due cards into two kinds:
 *  - waiting:  reviewed today and returning within ~12h (a short cooldown)
 *  - dueLater: NOT reviewed today, but scheduled before the next "new day" boundary
 * Cards already due are neither - they show up as "due".
 */
export async function getDeckProgress(deckId: string): Promise<DeckProgress> {
  const now = Date.now();
  const hour = await db.getSetting<number>('newDayStartHour', 6);

  // Start of the current "day" (the most recent newDayStartHour boundary) and the next one.
  const dayStart = new Date();
  dayStart.setHours(hour, 0, 0, 0);
  if (dayStart.getTime() > now) dayStart.setDate(dayStart.getDate() - 1);
  const nextBoundary = new Date(dayStart);
  nextBoundary.setDate(nextBoundary.getDate() + 1);

  const cards = await db.getCardsByDeck(deckId);
  let waiting = 0;
  let dueLater = 0;
  for (const c of cards) {
    if (c.completed || c.dueDate <= now) continue;
    const reviewedToday = c.lastReviewed != null && c.lastReviewed >= dayStart.getTime();
    if (reviewedToday) {
      if (c.dueDate - now < HALF_DAY) waiting++;
    } else if (c.dueDate < nextBoundary.getTime()) {
      dueLater++;
    }
  }
  return { total: cards.length, waiting, dueLater };
}
