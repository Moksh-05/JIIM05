import Dexie, { type Table } from 'dexie';

export type ExType = 'weight' | 'bodyweight' | 'hold' | 'cardio';
export type SetKind = 'warmup' | 'working' | 'drop';
/** Effort: reps that could still have been done. -1 = Failure. null = not recorded. */
export type Effort = 2 | 1 | 0 | -1 | null;
export type Unit = 'kg' | 'lb';
export type Side = 'L' | 'R';

interface Synced {
  id: string;
  updatedAt: number;
  deleted: 0 | 1;
  dirty: 0 | 1;
}

export interface Exercise extends Synced {
  name: string;
  type: ExType;
  equipment: string;
  primary: string[];
  secondary: string[];
  source: 'library' | 'custom';
  calisthenics: 0 | 1;
  archived: 0 | 1;
  /** Log left and right separately. Undefined = decided by the exercise name (see lib/unilateral.ts). */
  unilateral?: 0 | 1;
  img?: string[];
  how?: string[];
  importBatch?: string;
}

export interface TemplateItem {
  exerciseId: string;
  sets: number;
  restSec?: number;
}

export interface Template extends Synced {
  name: string;
  items: TemplateItem[];
  order: number;
  /** Weekly schedule: 0 = Monday ... 6 = Sunday. */
  days?: number[];
}

export interface Session extends Synced {
  name: string;
  templateId?: string | null;
  startedAt: number;
  endedAt: number | null;
  source: 'live' | 'backfill' | 'import';
  notes?: string;
  importBatch?: string;
}

export interface SessionExercise extends Synced {
  sessionId: string;
  exerciseId: string;
  order: number;
  note?: string;
  group?: string | null; // superset group
  unit: Unit;
  restSec?: number;
  importBatch?: string;
}

export interface WSet extends Synced {
  sxId: string;
  sessionId: string;
  exerciseId: string;
  date: number; // session start, denormalised for queries
  order: number;
  kind: SetKind;
  weightKg: number | null; // load (weight ex) or added load (bodyweight/hold; negative = assistance)
  reps: number | null;
  seconds: number | null;
  distanceKm?: number | null;
  effort: Effort;
  unit: Unit;
  done: 0 | 1;
  /** Unilateral exercises: which side this row is. Null/undefined for ordinary sets. */
  side?: Side | null;
  /** Shared by the left and right rows of one set. */
  pair?: string | null;
  /** Form quality: 1 poor, 2 ok, 3 good. Undefined or null = not rated. */
  form?: 1 | 2 | 3 | null;
  /** Tagged form problems (ids from lib/form.ts). */
  issues?: string[];
  importBatch?: string;
}

export interface Metric extends Synced {
  date: number;
  source: 'manual' | 'scan';
  weightKg?: number | null;
  heightCm?: number | null;
  neckCm?: number | null;
  waistCm?: number | null;
  hipsCm?: number | null;
  bodyFatPct?: number | null;
  muscleKg?: number | null;
  extra?: { label: string; value: number; unit: string }[];
  note?: string;
}

export interface Goal extends Synced {
  exerciseId: string;
  metric: 'reps' | 'added' | 'hold';
  target: number;
}

export interface AiNote extends Synced {
  scope: string; // 'session:<id>' | 'trend:<date>'
  text: string;
  createdAt: number;
}

export interface KV {
  key: string;
  value: unknown;
}

class AppDB extends Dexie {
  exercises!: Table<Exercise, string>;
  templates!: Table<Template, string>;
  sessions!: Table<Session, string>;
  sx!: Table<SessionExercise, string>;
  sets!: Table<WSet, string>;
  metrics!: Table<Metric, string>;
  goals!: Table<Goal, string>;
  ai!: Table<AiNote, string>;
  kv!: Table<KV, string>;

  constructor() {
    super('jiim');
    this.version(1).stores({
      exercises: 'id, name, source, calisthenics, dirty, deleted',
      templates: 'id, order, dirty, deleted',
      sessions: 'id, startedAt, endedAt, dirty, deleted, importBatch',
      sx: 'id, sessionId, exerciseId, dirty, deleted, importBatch',
      sets: 'id, sxId, sessionId, exerciseId, date, dirty, deleted, importBatch',
      metrics: 'id, date, dirty, deleted',
      goals: 'id, exerciseId, dirty, deleted',
      ai: 'id, scope, dirty, deleted',
      kv: 'key',
    });
  }
}

export const db = new AppDB();

export const SYNCED_TABLES = ['exercises', 'templates', 'sessions', 'sx', 'sets', 'metrics', 'goals', 'ai'] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

export const uid = () => crypto.randomUUID();

type Tbl = Table<any, string>;
const t = (name: SyncedTable): Tbl => (db as any)[name];

/** Create or update a record locally and mark it for sync. */
export async function save<T extends Record<string, any>>(table: SyncedTable, rec: T): Promise<T & Synced> {
  const full = { deleted: 0, ...rec, id: (rec.id as string | undefined) ?? uid(), updatedAt: Date.now(), dirty: 1 } as unknown as T & Synced;
  await t(table).put(full);
  scheduleSync();
  return full;
}

export async function patch(table: SyncedTable, id: string, changes: Record<string, unknown>) {
  await t(table).update(id, { ...changes, updatedAt: Date.now(), dirty: 1 });
  scheduleSync();
}

export async function remove(table: SyncedTable, id: string) {
  await t(table).update(id, { deleted: 1, updatedAt: Date.now(), dirty: 1 });
  scheduleSync();
}

export const alive = <T extends { deleted: 0 | 1 }>(r: T) => !r.deleted;

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const r = await db.kv.get(key);
  return r ? (r.value as T) : fallback;
}
export const setKV = (key: string, value: unknown) => db.kv.put({ key, value });

// Sync hook is injected by sync.ts to avoid a circular import.
let syncHook: (() => void) | null = null;
export const setSyncHook = (fn: () => void) => (syncHook = fn);
let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync() {
  clearTimeout(timer);
  timer = setTimeout(() => syncHook?.(), 4000);
}
