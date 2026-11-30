import type { Approval, EntryLog, ExerciseDef, Prescription, SessionItem, SessionLog, SetLog, Side } from '../types';
import { effectivePrescription } from './prescription';
import { roundKg } from './util';

/**
 * Progression rules
 *
 * Double progression is offered ONLY when every one of these is true:
 *  - the exercise is a gym exercise whose policy is 'double'
 *  - the session item is part of the gym programme (not physio-prescribed or proposed)
 *  - any approval gating the exercise or the item has been confirmed by the user
 *
 * The rule: once all working sets reach the top of the rep range at the prescribed
 * reps in reserve (RIR), with controlled technique, the smallest practical load
 * increase is offered. Suggestions are always optional and never applied automatically.
 *
 * Physiotherapy exercises and running never receive suggestions to add weight,
 * difficulty or a longer running stage.
 */

export interface Eligibility {
  eligible: boolean;
  reason: string;
}

export function isApproved(approvals: Record<string, Approval>, id?: string): boolean {
  if (!id) return true;
  return approvals[id]?.approved === true;
}

/** Approval ids that gate this item (exercise-level gate and item-level gate). */
export function gatingApprovals(ex: ExerciseDef, item: SessionItem): string[] {
  return [ex.approvalId, item.approvalId].filter((x): x is string => !!x);
}

export function progressionEligibility(ex: ExerciseDef, item: SessionItem, approvals: Record<string, Approval>): Eligibility {
  if (ex.domain !== 'gym' || item.role !== 'programme' || ex.progression !== 'double') {
    return {
      eligible: false,
      reason:
        ex.domain === 'running'
          ? 'Clinician-controlled. Move to the next running stage only when it is tolerated and your physiotherapist permits it.'
          : 'Clinician-controlled. Load and difficulty change only when your physiotherapist changes the prescription.',
    };
  }
  const pending = gatingApprovals(ex, item).filter((id) => !isApproved(approvals, id));
  if (pending.length > 0) {
    return { eligible: false, reason: 'Pending physiotherapist approval for progressive loading. Log your sets as usual.' };
  }
  return { eligible: true, reason: 'Double progression' };
}

export type ProgressionStatus = 'increase' | 'hold' | 'incomplete' | 'none';

export interface ProgressionResult {
  status: ProgressionStatus;
  /** Working weight the result is based on. */
  weight?: number;
  /** Suggested next weight (only for 'increase'). */
  suggested?: number;
  message: string;
  /** RIR was not recorded, so the user should judge effort themselves. */
  rirUnknown?: boolean;
}

const workingSets = (sets: SetLog[]) => sets.filter((s) => s.done && s.reps !== null && s.weight !== null);

export function sidesOf(entry: Pick<EntryLog, 'sides' | 'sideList'>): (Side | undefined)[] {
  if (entry.sideList && entry.sideList.length) return entry.sideList;
  return entry.sides === 'lr' ? ['L', 'R'] : [undefined];
}

const rirText = (p: Prescription) => {
  const min = p.rirMin ?? 1;
  const max = p.rirMax ?? Math.max(min, 2);
  return max > min ? `${min}–${max}` : `${min}`;
};

/**
 * Evaluate a completed exercise entry against the double-progression rule:
 * all prescribed working sets at the working weight reach the top of the rep
 * range, with controlled technique, at the prescribed reps in reserve or more.
 */
