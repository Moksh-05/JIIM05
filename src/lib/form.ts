import type { SessionExercise, WSet } from './db';
import { avgForm, bySession } from './progression';

/** Form quality of a set: 1 poor, 2 ok, 3 good. Undefined or null = not rated (all older sets). */
export type Form = 1 | 2 | 3;
export const FORM_LABEL: Record<Form, string> = { 1: 'Poor', 2: 'OK', 3: 'Good' };

/** Things that go wrong, tagged per set. The regex finds the same problems in free-text notes. */
export const FORM_ISSUES: { id: string; label: string; re: RegExp }[] = [
  { id: 'swing', label: 'Swinging / momentum', re: /swing|momentum|jerk|bounc|cheat|kip/i },
  { id: 'partial', label: 'Short range', re: /partial|half rep|short range|shallow|not deep|didn'?t go (all the way|deep|low)|cut (it )?short|rom\b/i },
  { id: 'back', label: 'Back rounding / arching', re: /round(ed|ing)? (my |the )?(back|spine)|back round|arch(ed|ing)?|lower back|low back|hyperext/i },
  { id: 'knees', label: 'Knees caving', re: /knee.{0,12}(cav|in\b|valgus|collaps)|cav(e|ing).{0,8}knee/i },
  { id: 'elbows', label: 'Elbows flaring', re: /elbow.{0,12}(flar|out|drift|forward)|flar(e|ing).{0,8}elbow/i },
  { id: 'shoulders', label: 'Shoulders shrugging / rolling', re: /shrug|shoulders?.{0,10}(roll|forward|up|hik|rounded)|rolled shoulder/i },
  { id: 'balance', label: 'Lost balance / wobble', re: /balanc|wobbl|unstable|shak(y|ing)|lean(ed|ing)? (to|over)|tipp/i },
  { id: 'fast', label: 'Too fast / no control', re: /too fast|rushed|rushing|dropp?ed (it|the)|no control|sloppy|uncontrol|lost control/i },
  { id: 'hips', label: 'Hips sagging / rising', re: /hips?.{0,12}(sag|drop|rise|rising|shot up|up first)|sag(ged|ging)|butt (rose|up|shot)/i },
  { id: 'grip', label: 'Grip gave out', re: /grip|straps?\b|slipp/i },
  { id: 'pain', label: 'Pain / discomfort', re: /\bpain|hurt|twinge|pinch|sore joint|strain|ach(e|ing)\b|discomfort|tweak/i },
  { id: 'uneven', label: 'Uneven sides', re: /uneven|one side|asymmetr|favou?r(ed|ing)|weaker side|lopsid/i },
];
const ISSUE = new Map(FORM_ISSUES.map((i) => [i.id, i]));
export const issueLabel = (id: string) => ISSUE.get(id)?.label ?? id;

/** Issue ids mentioned in a free-text note. Simple keyword matching, runs offline. */
export function issuesInNote(text: string | undefined | null): string[] {
  if (!text) return [];
  return FORM_ISSUES.filter((i) => i.re.test(text)).map((i) => i.id);
}

export interface FormPoint { sessionId: string; date: number; form: number }

/** Average form per session, oldest first. Sessions without ratings are skipped. */
export function formTrend(sets: WSet[]): FormPoint[] {
  const out: FormPoint[] = [];
  for (const g of bySession(sets)) {
    const f = avgForm(g.sets);
    if (f != null) out.push({ sessionId: g.sessionId, date: g.date, form: Math.round(f * 100) / 100 });
  }
  return out;
}

export interface RecurringIssue { id: string; label: string; sessions: number; of: number; lastDate: number; recent: boolean }

/** Issues per exercise from set tags and note text, counted in sessions. Recurring = seen in 2+ sessions. */
export function recurringIssues(sets: WSet[], sxs: SessionExercise[]): { issues: RecurringIssue[]; notes: { date: number; text: string }[]; sessions: number } {
  const groups = bySession(sets);
  const dateOf = new Map(groups.map((g) => [g.sessionId, g.date]));
  const seen = new Map<string, Map<string, number>>(); // issue -> sessionId -> date
  const add = (id: string, sid: string) => {
    const d = dateOf.get(sid);
    if (d == null) return;
    if (!seen.has(id)) seen.set(id, new Map());
    seen.get(id)!.set(sid, d);
  };
  for (const s of sets) if (!s.deleted) for (const id of s.issues ?? []) add(id, s.sessionId);
  const notes: { date: number; text: string }[] = [];
  for (const x of sxs) {
    if (x.deleted || !x.note?.trim()) continue;
    const d = dateOf.get(x.sessionId);
    if (d == null) continue;
    notes.push({ date: d, text: x.note.trim() });
    for (const id of issuesInNote(x.note)) add(id, x.sessionId);
  }
  const lastThree = new Set(groups.slice(-3).map((g) => g.sessionId));
  const issues = [...seen].map(([id, m]) => ({
    id, label: issueLabel(id), sessions: m.size, of: groups.length, lastDate: Math.max(...m.values()),
    recent: [...m.keys()].some((k) => lastThree.has(k)),
  })).sort((a, b) => b.sessions - a.sessions || b.lastDate - a.lastDate);
  return { issues, notes: notes.sort((a, b) => b.date - a.date), sessions: groups.length };
}
