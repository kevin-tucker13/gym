import type { AppState, EntryLog, ExerciseDef, ISODate, PlannedSession, Prescription, SessionItem, SessionLog, SetLog, Side } from '../types';
import { describePrescription, effectivePrescription, phaseFor, plannedSetCount, prescriptionEquals } from './prescription';
import { gatingApprovals, isApproved, lastEntry, progressionEligibility } from './progression';
import { minutesBetween } from './dates';
import { inProgramme, planKey, programmeWeekOf } from './schedule';
import { fmtSeconds, uid } from './util';

/**
 * Pure state transitions for sessions, approvals and programme edits.
 * Each function mutates the draft state it is given (the store clones first).
 */

export function isItemLocked(state: Pick<AppState, 'approvals'>, item: SessionItem): boolean {
  return item.role === 'proposed' && !isApproved(state.approvals, item.approvalId);
}

/** Programme week for a date, or undefined outside the programme. */
export function weekFor(state: Pick<AppState, 'settings'>, date: ISODate): number | undefined {
  return inProgramme(state.settings, date) ? programmeWeekOf(state.settings.programmeStart, date) : undefined;
}

export function runningSeconds(state: Pick<AppState, 'programme' | 'settings'>): number {
  const stages = state.programme.runningStages;
  return stages[Math.min(Math.max(0, state.settings.runningStage), stages.length - 1)] ?? 30;
}

/** The prescription for an item on a given week, including the current running stage. */
export function itemPrescription(state: Pick<AppState, 'programme' | 'settings'>, item: SessionItem, week: number | undefined): Prescription {
  const p = effectivePrescription(item, week);
  if (!item.runningStage) return p;
  const secs = runningSeconds(state);
  const rec = state.programme.runningRecoverySeconds;
  return { ...p, sets: state.programme.runningIntervals, repMin: secs, repMax: secs, restMin: rec, restMax: rec };
}

export function sidesForItem(ex: ExerciseDef, item: SessionItem): (Side | undefined)[] {
  if (ex.sides !== 'lr') return [undefined];
  return item.sidesOnly ? [item.sidesOnly] : ['L', 'R'];
}

function prefillSets(state: AppState, ex: ExerciseDef, item: SessionItem, p: Prescription, excludeLogId?: string): SetLog[] {
  const count = plannedSetCount(p);
  const sides = sidesForItem(ex, item);
  const last = lastEntry(state.logs, ex.id, { itemId: item.id, repMax: p.repMax, excludeLogId });
  const lastSets = last?.entry.sets.filter((s) => s.done) ?? [];
  const sets: SetLog[] = [];
  for (let i = 0; i < count; i++) {
    for (const side of sides) {
      const mine = lastSets.filter((s) => s.side === side);
      const prev = mine[i] ?? mine.at(-1);
      let weight: number | null = null;
      if (ex.tracking === 'weight-reps') {
        if (p.fixedLoadKg !== undefined) weight = p.fixedLoadKg;
        else weight = prev?.weight ?? ex.startWeightKg ?? null;
      }
      const reps = p.repMin === p.repMax || ex.tracking === 'seconds' ? p.repMax : Math.min(p.repMax, Math.max(p.repMin, prev?.reps ?? p.repMin));
      sets.push({ id: uid('s'), ...(side ? { side } : {}), weight, reps, rir: null, done: false });
    }
  }
  return sets;
}

export function buildEntry(state: AppState, item: SessionItem, week: number | undefined, excludeLogId?: string): EntryLog | null {
  const ex = state.exercises[item.exerciseId];
  if (!ex) return null;
  const gates = gatingApprovals(ex, item);
  const p = itemPrescription(state, item, week);
  const sides = sidesForItem(ex, item).filter((s): s is Side => !!s);
  const phase = phaseFor(item, week);
  return {
    id: uid('e'),
    itemId: item.id,
    exerciseId: ex.id,
    name: item.label ?? ex.name,
    role: item.role,
    section: item.section,
    domain: ex.domain,
    tracking: ex.tracking,
    sides: ex.sides,
    ...(sides.length ? { sideList: sides } : {}),
    ...(item.superset ? { superset: item.superset } : {}),
    ...(item.optional ? { optional: true } : {}),
    ...(item.trimFirst ? { trimFirst: true } : {}),
    ...(phase?.note ? { phaseNote: phase.note } : {}),
    prescription: structuredClone(p),
    approvalGranted: gates.every((g) => isApproved(state.approvals, g)),
    progressionEligible: progressionEligibility(ex, item, state.approvals).eligible,
    sets: prefillSets(state, ex, item, p, excludeLogId),
    techniqueOk: true,
    note: '',
  };
}

