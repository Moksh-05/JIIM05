import type { Exercise, Unit, WSet } from './db';
import { bestSet, e1rm, working } from './progression';
import { fromKg, toKg } from './units';

/** Smallest sensible load jump: 2.5 kg / 5 lb for bars and machines, 2 kg / 5 lb for dumbbells and kettlebells. */
export function increment(ex: Pick<Exercise, 'equipment'>, unit: Unit): number {
  if (unit === 'lb') return toKg(5, 'lb');
  return /dumbbell|kettlebell/i.test(ex.equipment) ? 2 : 2.5;
}

export interface Target { weightKg: number | null; reps: number | null; seconds: number | null; why: string }

/**
 * Next-session target from last session's best set (double progression):
 * 2+ reps left in reserve -> add the smallest load jump at the same reps;
 * 1 rep left, 0, failure or not recorded -> same load, one more rep (or 5 s more for holds).
 * Bodyweight moves add a rep. Unilateral sets are read per side by the caller.
 */
export function nextTarget(prev: WSet[], ex: Exercise, unit: Unit): Target | null {
  const w = working(prev);
  if (!w.length || ex.type === 'cardio') return null;
  const top = bestSet(w, ex.type);
  if (!top) return null;
  if (ex.type === 'hold') return { weightKg: top.weightKg, reps: null, seconds: (top.seconds ?? 0) + 5, why: '5 s longer than last time' };
  const reps = top.reps ?? 0;
  if (ex.type === 'weight' && top.weightKg && (top.effort ?? 0) >= 2) {
    const inc = increment(ex, unit);
    const raw = top.weightKg + inc;
    // keep the suggestion on a loadable number in the unit the person uses
    const step = unit === 'lb' ? 5 : inc;
    const shown = Math.round(fromKg(raw, unit) / step) * step;
    return { weightKg: toKg(shown, unit), reps, seconds: null, why: '2+ reps were left last time, so add weight' };
  }
  return { weightKg: top.weightKg, reps: reps + 1, seconds: null, why: top.effort == null ? 'Beat last time by a rep' : 'Same load, one more rep' };
}

/** Warm-up ramp toward the first working weight: ~50% x 8, 70% x 5, 85% x 3 (fewer steps for light loads). */
export function warmupPlan(workKg: number, ex: Pick<Exercise, 'equipment'>, unit: Unit): { weightKg: number; reps: number }[] {
  const barKg = /barbell/i.test(ex.equipment) ? (unit === 'lb' ? toKg(45, 'lb') : 20) : 0;
  const step = unit === 'lb' ? 5 : 2.5;
  const round = (kg: number) => toKg(Math.max(step, Math.round(fromKg(kg, unit) / step) * step), unit);
  const steps: [number, number][] = workKg >= 60 ? [[0.5, 8], [0.7, 5], [0.85, 3]] : workKg >= 25 ? [[0.5, 8], [0.75, 4]] : [[0.6, 8]];
  const out = steps.map(([p, r]) => ({ weightKg: Math.max(barKg, round(workKg * p)), reps: r }));
  if (barKg && workKg > barKg * 2) out.unshift({ weightKg: barKg, reps: 10 });
  // drop duplicates and anything not lighter than the working weight
  return out.filter((s, i) => s.weightKg < workKg && (i === 0 || s.weightKg > out[i - 1].weightKg));
}

/** Estimated max reps at each load, and loads for common rep targets, from an estimated 1-rep max (Epley). */
export function repMaxTable(oneRm: number) {
  return [1, 2, 3, 5, 8, 10, 12].map((r) => ({ reps: r, kg: r === 1 ? oneRm : oneRm / (1 + r / 30) }));
}

export const bestE1rm = (sets: WSet[]) => Math.max(0, ...working(sets).map((s) => e1rm(s.weightKg, s.reps, s.effort) ?? 0)) || null;
