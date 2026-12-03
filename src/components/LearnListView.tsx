import { useEffect, useMemo, useState } from 'react';
import type { Card, Deck, View } from '../types';
import * as db from '../db';
import { checkAnswer } from '../grading';
import { gradeMulti, getAnswers, isMultiAnswer, splitFields, joinFields } from '../multiAnswer';
import { MultiInputs, WrongAnswerDisplay } from './MultiAnswer';
import { getLearnList, setLearnListCards } from '../learnLists';

interface RowState {
  values: string[];
  revealed: boolean;
  checked: boolean;
}

const inputClass =
  'w-full bg-surface-card rounded-lg px-3 py-2 text-text text-sm outline-none focus:ring-2 focus:ring-primary/50 placeholder:text-text-muted/50';

export function LearnListView({ listId, navigate }: { listId: string; navigate: (view: View) => void }) {
  const [loaded, setLoaded] = useState(false);
  const [listName, setListName] = useState('');
  const [decks, setDecks] = useState<Deck[]>([]);
  const [cardsByDeck, setCardsByDeck] = useState<Record<string, Card[]>>({});
  const [hardModes, setHardModes] = useState<Record<string, boolean>>({});
  const [ids, setIds] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [adding, setAdding] = useState(false);
  const [expandedDeck, setExpandedDeck] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<'all' | 'selected' | null>(null);

  useEffect(() => {
    (async () => {
      const allDecks = (await db.getAllDecks()).sort((a, b) => a.name.localeCompare(b.name));
      const entries = await Promise.all(
        allDecks.map(async (d) => ({
          id: d.id,
          cards: (await db.getCardsByDeck(d.id)).sort((a, b) => a.createdAt - b.createdAt),
          hard: await db.getSetting<boolean>(`hardMode:${d.id}`, false),
        })),
      );
      const list = await getLearnList(listId);
      if (!list) {
        navigate({ type: 'dashboard' }); // list was deleted
        return;
      }
      const saved = list.cardIds;
      const existing = new Set(entries.flatMap((e) => e.cards.map((c) => c.id)));
      const valid = saved.filter((id) => existing.has(id));
      if (valid.length !== saved.length) await setLearnListCards(listId, valid); // drop cards deleted from their deck

      setListName(list.name);
      setDecks(allDecks);
      setCardsByDeck(Object.fromEntries(entries.map((e) => [e.id, e.cards])));
      setHardModes(Object.fromEntries(entries.map((e) => [e.id, e.hard])));
      setIds(valid);
      setLoaded(true);
    })();
  }, [listId, navigate]);

  const cardById = useMemo(() => {
    const map = new Map<string, Card>();
    for (const list of Object.values(cardsByDeck)) for (const c of list) map.set(c.id, c);
    return map;
  }, [cardsByDeck]);

  const inList = useMemo(() => new Set(ids), [ids]);
  const listCards = ids.map((id) => cardById.get(id)).filter((c): c is Card => !!c);

  const saveIds = (next: string[]) => {
    setIds(next);
    setLearnListCards(listId, next);
  };

  const addCards = (cardIds: string[]) => {
    const fresh = cardIds.filter((id) => !inList.has(id));
    if (fresh.length > 0) saveIds([...ids, ...fresh]);
  };

  const removeCard = (id: string) => {
    saveIds(ids.filter((x) => x !== id));
    setRows((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const removeMany = (toRemove: Set<string>) => {
    saveIds(ids.filter((x) => !toRemove.has(x)));
    setRows((prev) => {
      const next = { ...prev };
      for (const id of toRemove) delete next[id];
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
    setConfirm(null);
  };

  const toggleSelected = (id: string) => {
    setConfirm(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getRow = (card: Card): RowState =>
    rows[card.id] ?? { values: Array(getAnswers(card).length).fill(''), revealed: false, checked: false };

  const updateRow = (card: Card, patch: Partial<RowState>) => {
    setRows((prev) => ({ ...prev, [card.id]: { ...getRow(card), ...patch } }));
  };

  if (!loaded) {
    return <div className="flex items-center justify-center h-screen text-text-muted">Loading...</div>;
  }

  return (
    <div className="min-h-screen p-6 max-w-4xl mx-auto">
      <header className="mb-6">
        <button
          onClick={() => navigate({ type: 'dashboard' })}
          className="text-text-muted hover:text-text text-sm mb-3 inline-flex items-center gap-1 transition-colors"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          Back to lists
        </button>
        <h1 className="text-2xl font-bold">{listName}</h1>
      </header>

      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-sm text-text-muted">
          {listCards.length} word{listCards.length !== 1 ? 's' : ''}
        </p>
        <div className="flex items-center gap-2">
          {listCards.length > 0 && !selectMode && (
            confirm === 'all' ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-danger">Delete all {listCards.length}?</span>
                <button
                  onClick={() => { removeMany(new Set(ids)); setConfirm(null); }}
                  className="text-danger text-xs px-3 py-1.5 rounded-full bg-danger/20 hover:bg-danger/30 font-medium transition-colors"
                >
                  Yes
                </button>
                <button onClick={() => setConfirm(null)} className="text-text-muted hover:text-text text-xs px-2 py-1.5 transition-colors">
                  No
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={() => { setSelectMode(true); setAdding(false); }}
                  className="bg-surface-light border border-primary text-primary px-3 py-2 rounded-full text-sm font-medium transition-colors shadow-sm hover:bg-primary/10"
                >
                  Select
                </button>
                <button
                  onClick={() => setConfirm('all')}
                  className="bg-surface-light border border-danger text-danger px-3 py-2 rounded-full text-sm font-medium transition-colors shadow-sm hover:bg-danger/10"
                >
                  Delete all
                </button>
              </>
            )
          )}
          <button
            onClick={() => { setAdding((a) => !a); setExpandedDeck(null); setPicked(new Set()); exitSelectMode(); }}
            className="bg-primary hover:bg-primary-hover text-white px-4 py-2 rounded-full font-medium transition-colors shadow-sm text-sm"
          >
            {adding ? 'Done' : '+ Add words'}
          </button>
        </div>
      </div>

      {/* Select-multiple bar */}
      {selectMode && (
        <div className="flex items-center justify-between bg-surface-light rounded-2xl shadow-sm px-4 py-2.5 mb-3">
          <div className="flex items-center gap-3 text-sm">
            <button
              onClick={() => {
                setConfirm(null);
                setSelected(selected.size === listCards.length ? new Set() : new Set(listCards.map((c) => c.id)));
              }}
              className="text-primary font-medium hover:underline"
            >
              {selected.size === listCards.length && listCards.length > 0 ? 'Deselect all' : 'Select all'}
            </button>
            <span className="text-text-muted">{selected.size} selected</span>
          </div>
          <div className="flex items-center gap-2">
            {confirm === 'selected' ? (
              <>
                <span className="text-xs font-medium text-danger">Delete {selected.size} word{selected.size !== 1 ? 's' : ''}?</span>
                <button
                  onClick={() => { removeMany(selected); exitSelectMode(); }}
                  className="text-danger text-xs px-3 py-1.5 rounded-full bg-danger/20 hover:bg-danger/30 font-medium transition-colors"
                >
                  Yes
                </button>
                <button onClick={() => setConfirm(null)} className="text-text-muted hover:text-text text-xs px-2 py-1.5 transition-colors">
                  No
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setConfirm('selected')}
                  disabled={selected.size === 0}
                  className="text-danger text-xs px-3 py-1.5 rounded-full bg-danger/20 hover:bg-danger/30 font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Delete{selected.size > 0 ? ` (${selected.size})` : ''}
                </button>
                <button onClick={exitSelectMode} className="text-text-muted hover:text-text text-xs px-2 py-1.5 transition-colors">
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add words panel */}
      {adding && (
        <div className="bg-surface-light rounded-2xl shadow-sm p-4 mb-4 space-y-2">
          <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wider">Add words from a deck</h3>
          {decks.length === 0 && <p className="text-sm text-text-muted">You don't have any decks yet.</p>}
          {decks.map((deck) => {
            const cards = cardsByDeck[deck.id] ?? [];
            const already = cards.filter((c) => inList.has(c.id)).length;
            const allAdded = cards.length > 0 && already === cards.length;
            const expanded = expandedDeck === deck.id;
            return (
              <div key={deck.id} className="bg-surface-card rounded-xl p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{deck.name}</p>
                    <p className="text-xs text-text-muted">
                      {cards.length} card{cards.length !== 1 ? 's' : ''}
                      {already > 0 && ` · ${already} in your list`}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => addCards(cards.map((c) => c.id))}
                      disabled={cards.length === 0 || allAdded}
                      className="bg-surface-light border border-primary text-primary px-3 py-1.5 rounded-full text-xs font-medium transition-colors shadow-sm hover:bg-primary/10 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {allAdded ? 'All added' : 'Add whole deck'}
                    </button>
                    <button
                      onClick={() => { setExpandedDeck(expanded ? null : deck.id); setPicked(new Set()); }}
                      disabled={cards.length === 0 || allAdded}
                      className="bg-surface-light border border-primary text-primary px-3 py-1.5 rounded-full text-xs font-medium transition-colors shadow-sm hover:bg-primary/10 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {expanded ? 'Close' : 'Choose cards'}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <button
                        onClick={() => {
                          const selectable = cards.filter((c) => !inList.has(c.id)).map((c) => c.id);
                          setPicked(picked.size === selectable.length ? new Set() : new Set(selectable));
                        }}
                        className="text-primary font-medium hover:underline"
                      >
                        {picked.size === cards.filter((c) => !inList.has(c.id)).length ? 'Deselect all' : 'Select all'}
                      </button>
                      <button
                        onClick={() => { addCards([...picked]); setPicked(new Set()); setExpandedDeck(null); }}
                        disabled={picked.size === 0}
                        className="bg-primary hover:bg-primary-hover text-white px-3 py-1.5 rounded-full font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Add {picked.size > 0 ? picked.size : ''} selected
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1">
                      {cards.map((card) => {
                        const added = inList.has(card.id);
                        return (
                          <label
                            key={card.id}
                            className={`flex items-center gap-2 bg-surface-light rounded-lg px-3 py-2 text-sm ${added ? 'opacity-50' : 'cursor-pointer hover:bg-surface-light/70'}`}
                          >
                            <input
                              type="checkbox"
                              checked={added || picked.has(card.id)}
                              disabled={added}
                              onChange={() => {
                                const next = new Set(picked);
                                if (next.has(card.id)) next.delete(card.id);
                                else next.add(card.id);
                                setPicked(next);
                              }}
                              className="accent-primary"
                            />
                            <span className="flex-1 min-w-0 truncate">{card.front}</span>
                            <span className="text-text-muted truncate max-w-[40%]">{card.back}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* The learning table */}
      {listCards.length === 0 ? (
        <div className="text-center py-16">
          <h2 className="text-xl font-semibold mb-2">Nothing to learn yet</h2>
          <p className="text-text-muted">Press "+ Add words" to pick words from your decks</p>
        </div>
      ) : (
        <div className="bg-surface-light rounded-2xl shadow-sm overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_2.25rem] gap-3 px-4 py-2.5 bg-surface-card/60 text-xs font-semibold text-text-muted uppercase tracking-wider">
            <span>Word</span>
            <span>Your answer</span>
            <span />
          </div>
          {listCards.map((card) => {
            const row = getRow(card);
            const multi = isMultiAnswer(card);
            const answers = getAnswers(card);
            const hard = hardModes[card.deckId] ?? false;
            const values = splitFields(joinFields(row.values), answers.length);
            const grade = row.checked && multi ? gradeMulti(values, answers, hard) : null;
            const correct = row.checked && (multi ? !!grade?.allCorrect : checkAnswer(values[0], card.back, hard));

            const check = () => {
              if (values.every((v) => v.trim() === '')) return;
              updateRow(card, { checked: true });
            };

            return (
              <div
                key={card.id}
                className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_2.25rem] gap-3 px-4 py-3 border-t border-surface-card/60 items-start ${
                  row.checked ? (correct ? 'bg-success/10' : 'bg-primary/5') : ''
                } ${selectMode && selected.has(card.id) ? 'ring-2 ring-inset ring-primary/60' : ''}`}
              >
                {/* Word */}
                <div className="flex items-start gap-2 min-w-0">
                  {selectMode && (
                    <input
                      type="checkbox"
                      checked={selected.has(card.id)}
                      onChange={() => toggleSelected(card.id)}
                      className="accent-primary w-4 h-4 mt-2 shrink-0"
                    />
                  )}
                  <p className="font-medium whitespace-pre-wrap pt-1.5 min-w-0">{card.front}</p>
                </div>

                {/* Answer */}
                <div className="space-y-2 min-w-0">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      {multi ? (
                        <MultiInputs
                          values={values}
                          onChange={(v) => updateRow(card, { values: v, checked: false })}
                          onSubmit={check}
                          showHint={false}
                          autoFocus={false}
                          className={inputClass}
                        />
                      ) : (
                        <input
                          type="text"
                          value={values[0]}
                          placeholder="Type the answer..."
                          onChange={(e) => updateRow(card, { values: [e.target.value], checked: false })}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } }}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          className={inputClass}
                        />
                      )}
                    </div>
                    <button
                      onClick={() => updateRow(card, { revealed: !row.revealed })}
                      title={row.revealed ? 'Hide answer' : 'Reveal answer'}
                      aria-label={row.revealed ? 'Hide answer' : 'Reveal answer'}
                      className={`w-9 h-9 shrink-0 flex items-center justify-center rounded-lg border border-primary transition-colors ${
                        row.revealed ? 'bg-primary text-white' : 'bg-surface-light text-primary hover:bg-primary/10'
                      }`}
                    >
                      {row.revealed ? (
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
                      ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                      )}
                    </button>
                    <button
                      onClick={check}
                      className="h-9 px-3 shrink-0 bg-primary hover:bg-primary-hover text-white rounded-lg text-sm font-medium transition-colors"
                    >
                      Check
                    </button>
                  </div>

                  {row.revealed && (
                    <div className="text-sm text-primary font-medium space-y-0.5">
                      {answers.map((a, i) => (
                        <p key={i} className="whitespace-pre-wrap">{a}</p>
                      ))}
                    </div>
                  )}

                  {row.checked && (
                    <div className="space-y-1">
                      {multi && grade ? (
                        <>
                          {grade.pairs.map((pair, i) =>
                            pair.correct ? (
                              <p key={i} className="text-sm text-success">✓ {pair.typed}</p>
                            ) : (
                              <div key={i} className="space-y-0.5">
                                <WrongAnswerDisplay typed={pair.typed} expected={pair.expected} hardMode={hard} compact />
                              </div>
                            ),
                          )}
                          <p className={`text-xs font-semibold ${grade.allCorrect ? 'text-success' : 'text-primary'}`}>
                            {grade.allCorrect ? 'Correct!' : `${grade.correctCount} of ${answers.length} correct`}
                          </p>
                        </>
                      ) : correct ? (
                        <p className="text-sm text-success font-semibold">✓ Correct!</p>
                      ) : (
                        <WrongAnswerDisplay typed={values[0]} expected={card.back} hardMode={hard} compact />
                      )}
                    </div>
                  )}
                </div>

                {/* Remove from list */}
                <button
                  onClick={() => removeCard(card.id)}
                  className="text-text-muted hover:text-danger p-1.5 mt-0.5 transition-colors"
                  title="Remove from Learn list"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
