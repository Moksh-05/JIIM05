import { db, type Exercise, type ExType } from './db';

const LIB_VERSION = 4;
const HOLD = /(plank|l-sit|dead hang|handstand hold|wall sit|hollow hold|front lever hold|isometric)/i;
const CALI = /(pull-?up|pullup|\bchin-?up|\bchinup|\bdip(s)?\b|push-?up|pushup|muscle-?up|dead hang|l-sit|plank|handstand|pistol|front lever|back lever|planche)/i;
const WEIGHTED_EQUIP = new Set(['machine', 'cable', 'barbell', 'dumbbell', 'kettlebells', 'e-z curl bar']);

export const isCalisthenicsName = (n: string) => CALI.test(n);
export function isTrueCalisthenics(ex: Pick<Exercise, 'name' | 'equipment' | 'type' | 'calisthenics'>) {
  if (/machine/i.test(ex.name) && !/assisted/i.test(ex.name)) return false;
  if (WEIGHTED_EQUIP.has(ex.equipment.toLowerCase()) && !/assisted/i.test(ex.name)) return false;
  return isCalisthenicsName(ex.name) || (ex.calisthenics === 1 && ex.type !== 'weight');
}

interface Raw {
  id: string; name: string; equipment: string; primary: string[]; secondary: string[];
  category: string; img: string[]; how: string[]; type?: ExType;
}

/** Load the bundled exercise library into IndexedDB once (and again when the library version changes). */
export async function ensureLibrary() {
  const v = await db.kv.get('libVersion');
  if (v?.value === LIB_VERSION) return;
  const res = await fetch('/exercises.json');
  const raw: Raw[] = await res.json();
  // older versions stored timed holds as rep exercises: fix the ones you never edited
  const old = await db.exercises.where('source').equals('library').toArray();
  for (const e of old) if (e.updatedAt === 0 && HOLD.test(e.name) && e.type !== 'hold') await db.exercises.update(e.id, { type: 'hold', calisthenics: 1 });
  const existing = new Set(old.map((e) => e.id));
  const recs: Exercise[] = raw
    .filter((r) => !existing.has(r.id))
    .map((r) => {
      const type: ExType = r.type ?? (HOLD.test(r.name) ? 'hold' : r.equipment === 'body only' && r.category !== 'cardio' ? 'bodyweight' : 'weight');
      return {
        id: r.id, name: r.name, type, equipment: r.equipment, primary: r.primary, secondary: r.secondary,
        source: 'library', calisthenics: type !== 'weight' && CALI.test(r.name) ? 1 : 0, archived: 0,
        img: r.img, how: r.how, updatedAt: 0, deleted: 0, dirty: 0,
      };
    });
  await db.exercises.bulkPut(recs);
  const cardioSeeds: { id: string; name: string; equipment: string }[] = [
    { id: 'lib:cardio_outdoor_run', name: 'Outdoor Run', equipment: 'body only' },
    { id: 'lib:cardio_treadmill_run', name: 'Treadmill Run', equipment: 'machine' },
    { id: 'lib:cardio_indoor_cycling', name: 'Indoor Cycling', equipment: 'machine' },
    { id: 'lib:cardio_stair_stepper', name: 'Stair Stepper', equipment: 'machine' },
    { id: 'lib:cardio_elliptical', name: 'Elliptical', equipment: 'machine' },
    { id: 'lib:cardio_rowing_machine', name: 'Rowing Machine', equipment: 'machine' },
    { id: 'lib:cardio_outdoor_cycling', name: 'Outdoor Cycling', equipment: 'other' },
    { id: 'lib:cardio_incline_walk', name: 'Incline Walk', equipment: 'machine' },
    { id: 'lib:cardio_jump_rope', name: 'Jump Rope', equipment: 'other' },
    { id: 'lib:cardio_swimming', name: 'Swimming', equipment: 'body only' },
  ];
  const allIds = new Set((await db.exercises.toArray()).map((e) => e.id));
  const missingCardio: Exercise[] = cardioSeeds
    .filter((c) => !allIds.has(c.id))
    .map((c) => ({
      id: c.id, name: c.name, type: 'cardio', equipment: c.equipment, primary: ['cardio'], secondary: [],
      source: 'library', calisthenics: 0, archived: 0, img: [], how: [], updatedAt: 0, deleted: 0, dirty: 0,
    }));
  if (missingCardio.length) await db.exercises.bulkPut(missingCardio);
  await db.kv.put({ key: 'libVersion', value: LIB_VERSION });
}

export const IMG_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

export const MUSCLE_GROUP: Record<string, string> = {
  chest: 'Chest', shoulders: 'Shoulders', triceps: 'Arms', biceps: 'Arms', forearms: 'Arms',
  lats: 'Back', 'middle back': 'Back', 'lower back': 'Back', traps: 'Back', neck: 'Back',
  abdominals: 'Core', quadriceps: 'Legs', hamstrings: 'Legs', glutes: 'Legs', calves: 'Legs',
  adductors: 'Legs', abductors: 'Legs', cardio: 'Cardio',
};
export const GROUPS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Cardio'];
export const MUSCLES = Object.keys(MUSCLE_GROUP);
