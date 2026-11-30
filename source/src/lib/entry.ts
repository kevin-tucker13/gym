import type { EntryLog, SessionLog, SetLog, Side } from '../types';
import { fmtSeconds } from './util';

export function sideCount(e: Pick<EntryLog, 'sides' | 'sideList'>): number {
  if (e.sideList && e.sideList.length) return e.sideList.length;
  return e.sides === 'lr' ? 2 : 1;
}

export function requiredSets(e: Pick<EntryLog, 'prescription' | 'sides' | 'sideList'>): number {
  return e.prescription.sets * sideCount(e);
}

export function entryProgress(e: EntryLog) {
  const done = e.sets.filter((s) => s.done).length;
  const required = requiredSets(e);
  return { done, required, complete: !!e.skipped || done >= required };
}

/** Entries that count towards completion (excludes optional work and proposed exercises not yet approved). */
export function countedEntries(log: SessionLog): EntryLog[] {
  return log.entries.filter((e) => !e.optional && !(e.role === 'proposed' && !e.approvalGranted));
}

export function sessionProgress(log: SessionLog) {
  const entries = countedEntries(log);
  const complete = entries.filter((e) => entryProgress(e).complete).length;
  return { complete, total: entries.length, ratio: entries.length ? complete / entries.length : 0 };
}

export function nextEntry(log: SessionLog): EntryLog | null {
  return countedEntries(log).find((e) => !entryProgress(e).complete) ?? null;
}

export function describeSets(sets: SetLog[], tracking: EntryLog['tracking']): string {
  const done = sets.filter((s) => s.done);
  if (!done.length) return '–';
  return done
    .map((s) => {
      const side = s.side ? `${s.side} ` : '';
      if (tracking === 'seconds') return `${side}${fmtSeconds(s.reps)}`;
      if (tracking === 'reps' || s.weight === null) return `${side}${s.reps ?? '–'}`;
      return `${side}${s.weight}×${s.reps ?? '–'}`;
    })
    .join(', ');
}

export function sideName(s: Side, perSide?: 'arm' | 'leg' | 'side'): string {
  if (perSide === 'arm') return s === 'L' ? 'Left arm' : 'Right arm';
  if (perSide === 'side') return s === 'L' ? 'Left side' : 'Right side';
  return s === 'L' ? 'Left leg' : 'Right leg';
}