export function evaluateDoubleProgression(
  entry: Pick<EntryLog, 'sets' | 'prescription' | 'techniqueOk' | 'sides' | 'sideList'>,
  increment: number,
): ProgressionResult {
  const p: Prescription = entry.prescription;
  const sides = sidesOf(entry);
  const working = workingSets(entry.sets);
  if (working.length === 0) return { status: 'none', message: '' };

  const weight = Math.max(...working.map((s) => s.weight as number));
  const atWeight = working.filter((s) => s.weight === weight);
  const onSide = (side?: Side) => (side ? atWeight.filter((s) => s.side === side) : atWeight);

  for (const side of sides) {
    if (onSide(side).length < p.sets) {
      return {
        status: 'incomplete',
        weight,
        message: `Complete all ${p.sets} working sets at ${weight} kg${side && sides.length > 1 ? ' on each side' : ''} before progressing.`,
      };
    }
  }

  // Use the best `p.sets` sets on each side (extra back-off sets don't block progress).
  const considered = sides.flatMap((side) => [...onSide(side)].sort((a, b) => (b.reps ?? 0) - (a.reps ?? 0)).slice(0, p.sets));

  if (!considered.every((s) => (s.reps ?? 0) >= p.repMax)) {
    return { status: 'hold', weight, message: `Stay at ${weight} kg and aim to add reps until every set reaches ${p.repMax}.` };
  }
  if (!entry.techniqueOk) {
    return { status: 'hold', weight, message: `Top of the range reached, but technique was marked as not controlled. Repeat ${weight} kg.` };
  }
  const rirMin = p.rirMin ?? 1;
  if (considered.some((s) => s.rir !== null && s.rir < rirMin)) {
    return {
      status: 'hold',
      weight,
      message: `Top of the range reached, but with fewer reps in reserve than the target (RIR ${rirText(p)}). Repeat ${weight} kg until it feels like RIR ${rirText(p)}.`,
    };
  }
  const inc = increment > 0 ? increment : 1;
  const suggested = roundKg(weight + inc);
  const rirUnknown = considered.some((s) => s.rir === null);
  return {
    status: 'increase',
    weight,
    suggested,
    rirUnknown,
    message: rirUnknown
      ? `All sets reached ${p.repMax}. If they felt like RIR ${rirText(p)} with controlled technique, you could try ${suggested} kg.`
      : `All sets reached ${p.repMax} at RIR ${rirText(p)} or more. Optional: try ${suggested} kg (+${roundKg(inc)} kg).`,
  };
}

/**
 * Most recent completed entry for an exercise, preferring the same session slot
 * (so Monday's 6–10 hamstring curl isn't judged against Wednesday's 18–25).
 */
export function lastEntry(
  logs: SessionLog[],
  exerciseId: string,
  opts: { itemId?: string; repMax?: number; excludeLogId?: string } = {},
): { log: SessionLog; entry: EntryLog } | null {
  const done = logs
    .filter((l) => l.status === 'completed' && l.id !== opts.excludeLogId)
    .sort((a, b) => (a.date === b.date ? (a.startedAt < b.startedAt ? 1 : -1) : a.date < b.date ? 1 : -1));
  const hasWork = (e: EntryLog) => !e.skipped && e.sets.some((s) => s.done);
  const pick = (pred: (e: EntryLog) => boolean) => {
    for (const log of done) {
      const entry = log.entries.find((e) => e.exerciseId === exerciseId && hasWork(e) && pred(e));
      if (entry) return { log, entry };
    }
    return null;
  };
  return (
    (opts.itemId ? pick((e) => e.itemId === opts.itemId) : null) ??
    (opts.repMax !== undefined ? pick((e) => e.prescription.repMax === opts.repMax) : null) ??
    pick(() => true)
  );
}

export interface Suggestion extends ProgressionResult {
  basedOnDate?: string;
}

/**
 * Suggestion shown before today's sets, based on the last time this slot was done
 * and judged against the prescription that applies this week.
 */
export function suggestionForItem(
  logs: SessionLog[],
  ex: ExerciseDef,
  item: SessionItem,
  approvals: Record<string, Approval>,
  opts: { excludeLogId?: string; week?: number; holdLoads?: boolean } = {},
): Suggestion | null {
  if (opts.holdLoads) return null;
  if (!progressionEligibility(ex, item, approvals).eligible) return null;
  const p = effectivePrescription(item, opts.week);
  const last = lastEntry(logs, ex.id, { itemId: item.id, repMax: p.repMax, excludeLogId: opts.excludeLogId });
  if (!last) return null;
  const sideList = item.sidesOnly ? [item.sidesOnly] : undefined;
  const result = evaluateDoubleProgression({ ...last.entry, prescription: p, sideList: sideList ?? last.entry.sideList }, ex.increment);
  if (result.status === 'none') return null;
  return { ...result, basedOnDate: last.log.date };
}