export function startSession(state: AppState, templateId: string, date: ISODate, planned?: PlannedSession): SessionLog {
  const t = state.templates.find((x) => x.id === templateId);
  if (!t || t.kind === 'rest') throw new Error('That session cannot be started.');
  if (state.activeLogId) throw new Error('Another session is already in progress.');
  const week = planned?.week ?? weekFor(state, date);
  const log: SessionLog = {
    id: uid('log'),
    date,
    templateId: t.id,
    templateName: t.name,
    kind: t.kind,
    status: 'in-progress',
    startedAt: new Date().toISOString(),
    note: '',
    entries: [],
    symptoms: {},
    ...(week !== undefined ? { week } : {}),
    ...(planned ? { plannedKey: planned.key } : {}),
  };
  log.entries = t.items.map((i) => buildEntry(state, i, week, log.id)).filter((e): e is EntryLog => !!e);
  state.logs.push(log);
  state.activeLogId = log.id;
  if (planned) {
    const o = (state.schedule[planned.key] ??= {});
    if (planned.date !== date) o.date = date;
    o.logId = log.id;
  }
  return log;
}

export interface FinishInput {
  durationMin?: number;
  difficulty?: number | null;
  note?: string;
}

export function finishSession(state: AppState, logId: string, input: FinishInput = {}) {
  const log = state.logs.find((l) => l.id === logId);
  if (!log) return;
  const now = new Date().toISOString();
  log.status = 'completed';
  log.finishedAt = now;
  log.durationMin = input.durationMin ?? minutesBetween(log.startedAt, now);
  if (input.difficulty !== undefined) log.difficulty = input.difficulty;
  if (input.note !== undefined) log.note = input.note;
  // Drop proposed exercises that were never unlocked or logged, so history only holds what was done.
  log.entries = log.entries.filter((e) => !(e.role === 'proposed' && !e.approvalGranted && !e.sets.some((s) => s.done)));
  for (const e of log.entries) {
    // Drop unticked placeholder sets, keeping a record of the entry itself.
    e.sets = e.sets.filter((s) => s.done);
    if (e.optional && e.sets.length === 0) e.skipped = true;
  }
  if (log.plannedKey) {
    const o = (state.schedule[log.plannedKey] ??= {});
    o.status = 'completed';
    o.logId = log.id;
  }
  if (state.activeLogId === logId) state.activeLogId = null;
}

export function deleteSession(state: AppState, logId: string) {
  const log = state.logs.find((l) => l.id === logId);
  if (!log) return;
  state.logs = state.logs.filter((l) => l.id !== logId);
  if (state.activeLogId === logId) state.activeLogId = null;
  if (log.plannedKey) {
    const o = state.schedule[log.plannedKey];
    if (o && o.logId === logId) {
      delete o.logId;
      if (o.status === 'completed') o.status = 'planned';
    }
  }
}

/* -------------------------------- Plan -------------------------------- */

export function setPlanStatus(state: AppState, key: string, status: 'planned' | 'completed' | 'skipped') {
  const o = (state.schedule[key] ??= {});
  o.status = status;
}

export function movePlanned(state: AppState, p: PlannedSession, date: ISODate) {
  const o = (state.schedule[p.key] ??= {});
  if (date === p.originalDate) delete o.date;
  else o.date = date;
}

export function setPlanNote(state: AppState, key: string, note: string) {
  const o = (state.schedule[key] ??= {});
  o.note = note;
}

export function plannedKeyFor(week: number, templateId: string) {
  return planKey(week, templateId);
}

/* ------------------------------- Running ------------------------------ */

/** Change the running stage. Only ever called from an explicit user action. */
export function setRunningStage(state: AppState, index: number, note?: string) {
  const stages = state.programme.runningStages;
  const next = Math.min(Math.max(0, index), stages.length - 1);
  const prev = state.settings.runningStage;
  if (next === prev) return;
  const n = state.programme.runningIntervals;
  state.settings.runningStage = next;
  state.changes.push({
    id: uid('chg'),
    at: new Date().toISOString(),
    kind: 'running',
    summary: next > prev ? `Running moved up to ${n} × ${fmtSeconds(stages[next])} (physiotherapist permitted)` : `Running moved back to ${n} × ${fmtSeconds(stages[next])}`,
    before: `${n} × ${fmtSeconds(stages[prev] ?? stages[0])}`,
    after: `${n} × ${fmtSeconds(stages[next])}`,
    reason: note || undefined,
  });
  // Keep an in-progress Sunday session in step.
  const active = state.logs.find((l) => l.id === state.activeLogId);
  if (active) {
    const t = state.templates.find((x) => x.id === active.templateId);
    for (const e of active.entries) {
      const item = t?.items.find((i) => i.id === e.itemId);
      if (!item?.runningStage) continue;
      e.prescription = itemPrescription(state, item, active.week);
      for (const s of e.sets) if (!s.done) s.reps = e.prescription.repMax;
    }
  }
}

/* ------------------------------ Approvals ----------------------------- */

