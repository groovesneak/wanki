import { useState, useEffect, useCallback } from 'react';
import type { Card, Rating, EaseMode } from '../types';
import * as db from '../db';
import { reviewCard, createNewCard } from '../srs';
import { parseAnswerInput } from '../multiAnswer';

const FALLBACK_NEW_CARDS_PER_DAY = 30;

export function useCards(deckId: string) {
  const [cards, setCards] = useState<Card[]>([]);
  const [dueCards, setDueCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const all = await db.getCardsByDeck(deckId);
    setCards(all.sort((a, b) => a.createdAt - b.createdAt));

    const dueRaw = await db.getDueCards(deckId);
    const due = dueRaw.filter((c) => !c.completed);
    const allCards = await db.getCardsByDeck(deckId);

    // Enforce daily new-card limit: per-deck override → global default → hardcoded fallback
    const globalDefault = await db.getSetting<number>('defaultNewCardsPerDay', FALLBACK_NEW_CARDS_PER_DAY);
    const limit = await db.getSetting<number>(`newCardsPerDay:${deckId}`, globalDefault);

    // "Review" = cards with real progress (interval > 0), these always show regardless of cap
    // Everything else (unseen + "Again" cards with no progress) is subject to the daily limit
    const isReview = (c: Card) => c.interval > 0;

    // "Complete" = reviewed today AND scheduled for tomorrow or later
    const now = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();
    const DAY = 24 * 60 * 60 * 1000;
    const completedToday = allCards.filter((c) => {
      if (!c.lastReviewed || c.lastReviewed < todayMs) return false;
      return c.dueDate > now && (c.dueDate - now) >= DAY * 0.5;
    }).length;

    // The daily limit is reduced by cards completed today
    const remaining = Math.max(0, limit - completedToday);

    const reviewCards = due.filter((c) => isReview(c));
    const newCards = due.filter((c) => !isReview(c));

    // Show all review cards, but reduce new cards so total doesn't exceed the limit
    const newSlots = Math.max(0, remaining - reviewCards.length);
    const cappedNew = newCards.slice(0, newSlots);
    setDueCards([...reviewCards, ...cappedNew]);

    setLoading(false);
  }, [deckId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addNewCard = useCallback(async (front: string, back: string) => {
    // "red | yellow | green" creates a card with three answers
    const parts = parseAnswerInput(back);
    const multi = parts.length > 1;
    const card = createNewCard(deckId, front, multi ? parts.join(', ') : back, multi ? parts : undefined);
    await db.addCard(card);
    await refresh();
    return card;
  }, [deckId, refresh]);

  const editCard = useCallback(async (id: string, front: string, back: string): Promise<Card | undefined> => {
    const card = await db.getCard(id);
    if (!card) return undefined;
    const parts = parseAnswerInput(back);
    const multi = parts.length > 1;
    const updated: Card = { ...card, front, back: multi ? parts.join(', ') : back };
    if (multi) updated.answers = parts;
    else delete updated.answers;
    await db.updateCard(updated);
    await refresh();
    return updated;
  }, [refresh]);

  const removeCard = useCallback(async (id: string) => {
    await db.deleteCard(id);
    await refresh();
  }, [refresh]);

  const removeCards = useCallback(async (ids: string[]) => {
    for (const id of ids) {
      await db.deleteCard(id);
    }
    await refresh();
  }, [refresh]);

  const resetCard = useCallback(async (id: string) => {
    const card = await db.getCard(id);
    if (card) {
      await db.updateCard({
        ...card,
        interval: 0,
        repetitions: 0,
        easeFactor: 2.5,
        dueDate: card.createdAt,
      });
      await db.clearNewCardLog(id);
      await refresh();
    }
  }, [refresh]);

  const resetAllCards = useCallback(async () => {
    const all = await db.getCardsByDeck(deckId);
    for (const card of all) {
      await db.updateCard({
        ...card,
        interval: 0,
        repetitions: 0,
        easeFactor: 2.5,
        dueDate: card.createdAt,
      });
    }
    await db.clearDeckNewCardLog(deckId);
    await refresh();
  }, [deckId, refresh]);

  const rateCard = useCallback(async (card: Card, rating: Rating, customDueDays?: number, easeMode: EaseMode = 'medium') => {
    const updated = reviewCard(card, rating, easeMode);
    if (customDueDays !== undefined) {
      updated.dueDate = Date.now() + customDueDays * 24 * 60 * 60 * 1000;
      updated.interval = customDueDays;
    }
    await db.updateCard(updated);

    // Record review and check if streak goal is met
    await db.recordReviewAndCheckStreak();

    return updated;
  }, [deckId]);

  const completeCard = useCallback(async (id: string) => {
    const card = await db.getCard(id);
    if (card) {
      await db.updateCard({ ...card, completed: true });
      await refresh();
    }
  }, [refresh]);

  return { cards, dueCards, loading, addNewCard, editCard, removeCard, removeCards, resetCard, resetAllCards, rateCard, completeCard, refresh };
}
