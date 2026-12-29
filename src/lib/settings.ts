import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Unit } from './db';

export interface Settings {
  unit: Unit;
  restOn: boolean;
  restSec: number;
  cards: { id: string; on: boolean }[];
  weeklyGoal: number;
  restSound: boolean;
  keepAwake: boolean;
  restNotify: boolean;
}

export const CARD_NAMES: Record<string, string> = {
  week: 'This week',
  rate: 'Progression rate',
  muscles: 'Weekly sets per muscle',
  stalled: 'Stalled exercises',
  bodyweight: 'Body weight',
  cali: 'Calisthenics',
  recent: 'Recent workouts',
};

export const DEFAULTS: Settings = {
  unit: 'kg',
  restOn: true,
  restSec: 120,
  cards: Object.keys(CARD_NAMES).map((id) => ({ id, on: true })),
  weeklyGoal: 4,
  restSound: true,
  keepAwake: true,
  restNotify: false,
};

export function useSettings(): Settings {
  const v = useLiveQuery(() => db.kv.get('settings'), []);
  const s = { ...DEFAULTS, ...((v?.value as Partial<Settings>) ?? {}) };
  // add cards introduced in later versions
  for (const id of Object.keys(CARD_NAMES)) if (!s.cards.find((c) => c.id === id)) s.cards = [...s.cards, { id, on: true }];
  return s;
}

export async function updateSettings(p: Partial<Settings>) {
  const cur = ((await db.kv.get('settings'))?.value as Partial<Settings>) ?? {};
  await db.kv.put({ key: 'settings', value: { ...DEFAULTS, ...cur, ...p } });
}
