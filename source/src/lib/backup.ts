import type { AppState, ExerciseDef, MuscleGroup } from '../types';
import { MUSCLE_GROUPS } from '../types';
import { createInitialState, PROGRAMME, PROGRAMME_PROFILE, programmeSettings, SCHEMA_VERSION, SEED_APPROVALS, SEED_EXERCISES, SEED_TEMPLATES } from '../data/seed';
import { uid } from './util';
import { addDays } from './dates';
import { programmeWeekOf } from './schedule';

export const APP_ID = 'strength-recovery';

export interface BackupPhoto {
  id: string;
  dataUrl: string;
}

export interface BackupFile {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  state: AppState;
  photos?: BackupPhoto[];
}

export function makeBackup(state: AppState, photos?: BackupPhoto[]): BackupFile {
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    state,
    ...(photos && photos.length ? { photos } : {}),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const mapMuscles = (ms: string[] | undefined): MuscleGroup[] =>
  (ms ?? []).map((m) => (m === 'core' ? 'abs' : m)).filter((m): m is MuscleGroup => (MUSCLE_GROUPS as readonly string[]).includes(m));

/**
 * Switch the state to the current programme (7 Dec 2026 – 13 Jan 2027).
 * Logged sessions, check-ins, nutrition, tests and photos are untouched.
 * Exercises from the previous programme stay (archived) so their history remains;
 * set-up notes on exercises that carry over are kept.
 */
export function installProgramme(state: AppState) {
  const old = state.exercises ?? {};
  const next: Record<string, ExerciseDef> = {};
  for (const e of SEED_EXERCISES) {
    const prev = old[e.id];
    next[e.id] = { ...structuredClone(e), setupNotes: prev?.setupNotes ?? '', startWeightKg: prev?.startWeightKg ?? null };
  }
  for (const [id, e] of Object.entries(old)) {
    if (next[id]) continue;
    next[id] = { ...e, archived: true, primary: mapMuscles(e.primary), secondary: mapMuscles(e.secondary) };
  }
  state.exercises = next;
  state.templates = structuredClone(SEED_TEMPLATES);
  state.programme = structuredClone(PROGRAMME);
  state.schedule = {};
  Object.assign(state.settings, programmeSettings());
  Object.assign(state.profile, structuredClone(PROGRAMME_PROFILE));
  state.changes.push({
    id: uid('chg'),
    at: new Date().toISOString(),
    kind: 'programme',
    summary: `New programme: ${PROGRAMME.name}, ${PROGRAMME.dates}`,
    reason: 'Previous sessions and their prescriptions are kept in your history.',
  });
}

/**
 * Replace Gym A, B and C with the current seed sessions. Logged sessions, physiotherapy and running
 * sessions, the running stage, calendar moves and notes, and exercise set-up notes are kept.
 */
function replaceGymSessions(state: AppState, summary: string, reason: string) {
  for (const e of SEED_EXERCISES) {
    const prev = state.exercises[e.id];
    if (!prev) state.exercises[e.id] = structuredClone(e);
    else if (prev.archived) state.exercises[e.id] = { ...prev, archived: false };
  }
  const seedIds = new Set(SEED_TEMPLATES.map((t) => t.id));
  const current = new Map(state.templates.map((t) => [t.id, t]));
  state.templates = [
    ...SEED_TEMPLATES.map((t) => (t.kind === 'gym' || !current.has(t.id) ? structuredClone(t) : current.get(t.id)!)),
    ...state.templates.filter((t) => !seedIds.has(t.id)),
  ];
  state.programme = structuredClone(PROGRAMME);
  Object.assign(state.profile, structuredClone(PROGRAMME_PROFILE));
  state.changes.push({ id: uid('chg'), at: new Date().toISOString(), kind: 'programme', summary, reason });
}

/** Schema 2 → 4: the full-body gym sessions became a split, done as straight sets, on 11 Dec 2026. */
export function installSplit(state: AppState) {
  replaceGymSessions(
    state,
    'New gym split from 11 December, done as straight sets: Gym A legs and chest, Gym B legs and back, Gym C legs, shoulders and arms',
    'Leg exercises, sets and rests are unchanged. Physiotherapy, running and previous sessions are kept as they were.',
  );
}

/** Schema 3 → 4: the split's supersets became straight sets. */
export function removeSupersets(state: AppState) {
  replaceGymSessions(
    state,
    'Supersets removed: every gym exercise is now done as straight sets',
    'Exercises, sets and leg work are unchanged. Upper-body exercises are reordered so each muscle’s work comes together.',
  );
}

/**
 * Schema 2–4 → 5: the plan restarted with week 1 on Monday 7 December 2026.
 * Dates, weeks and phase notes move; calendar moves, notes and links to logged sessions follow their
 * dates; entries from before the new start are dropped from the plan (their logs stay in history).
 * The running stage is left as it is: only the physiotherapist changes it.
 */
export function restartPlan(state: AppState) {
  const oldStart = state.settings.programmeStart;
  const { programmeStart, programmeEnd, programmeWeeks } = programmeSettings();
  const weekday = new Map(state.templates.map((t) => [t.id, t.weekday]));
  const remap = new Map<string, string | null>();
  const newKey = (key: string): string | null => {
    if (remap.has(key)) return remap.get(key)!;
    const [w, ...rest] = key.split(':');
    const tid = rest.join(':');
    const day = weekday.get(tid);
    let out: string | null = null;
    if (day !== undefined && Number(w) >= 1) {
      const original = addDays(oldStart, (Number(w) - 1) * 7 + (day - 1));
      const nw = programmeWeekOf(programmeStart, original);
      if (nw >= 1 && nw <= programmeWeeks && (!programmeEnd || original <= programmeEnd)) out = `${nw}:${tid}`;
    }
    remap.set(key, out);
    return out;
  };
  const schedule: AppState['schedule'] = {};
  for (const [key, o] of Object.entries(state.schedule)) {
    const k = newKey(key);
    if (k) schedule[k] = o;
  }
  state.schedule = schedule;
  for (const l of state.logs) {
    if (!l.plannedKey) continue;
    const k = newKey(l.plannedKey);
    if (k) l.plannedKey = k;
    else delete l.plannedKey;
  }
  Object.assign(state.settings, { programmeStart, programmeEnd, programmeWeeks });
  state.programme = structuredClone(PROGRAMME);
  state.changes.push({
    id: uid('chg'),
    at: new Date().toISOString(),
    kind: 'programme',
    summary: 'Plan restarted: week 1 is 7–13 December and the review week is 11–13 January',
    reason: 'The easier first two weeks start again. Logged sessions, physiotherapy, the running stage and calendar notes are kept.',
  });
}

/**
 * Bring any stored or restored state up to the current schema.
 * Missing sections are filled from defaults; user data is never dropped.
 */
export function migrate(raw: unknown): AppState {
  if (!isObj(raw)) throw new Error('The data is not an object.');
  const base = createInitialState();
  const r = raw as Partial<AppState>;
  const version = typeof r.schemaVersion === 'number' ? r.schemaVersion : 1;
  if (version > SCHEMA_VERSION) {
    throw new Error(`This backup was made by a newer version of the app (schema ${version}). Update the app first.`);
  }
  const state: AppState = {
    ...base,
    ...r,
    schemaVersion: SCHEMA_VERSION,
    profile: { ...base.profile, ...(isObj(r.profile) ? r.profile : {}) },
    settings: { ...base.settings, ...(isObj(r.settings) ? r.settings : {}) },
    programme: isObj(r.programme) ? (r.programme as AppState['programme']) : base.programme,
    exercises: isObj(r.exercises) ? (r.exercises as AppState['exercises']) : base.exercises,
    templates: Array.isArray(r.templates) ? r.templates : base.templates,
    approvals: isObj(r.approvals) ? (r.approvals as AppState['approvals']) : base.approvals,
    changes: Array.isArray(r.changes) ? r.changes : [],
    schedule: isObj(r.schedule) ? (r.schedule as AppState['schedule']) : {},
    logs: Array.isArray(r.logs) ? r.logs : [],
    activeLogId: typeof r.activeLogId === 'string' ? r.activeLogId : null,
    assessmentTests: Array.isArray(r.assessmentTests) ? r.assessmentTests : base.assessmentTests,
    assessments: Array.isArray(r.assessments) ? r.assessments : base.assessments,
    checkins: isObj(r.checkins) ? (r.checkins as AppState['checkins']) : {},
    photos: Array.isArray(r.photos) ? r.photos : [],
    nutrition: {
      ...base.nutrition,
      ...(isObj(r.nutrition) ? r.nutrition : {}),
      goals: { ...base.nutrition.goals, ...(isObj(r.nutrition) && isObj(r.nutrition.goals) ? r.nutrition.goals : {}) },
    },
  };
  // Schema 1 → 2: the programme changed on 30 Nov 2026 (this installs the current sessions directly).
  if (version < 2) installProgramme(state);
  else {
    // Schema 2 → 3: the gym sessions became a split on 11 Dec 2026 (installed as straight sets).
    if (version < 3) installSplit(state);
    // Schema 3 → 4: supersets replaced with straight sets.
    else if (version < 4) removeSupersets(state);
    // Schema 2–4 → 5: the plan restarted on 7 Dec 2026.
    if (version < 5) restartPlan(state);
  }
  for (const a of SEED_APPROVALS) if (!state.approvals[a.id]) state.approvals[a.id] = structuredClone(a);
  // An active session pointer must reference an in-progress log.
  if (state.activeLogId && !state.logs.some((l) => l.id === state.activeLogId && l.status === 'in-progress')) state.activeLogId = null;
  return state;
}

export type ParseResult = { ok: true; backup: BackupFile; state: AppState } | { ok: false; error: string };

export function parseBackup(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  if (!isObj(data) || data.app !== APP_ID || !isObj(data.state)) {
    return { ok: false, error: 'This is not a Strength & Recovery backup file.' };
  }
  try {
    const state = migrate(data.state);
    const photos = Array.isArray(data.photos)
      ? (data.photos as unknown[]).filter((p): p is BackupPhoto => isObj(p) && typeof p.id === 'string' && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/'))
      : undefined;
    return { ok: true, state, backup: { ...(data as unknown as BackupFile), state, photos } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'The backup could not be read.' };
  }
}

export function backupSummary(state: AppState) {
  return {
    sessions: state.logs.filter((l) => l.status === 'completed').length,
    checkins: Object.keys(state.checkins).length,
    foods: state.nutrition.entries.length,
    assessments: state.assessments.length,
    photos: state.photos.length,
  };
}
