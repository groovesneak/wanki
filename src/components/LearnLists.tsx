import { useEffect, useState } from 'react';
import type { View } from '../types';
import * as db from '../db';
import {
  getLearnLists, createLearnList, renameLearnList, deleteLearnList, type LearnListData,
} from '../learnLists';

/** Home screen for Learn mode: your learn lists, like decks in Study mode. */
export function LearnLists({ navigate }: { navigate: (view: View) => void }) {
  const [lists, setLists] = useState<LearnListData[]>([]);
  const [existingCards, setExistingCards] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  const [showInput, setShowInput] = useState(false);
  const [newName, setNewName] = useState('');

  const load = async () => {
    const decks = await db.getAllDecks();
    const ids = new Set<string>();
    for (const d of decks) for (const c of await db.getCardsByDeck(d.id)) ids.add(c.id);
    return { ids, lists: await getLearnLists() };
  };

  const apply = (data: { ids: Set<string>; lists: LearnListData[] }) => {
    setExistingCards(data.ids);
    setLists(data.lists);
    setLoaded(true);
  };

  const refresh = async () => apply(await load());

  useEffect(() => {
    let alive = true;
    load().then((data) => { if (alive) apply(data); });
    return () => { alive = false; };
  }, []);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    await createLearnList(name);
    setNewName('');
    setShowInput(false);
    await refresh();
  };

  if (!loaded) {
    return <div className="text-center text-text-muted py-16">Loading...</div>;
  }

  return (
    <div>
      <div className="flex justify-end mb-3">
        <button
          onClick={() => setShowInput(true)}
          className="bg-primary hover:bg-primary-hover text-white px-4 py-2 rounded-full font-medium transition-colors shadow-sm text-sm"
        >
          + New List
        </button>
      </div>

      {showInput && (
        <div className="flex gap-2 mb-4">
          <input
            autoFocus
            type="text"
            placeholder="List name..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
              if (e.key === 'Escape') { setShowInput(false); setNewName(''); }
            }}
            className="flex-1 bg-surface-card rounded-xl px-4 py-2 text-text outline-none focus:ring-2 focus:ring-primary/50"
          />
          <button
            onClick={handleCreate}
            className="bg-primary hover:bg-primary-hover text-white px-4 py-2 rounded-lg font-medium transition-colors"
          >
            Create
          </button>
          <button
            onClick={() => { setShowInput(false); setNewName(''); }}
            className="text-text-muted hover:text-text px-3 py-2 transition-colors"
          >
            Cancel
          </button>
        </div>
      )}

      {lists.length === 0 ? (
        <div className="text-center py-20">
          <h2 className="text-xl font-semibold mb-2">No learn lists yet</h2>
          <p className="text-text-muted">Create a list, then add words from your decks to practise</p>
        </div>
      ) : (
        <div className="space-y-3">
          {lists.map((list) => (
            <LearnListCard
              key={list.id}
              list={list}
              wordCount={list.cardIds.filter((id) => existingCards.has(id)).length}
              onOpen={() => navigate({ type: 'learnList', listId: list.id })}
              onRename={async (name) => { await renameLearnList(list.id, name); await refresh(); }}
              onDelete={async () => { await deleteLearnList(list.id); await refresh(); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function LearnListCard({
  list,
  wordCount,
  onOpen,
  onRename,
  onDelete,
}: {
  list: LearnListData;
  wordCount: number;
  onOpen: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState(list.name);

  return (
    <div className="bg-surface-light rounded-2xl p-5 hover:bg-surface-card/60 transition-colors group shadow-sm">
      <div className="flex items-center justify-between">
        <button onClick={renaming ? undefined : onOpen} className="flex-1 text-left min-w-0">
          {renaming ? (
            <input
              autoFocus
              type="text"
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const name = renameVal.trim();
                  if (name) onRename(name);
                  setRenaming(false);
                } else if (e.key === 'Escape') {
                  setRenameVal(list.name);
                  setRenaming(false);
                }
              }}
              onBlur={() => {
                const name = renameVal.trim();
                if (name && name !== list.name) onRename(name);
                setRenaming(false);
              }}
              onClick={(e) => e.stopPropagation()}
              className="text-lg font-semibold bg-surface-card rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-primary/50 w-full"
            />
          ) : (
            <h3 className="text-lg font-semibold truncate">{list.name}</h3>
          )}
          <p className="text-sm text-text-muted mt-1">
            <span className="text-primary font-medium">
              {wordCount} word{wordCount !== 1 ? 's' : ''}
            </span>
          </p>
        </button>
        <div className="flex items-center gap-2 ml-4">
          <button
            onClick={onOpen}
            className="bg-primary hover:bg-primary-hover text-white px-4 py-2 rounded-full text-sm font-medium transition-colors shadow-sm"
          >
            Learn
          </button>
          {confirming ? (
            <div className="relative flex items-center gap-1">
              <span className="absolute -top-4 left-0 right-0 text-center text-xs font-medium text-primary">Delete?</span>
              <button
                onClick={onDelete}
                className="bg-surface-light border border-primary text-primary px-3 py-2 rounded-full text-xs font-medium transition-colors shadow-sm hover:bg-primary hover:text-white"
              >
                Yes
              </button>
              <button
                onClick={() => setConfirming(false)}
                className="bg-surface-light border border-primary text-primary px-3 py-2 rounded-full text-xs font-medium transition-colors shadow-sm hover:bg-primary hover:text-white"
              >
                No
              </button>
            </div>
          ) : (
            <div className="flex gap-0.5">
              <button
                onClick={() => { setRenameVal(list.name); setRenaming(true); }}
                className="opacity-0 group-hover:opacity-100 text-text-muted hover:text-primary p-2 transition-all"
                title="Rename list"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
              </button>
              <button
                onClick={() => setConfirming(true)}
                className="opacity-0 group-hover:opacity-100 text-text-muted hover:text-danger p-2 transition-all"
                title="Delete list"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
