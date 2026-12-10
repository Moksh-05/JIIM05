import type { Exercise, Side, WSet } from './db';

/** Names that are normally trained one side at a time. A per-exercise setting overrides this. */
const UNI_NAME = /(single|one)[ -]?(arm|leg|hand)|unilateral|bulgarian|split squat|pistol|step[ -]?up|concentration curl|suitcase|\b1[ -]?arm|\blunge/i;
/** "Alternating" moves swap sides inside one set, so they are not logged per side. */
const NOT_UNI = /alternating|alternate|walking lunge|jump|sprint|pass through|side split|swings?\b|turkish/i;

export function isUnilateral(ex: Pick<Exercise, 'name' | 'unilateral'> | undefined | null): boolean {
  if (!ex) return false;
  if (ex.unilateral != null) return ex.unilateral === 1;
  return UNI_NAME.test(ex.name) && !NOT_UNI.test(ex.name);
}

export const SIDE_LABEL: Record<Side, string> = { L: 'Left', R: 'Right' };

/** Left row before right row inside one set. */
export const sideRank = (s: Pick<WSet, 'side'>) => (s.side === 'R' ? 1 : 0);

/** Order sets by position, left before right. */
export const bySetOrder = (a: WSet, b: WSet) => a.order - b.order || sideRank(a) - sideRank(b);

/** Sets of the other side that belong to the same logical set. */
export const mateOf = (s: WSet, all: WSet[]) => (s.pair ? all.find((o) => o.pair === s.pair && o.id !== s.id && !o.deleted) : undefined);