export function setApproval(state: AppState, approvalId: string, approved: boolean, note?: string) {
  const a = state.approvals[approvalId];
  if (!a || (a.approved === approved && (note === undefined || note === a.note))) return;
  const before = a.approved;
  a.approved = approved;
  a.updatedAt = new Date().toISOString();
  if (note !== undefined) a.note = note;
  state.changes.push({
    id: uid('chg'),
    at: a.updatedAt,
    kind: 'approval',
    approvalId,
    summary: `${a.label}: ${approved ? 'physiotherapist approval confirmed' : 'approval withdrawn'}`,
    before: before ? 'Approved' : 'Approval required',
    after: approved ? 'Approved' : 'Approval required',
    reason: note,
  });
  // Keep the in-progress session in step with the new approval state.
  const active = state.logs.find((l) => l.id === state.activeLogId);
  if (active) {
    const t = state.templates.find((x) => x.id === active.templateId);
    for (const e of active.entries) {
      const item = t?.items.find((i) => i.id === e.itemId);
      const ex = state.exercises[e.exerciseId];
      if (!item || !ex) continue;
      e.approvalGranted = gatingApprovals(ex, item).every((g) => isApproved(state.approvals, g));
      e.progressionEligible = progressionEligibility(ex, item, state.approvals).eligible;
    }
  }
}

/* -------------------------- Programme editing ------------------------- */

export function updateItem(state: AppState, templateId: string, itemId: string, next: { prescription: Prescription; patch?: Partial<SessionItem> }, reason?: string) {
  const t = state.templates.find((x) => x.id === templateId);
  const item = t?.items.find((i) => i.id === itemId);
  if (!t || !item) return;
  const ex = state.exercises[item.exerciseId];
  if (!prescriptionEquals(item.prescription, next.prescription)) {
    state.changes.push({
      id: uid('chg'),
      at: new Date().toISOString(),
      kind: 'prescription',
      templateId,
      itemId,
      exerciseId: item.exerciseId,
      summary: `${t.name}: ${item.label ?? ex?.name ?? 'Exercise'} prescription changed`,
      before: describePrescription(item.prescription),
      after: describePrescription(next.prescription),
      reason,
    });
    item.prescription = structuredClone(next.prescription);
  }
  if (next.patch) Object.assign(item, next.patch);
}

/** Back-compatible helper used by tests and older callers. */
export function updateItemPrescription(state: AppState, templateId: string, itemId: string, next: Prescription, reason?: string) {
  updateItem(state, templateId, itemId, { prescription: next }, reason);
}

export function addItem(state: AppState, templateId: string, item: Omit<SessionItem, 'id'>, reason?: string): SessionItem | null {
  const t = state.templates.find((x) => x.id === templateId);
  if (!t) return null;
  const full: SessionItem = { ...item, id: uid(`${templateId}-`) };
  t.items.push(full);
  const ex = state.exercises[item.exerciseId];
  state.changes.push({
    id: uid('chg'),
    at: new Date().toISOString(),
    kind: 'added',
    templateId,
    itemId: full.id,
    exerciseId: item.exerciseId,
    summary: `${t.name}: added ${item.label ?? ex?.name ?? 'exercise'}`,
    after: describePrescription(item.prescription),
    reason,
  });
  return full;
}

export function removeItem(state: AppState, templateId: string, itemId: string, reason?: string) {
  const t = state.templates.find((x) => x.id === templateId);
  const item = t?.items.find((i) => i.id === itemId);
  if (!t || !item) return;
  t.items = t.items.filter((i) => i.id !== itemId);
  state.changes.push({
    id: uid('chg'),
    at: new Date().toISOString(),
    kind: 'removed',
    templateId,
    itemId,
    exerciseId: item.exerciseId,
    summary: `${t.name}: removed ${item.label ?? state.exercises[item.exerciseId]?.name ?? 'exercise'} (past logs are kept)`,
    before: describePrescription(item.prescription),
    reason,
  });
}

export function moveItem(state: AppState, templateId: string, itemId: string, dir: -1 | 1) {
  const t = state.templates.find((x) => x.id === templateId);
  if (!t) return;
  const i = t.items.findIndex((x) => x.id === itemId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= t.items.length) return;
  [t.items[i], t.items[j]] = [t.items[j], t.items[i]];
}

export function updateExercise(state: AppState, id: string, patch: Partial<ExerciseDef>) {
  const ex = state.exercises[id];
  if (!ex) return;
  if (patch.name && patch.name !== ex.name) {
    state.changes.push({
      id: uid('chg'),
      at: new Date().toISOString(),
      kind: 'exercise',
      exerciseId: id,
      summary: `Renamed "${ex.name}" to "${patch.name}" (past logs keep the old name)`,
      before: ex.name,
      after: patch.name,
    });
  }
  Object.assign(ex, patch);
}
