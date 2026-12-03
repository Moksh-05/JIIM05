import type { Unit } from './db';

export const LB = 0.45359237;

export const toKg = (v: number, unit: Unit) => (unit === 'lb' ? v * LB : v);
export const fromKg = (kg: number, unit: Unit) => (unit === 'lb' ? kg / LB : kg);

/** Value for an input field: exact round-trip of what was typed, trimmed to 2 dp. */
export const inputVal = (kg: number | null, unit: Unit) =>
  kg == null ? '' : String(Math.round(fromKg(kg, unit) * 100) / 100);

/** Display value: 1 dp for kg, whole numbers for lb (half when needed). */
export function fmtW(kg: number | null | undefined, unit: Unit, withUnit = true): string {
  if (kg == null) return '';
  const v = fromKg(kg, unit);
  const r = unit === 'lb' ? Math.round(v * 2) / 2 : Math.round(v * 10) / 10;
  return withUnit ? `${r} ${unit}` : String(r);
}

export const fmtNum = (n: number | null | undefined, dp = 1) =>
  n == null ? '' : String(Math.round(n * 10 ** dp) / 10 ** dp);
