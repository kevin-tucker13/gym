import type { CheckIn, EntryLog, ExerciseDef, ISODate, MuscleGroup, SessionLog, SetLog, Side } from '../types';
import { LEG_MUSCLES, MUSCLE_GROUPS } from '../types';
import { addDays, startOfWeek } from './dates';
import { mean, roundKg, sum } from './util';

export const doneSets = (sets: SetLog[]) => sets.filter((s) => s.done);

export function setVolume(s: SetLog): number {
  return s.done && s.weight !== null && s.reps !== null ? s.weight * s.reps : 0;
}

export function entryVolume(e: EntryLog): number {
  return e.tracking === 'weight-reps' ? sum(e.sets.map(setVolume)) : 0;
}

/** Total kg × reps for the session (load-tracked exercises only). */
export function sessionVolume(log: SessionLog): number {
  return roundKg(sum(log.entries.map(entryVolume)));
}

export function sessionSetCount(log: SessionLog): number {
  return sum(log.entries.map((e) => doneSets(e.sets).length));
}

/** Epley estimate, only shown for 1–12 reps where it is reasonably stable. */
export function e1rm(weight: number, reps: number): number | null {
  if (reps < 1 || reps > 12 || weight <= 0) return null;
  return roundKg(reps === 1 ? weight : weight * (1 + reps / 30));
}

const completed = (logs: SessionLog[]) => logs.filter((l) => l.status === 'completed');

export interface HistoryPoint {
  date: ISODate;
  logId: string;
  entry: EntryLog;
  topWeight: number | null;
  topReps: number | null;
  volume: number;
  bestE1rm: number | null;
  /** Per-side top set for unilateral work. */
  sideTop: Partial<Record<Side, { weight: number | null; reps: number | null }>>;
  repsTotal: number;
}

