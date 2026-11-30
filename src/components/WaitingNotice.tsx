import { useEffect, useState, type ReactNode } from 'react';
import * as db from '../db';

interface Info {
  total: number;
  waiting: number;
  nextDueMs: number | null;
}

/**
 * Shown when a deck has nothing due but some cards are still cooling down.
 * Renders nothing if no cards are waiting.
 */
export function WaitingNotice({ deckId, fallback = null }: { deckId: string; fallback?: ReactNode }) {
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      db.getWaitingInfo(deckId).then((i) => {
        if (!cancelled) setInfo(i);
      });
    load();
    const t = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [deckId]);

  if (!info || info.waiting === 0) return <>{fallback}</>;

  const complete = info.total - info.waiting;

  return (
    <p className="text-text-muted mb-6 text-center max-w-sm">
      {complete} of {info.total} cards complete. {info.waiting} card{info.waiting !== 1 ? 's' : ''} need
      {info.waiting === 1 ? 's' : ''} a little more time before {info.waiting === 1 ? 'it reappears' : 'they reappear'}
      . Come back soon.
    </p>
  );
}
