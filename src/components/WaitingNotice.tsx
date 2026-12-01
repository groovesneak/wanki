import { useEffect, useState, type ReactNode } from 'react';
import { getDeckProgress, type DeckProgress } from '../waiting';

/**
 * Shown when a deck has nothing due right now but some cards are still on their way back.
 * Renders `fallback` if no cards are waiting or due later today.
 */
export function WaitingNotice({ deckId, fallback = null }: { deckId: string; fallback?: ReactNode }) {
  const [info, setInfo] = useState<DeckProgress | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getDeckProgress(deckId).then((i) => {
        if (!cancelled) setInfo(i);
      });
    load();
    const t = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [deckId]);

  if (!info || (info.waiting === 0 && info.dueLater === 0)) return <>{fallback}</>;

  const { total, waiting, dueLater } = info;
  const complete = total - waiting - dueLater;
  const plural = (n: number) => (n === 1 ? '' : 's');

  return (
    <p className="text-text-muted mb-6 text-center max-w-sm">
      {complete} of {total} cards complete.
      {waiting > 0 && (
        <>
          {' '}
          {waiting} card{plural(waiting)} need{waiting === 1 ? 's' : ''} a little more time before{' '}
          {waiting === 1 ? 'it reappears' : 'they reappear'}.
        </>
      )}
      {dueLater > 0 && (
        <>
          {' '}
          {dueLater} {waiting > 0 ? 'more ' : ''}card{plural(dueLater)} {dueLater === 1 ? 'is' : 'are'} due later today.
        </>
      )}{' '}
      Come back soon.
    </p>
  );
}