export function exerciseHistory(logs: SessionLog[], exerciseId: string): HistoryPoint[] {
  const out: HistoryPoint[] = [];
  for (const log of completed(logs)) {
    for (const entry of log.entries) {
      if (entry.exerciseId !== exerciseId || entry.skipped) continue;
      const sets = doneSets(entry.sets);
      if (!sets.length) continue;
      const top = topSet(sets);
      const sideTop: HistoryPoint['sideTop'] = {};
      if (entry.sides === 'lr') {
        for (const side of ['L', 'R'] as Side[]) {
          const t = topSet(sets.filter((s) => s.side === side));
          if (t) sideTop[side] = { weight: t.weight, reps: t.reps };
        }
      }
      const e1 =
        entry.tracking === 'weight-reps'
          ? sets.map((s) => (s.weight !== null && s.reps !== null ? e1rm(s.weight, s.reps) : null)).filter((x): x is number => x !== null)
          : [];
      out.push({
        date: log.date,
        logId: log.id,
        entry,
        topWeight: top?.weight ?? null,
        topReps: top?.reps ?? null,
        volume: roundKg(entryVolume(entry)),
        bestE1rm: e1.length ? Math.max(...e1) : null,
        sideTop,
        repsTotal: sum(sets.map((s) => s.reps ?? 0)),
      });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Heaviest set; ties broken by reps. For reps-only exercises, most reps. */
export function topSet(sets: SetLog[]): SetLog | null {
  let best: SetLog | null = null;
  for (const s of sets) {
    if (!s.done || s.reps === null) continue;
    if (!best) {
      best = s;
      continue;
    }
    const w = s.weight ?? 0;
    const bw = best.weight ?? 0;
    if (w > bw || (w === bw && (s.reps ?? 0) > (best.reps ?? 0))) best = s;
  }
  return best;
}

export interface PersonalBests {
  heaviest?: { weight: number; reps: number; date: ISODate };
  bestSet?: { weight: number; reps: number; volume: number; date: ISODate };
  mostReps?: { reps: number; weight: number | null; date: ISODate };
  bestSessionVolume?: { volume: number; date: ISODate };
  bestE1rm?: { value: number; weight: number; reps: number; date: ISODate };
}

export function personalBests(logs: SessionLog[], exerciseId: string, excludeLogId?: string, side?: Side): PersonalBests {
  const pb: PersonalBests = {};
  for (const h of exerciseHistory(logs.filter((l) => l.id !== excludeLogId), exerciseId)) {
    for (const s of doneSets(h.entry.sets)) {
      if (s.reps === null) continue;
      if (side && s.side && s.side !== side) continue;
      const w = s.weight;
      if (w !== null && w > 0) {
        if (!pb.heaviest || w > pb.heaviest.weight || (w === pb.heaviest.weight && s.reps > pb.heaviest.reps)) {
          pb.heaviest = { weight: w, reps: s.reps, date: h.date };
        }
        const v = w * s.reps;
        if (!pb.bestSet || v > pb.bestSet.volume) pb.bestSet = { weight: w, reps: s.reps, volume: roundKg(v), date: h.date };
        const e = e1rm(w, s.reps);
        if (e !== null && (!pb.bestE1rm || e > pb.bestE1rm.value)) pb.bestE1rm = { value: e, weight: w, reps: s.reps, date: h.date };
      }
      if (!pb.mostReps || s.reps > pb.mostReps.reps) pb.mostReps = { reps: s.reps, weight: w, date: h.date };
    }
    if (h.volume > 0 && (!pb.bestSessionVolume || h.volume > pb.bestSessionVolume.volume)) {
      pb.bestSessionVolume = { volume: h.volume, date: h.date };
    }
  }
  return pb;
}

/**
 * Is a just-completed set a personal best compared with history before this session?
 * Unilateral sets are compared with the same side only.
 * 'weight' = heaviest load ever; 'reps' = most reps ever at this load or heavier.
 */
export function setPB(logs: SessionLog[], exerciseId: string, set: SetLog, currentLogId: string): 'weight' | 'reps' | null {
  if (!set.done || set.reps === null) return null;
  const prior = exerciseHistory(
    logs.filter((l) => l.id !== currentLogId),
    exerciseId,
  )
    .flatMap((h) => doneSets(h.entry.sets))
    .filter((s) => !set.side || !s.side || s.side === set.side);
  if (prior.length === 0) return null; // first time: nothing to beat
  const w = set.weight ?? 0;
  const maxW = Math.max(...prior.map((s) => s.weight ?? 0));
  if (w > 0 && w > maxW) return 'weight';
  const repsAtOrAbove = prior.filter((s) => (s.weight ?? 0) >= w).map((s) => s.reps ?? 0);
  if (repsAtOrAbove.length && set.reps > Math.max(...repsAtOrAbove)) return 'reps';
  return null;
}

export interface MuscleVolume {
  L: number;
  R: number;
  total: number;
}

/**
 * Direct working sets per muscle group (primary muscles only, matching how the
 * programme counts its planned sets).
 * - Leg muscles are counted per leg: a single-leg set counts for that leg, a
 *   two-leg set counts for both.
 * - Other muscles: a two-sided set counts 1; one side of a left/right pair counts ½.
 */
export function setsPerMuscle(
  logs: SessionLog[],
  exercises: Record<string, ExerciseDef>,
  from: ISODate,
  to: ISODate,
  includePhysio: boolean,
): Record<MuscleGroup, MuscleVolume> {
  const out = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, { L: 0, R: 0, total: 0 }])) as Record<MuscleGroup, MuscleVolume>;
  for (const log of completed(logs)) {
    if (log.date < from || log.date > to) continue;
    for (const e of log.entries) {
      if (e.skipped) continue;
      if (!includePhysio && (e.domain !== 'gym' || e.section === 'activation')) continue;
      const ex = exercises[e.exerciseId];
      if (!ex) continue;
      for (const s of doneSets(e.sets)) {
        for (const m of ex.primary) {
          const v = out[m];
          if (!v) continue;
          if (s.side) {
            v[s.side] += 1;
            v.total += 0.5;
          } else {
            v.L += 1;
            v.R += 1;
            v.total += 1;
          }
        }
      }
    }
  }
  for (const m of MUSCLE_GROUPS) {
    const v = out[m];
    v.total = Math.round(v.total * 2) / 2;
    if (LEG_MUSCLES.includes(m)) v.total = Math.max(v.L, v.R);
  }
  return out;
}

export interface WeeklyTraining {
  weekStart: ISODate;
  gymSessions: number;
  physioSessions: number;
  volume: number;
  /** Average gym session duration (minutes). */
  avgDuration: number | null;
  avgPhysioDuration: number | null;
  avgDifficulty: number | null;
}

