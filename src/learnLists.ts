import * as db from './db';

/** A named list of words to practise in Learn mode. Words are references to existing cards. */
export interface LearnListData {
  id: string;
  name: string;
  createdAt: number;
  cardIds: string[];
}

const KEY = 'learnLists';
const LEGACY_KEY = 'learnList'; // the earlier single, unnamed list

export async function getLearnLists(): Promise<LearnListData[]> {
  const saved = await db.getSetting<LearnListData[] | null>(KEY, null);
  if (saved) return saved;

  // One-time move of the old single list into a named list, so nothing is lost
  const legacy = await db.getSetting<string[]>(LEGACY_KEY, []);
  if (legacy.length > 0) {
    const migrated: LearnListData = {
      id: crypto.randomUUID(),
      name: 'My learn list',
      createdAt: Date.now(),
      cardIds: legacy,
    };
    await db.setSetting(KEY, [migrated]);
    return [migrated];
  }
  return [];
}

async function saveAll(lists: LearnListData[]): Promise<void> {
  await db.setSetting(KEY, lists);
}

export async function getLearnList(id: string): Promise<LearnListData | undefined> {
  return (await getLearnLists()).find((l) => l.id === id);
}

export async function createLearnList(name: string): Promise<LearnListData> {
  const lists = await getLearnLists();
  const list: LearnListData = { id: crypto.randomUUID(), name, createdAt: Date.now(), cardIds: [] };
  await saveAll([...lists, list]);
  return list;
}

export async function renameLearnList(id: string, name: string): Promise<void> {
  const lists = await getLearnLists();
  await saveAll(lists.map((l) => (l.id === id ? { ...l, name } : l)));
}

export async function deleteLearnList(id: string): Promise<void> {
  const lists = await getLearnLists();
  await saveAll(lists.filter((l) => l.id !== id));
}

export async function setLearnListCards(id: string, cardIds: string[]): Promise<void> {
  const lists = await getLearnLists();
  await saveAll(lists.map((l) => (l.id === id ? { ...l, cardIds } : l)));
}