export function weeklyTraining(logs: SessionLog[], from: ISODate, weeks: number): WeeklyTraining[] {
  const start = startOfWeek(from);
  return Array.from({ length: weeks }, (_, i) => {
    const ws = addDays(start, i * 7);
    const we = addDays(ws, 6);
    const inWeek = completed(logs).filter((l) => l.date >= ws && l.date <= we);
    const durationsOf = (kind: 'gym' | 'physio') =>
      inWeek
        .filter((l) => l.kind === kind)
        .map((l) => l.durationMin)
        .filter((d): d is number => typeof d === 'number' && d > 0);
    const diffs = inWeek.map((l) => l.difficulty).filter((d): d is number => typeof d === 'number');
    return {
      weekStart: ws,
      gymSessions: inWeek.filter((l) => l.kind === 'gym').length,
      physioSessions: inWeek.filter((l) => l.kind === 'physio').length,
      volume: roundKg(sum(inWeek.filter((l) => l.kind === 'gym').map(sessionVolume))),
      avgDuration: mean(durationsOf('gym')),
      avgPhysioDuration: mean(durationsOf('physio')),
      avgDifficulty: mean(diffs),
    };
  });
}

export interface WeeklyWeight {
  weekStart: ISODate;
  average: number;
  count: number;
}

/** Mean morning body weight per Monday–Sunday week. */
export function weeklyAverageWeight(checkins: Record<ISODate, CheckIn>): WeeklyWeight[] {
  const byWeek = new Map<ISODate, number[]>();
  for (const c of Object.values(checkins)) {
    if (typeof c.weightKg !== 'number') continue;
    const ws = startOfWeek(c.date);
    byWeek.set(ws, [...(byWeek.get(ws) ?? []), c.weightKg]);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([weekStart, ws]) => ({ weekStart, average: Math.round((sum(ws) / ws.length) * 10) / 10, count: ws.length }));
}

export function sortedCheckins(checkins: Record<ISODate, CheckIn>): CheckIn[] {
  return Object.values(checkins).sort((a, b) => (a.date < b.date ? -1 : 1));
}

export interface ClinicalFlag {
  kind: 'giving-way' | 'swelling' | 'locking' | 'neuro';
  date: ISODate;
  text: string;
}

/**
 * Entries in the last `days` days that warrant the clinical-review reminder.
 * This is a reminder trigger, not an assessment.
 */
export function recentClinicalFlags(checkins: Record<ISODate, CheckIn>, logs: SessionLog[], today: ISODate, days = 7): ClinicalFlag[] {
  const from = addDays(today, -(days - 1));
  const flags: ClinicalFlag[] = [];
  const list = sortedCheckins(checkins).filter((c) => c.date >= from && c.date <= today && !c.demo);
  const swellRank = { none: 0, mild: 1, moderate: 2, marked: 3 } as const;
  let prevSwell: number | null = null;
  for (const c of sortedCheckins(checkins)
    .filter((c) => c.date < from && !c.demo)
    .slice(-1)) {
    prevSwell = c.kneeSwelling ? swellRank[c.kneeSwelling] : null;
  }
  for (const c of list) {
    if ((c.givingWay ?? 0) > 0) flags.push({ kind: 'giving-way', date: c.date, text: `${c.givingWay} giving-way episode${c.givingWay === 1 ? '' : 's'} recorded` });
    if (c.locking) flags.push({ kind: 'locking', date: c.date, text: 'Locking recorded' });
    if (c.kneeSwelling) {
      const r = swellRank[c.kneeSwelling];
      if (r >= 2 || (prevSwell !== null && r > prevSwell)) flags.push({ kind: 'swelling', date: c.date, text: `Knee swelling recorded as ${c.kneeSwelling}` });
      prevSwell = r;
    }
  }
  for (const l of logs) {
    if (l.demo || l.date < from || l.date > today) continue;
    if (l.symptoms.givingWay) flags.push({ kind: 'giving-way', date: l.date, text: `Giving way noted during ${l.templateName}` });
    if (l.symptoms.shoulderNeuro) flags.push({ kind: 'neuro', date: l.date, text: `New or worsening arm symptoms noted during ${l.templateName}` });
  }
  return flags.sort((a, b) => (a.date < b.date ? 1 : -1));
}
