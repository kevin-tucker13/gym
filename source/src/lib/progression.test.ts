import { describe, expect, it } from 'vitest';
import type { AppState, EntryLog, SessionItem, SetLog } from '../types';
import { createInitialState } from '../data/seed';
import { evaluateDoubleProgression, progressionEligibility, suggestionForItem } from './progression';
import { finishSession, setRunningStage, startSession } from './session';
import { effectivePrescription } from './prescription';

let n = 0;
const set = (weight: number, reps: number, rir: number | null = 2, side?: 'L' | 'R'): SetLog => ({ id: `s${n++}`, weight, reps, rir, done: true, ...(side ? { side } : {}) });

const inclineRx = { sets: 3, repMin: 8, repMax: 12, rirMin: 1, rirMax: 2 };
const entry = (sets: SetLog[], extra: Partial<EntryLog> = {}) => ({ sets, prescription: inclineRx, techniqueOk: true, sides: 'none' as const, ...extra });

function itemOf(state: AppState, templateId: string, itemId: string): SessionItem {
  return state.templates.find((t) => t.id === templateId)!.items.find((i) => i.id === itemId)!;
}

describe('double progression at the prescribed RIR', () => {
  it('offers the smallest increment once every set reaches the top of the range at the target RIR', () => {
    const r = evaluateDoubleProgression(entry([set(26, 12), set(26, 12), set(26, 12, 1)]), 2);
    expect(r.status).toBe('increase');
    expect(r.suggested).toBe(28);
  });

  it('holds when any set falls short of the top of the range', () => {
    expect(evaluateDoubleProgression(entry([set(26, 12), set(26, 12), set(26, 11)]), 2).status).toBe('hold');
  });

  it('holds when a set had fewer reps in reserve than prescribed', () => {
    expect(evaluateDoubleProgression(entry([set(26, 12), set(26, 12), set(26, 12, 0)]), 2).status).toBe('hold');
    const heavy = { sets: 3, repMin: 5, repMax: 8, rirMin: 2, rirMax: 3 };
    const r = evaluateDoubleProgression({ sets: [set(24, 8, 2), set(24, 8, 1), set(24, 8, 2)], prescription: heavy, techniqueOk: true, sides: 'none' }, 2);
    expect(r.status).toBe('hold');
    expect(r.message).toMatch(/RIR 2–3/);
  });

  it('holds when technique was marked as not controlled', () => {
    expect(evaluateDoubleProgression(entry([set(26, 12), set(26, 12), set(26, 12)], { techniqueOk: false }), 2).status).toBe('hold');
  });

  it('is incomplete when not all working sets were done', () => {
    expect(evaluateDoubleProgression(entry([set(26, 12), set(26, 12)]), 2).status).toBe('incomplete');
  });

  it('flags unknown effort when RIR was not recorded', () => {
    const r = evaluateDoubleProgression(entry([set(26, 12, null), set(26, 12, null), set(26, 12, null)]), 2);
    expect(r.status).toBe('increase');
    expect(r.rirUnknown).toBe(true);
  });

  it('requires both legs for two-sided work and only the left for left-only work', () => {
    const rx = { sets: 2, repMin: 18, repMax: 25, rirMin: 3, rirMax: 3 };
    const left = [set(20, 25, 3, 'L'), set(20, 25, 3, 'L')];
    expect(evaluateDoubleProgression({ sets: left, prescription: rx, techniqueOk: true, sides: 'lr', sideList: ['L'] }, 2.5).status).toBe('increase');
    expect(evaluateDoubleProgression({ sets: left, prescription: rx, techniqueOk: true, sides: 'lr' }, 2.5).status).toBe('incomplete');
  });
});

describe('who gets progression suggestions', () => {
  const state = createInitialState();

  it('allows every gym programme exercise', () => {
    for (const t of state.templates.filter((x) => x.kind === 'gym')) {
      for (const i of t.items) expect(progressionEligibility(state.exercises[i.exerciseId], i, state.approvals).eligible).toBe(true);
    }
  });

  it('never allows physiotherapy exercises or running', () => {
    for (const t of state.templates.filter((x) => x.kind === 'physio')) {
      for (const i of t.items) expect(progressionEligibility(state.exercises[i.exerciseId], i, state.approvals).eligible).toBe(false);
    }
  });
});

describe('weeks 1–2 rules', () => {
  const state = createInitialState();

  it('uses two sets at about 3 RIR for heavy leg lifts in weeks 1–2, then three sets', () => {
    for (const [t, id] of [
      ['gym-a', 'gym-a-split-squat'],
      ['gym-b', 'gym-b-rdl'],
      ['gym-c', 'gym-c-leg-press'],
    ]) {
      const item = itemOf(state, t, id);
      expect(effectivePrescription(item, 1)).toMatchObject({ sets: 2, rirMin: 3, rirMax: 3 });
      expect(effectivePrescription(item, 2).sets).toBe(2);
      expect(effectivePrescription(item, 3)).toMatchObject({ sets: 3, rirMin: 2, rirMax: 3 });
    }
  });

  it('keeps about 3 RIR on other lower-body work in weeks 1–2', () => {
    expect(effectivePrescription(itemOf(state, 'gym-a', 'gym-a-ham-curl'), 1).rirMin).toBe(3);
    expect(effectivePrescription(itemOf(state, 'gym-a', 'gym-a-ham-curl'), 3).rirMin).toBe(2);
    expect(effectivePrescription(itemOf(state, 'gym-c', 'gym-c-calf'), 2).rirMin).toBe(3);
  });

  it('starts a week 1 session with two split squat sets per leg', () => {
    const s = createInitialState();
    const log = startSession(s, 'gym-a', '2026-11-30');
    expect(log.week).toBe(1);
    const ss = log.entries.find((e) => e.itemId === 'gym-a-split-squat')!;
    expect(ss.sets).toHaveLength(4);
    expect(ss.phaseNote).toMatch(/Weeks 1–2/);
    const calf = log.entries.find((e) => e.itemId === 'gym-a-calf')!;
    expect(calf.name).toBe('Left seated calf raise');
    expect(calf.sets.every((x) => x.side === 'L')).toBe(true);
    expect(calf.sets).toHaveLength(2);
  });
});

describe('suggestions from logged history', () => {
  function logPerfect(state: AppState, templateId: string, date: string, rir = 3) {
    const log = startSession(state, templateId, date);
    for (const e of log.entries) {
      for (const s of e.sets) {
        s.weight = s.weight ?? 20;
        s.reps = e.prescription.repMax;
        s.rir = rir;
        s.done = true;
      }
    }
    finishSession(state, log.id);
  }

  it('offers an optional increase for gym lifts but never for physio work or running', () => {
    const state = createInitialState();
    logPerfect(state, 'gym-a', '2026-11-30');
    const split = suggestionForItem(state.logs, state.exercises['db-split-squat'], itemOf(state, 'gym-a', 'gym-a-split-squat'), state.approvals, { week: 2 });
    expect(split?.status).toBe('increase');
    expect(split?.suggested).toBe(22);

    logPerfect(state, 'run-physio', '2026-12-06');
    for (const id of ['run-physio-run', 'run-physio-step-up', 'run-physio-banded-split']) {
      const item = itemOf(state, 'run-physio', id);
      expect(suggestionForItem(state.logs, state.exercises[item.exerciseId], item, state.approvals, { week: 2 })).toBeNull();
    }
  });

  it('judges week 2 sets against the week 3 prescription when the third set is added', () => {
    const state = createInitialState();
    logPerfect(state, 'gym-a', '2026-12-07');
    const item = itemOf(state, 'gym-a', 'gym-a-split-squat');
    expect(suggestionForItem(state.logs, state.exercises['db-split-squat'], item, state.approvals, { week: 3 })?.status).toBe('incomplete');
  });

  it('holds loads in the review week', () => {
    const state = createInitialState();
    logPerfect(state, 'gym-a', '2026-12-28');
    const item = itemOf(state, 'gym-a', 'gym-a-incline');
    expect(suggestionForItem(state.logs, state.exercises['incline-db-press'], item, state.approvals, { week: 6, holdLoads: true })).toBeNull();
    expect(suggestionForItem(state.logs, state.exercises['incline-db-press'], item, state.approvals, { week: 5 })?.status).toBe('increase');
  });
});

describe('running stages', () => {
  it('uses the current stage and only changes when the user moves it', () => {
    const state = createInitialState();
    let log = startSession(state, 'run-physio', '2026-12-06');
    let run = log.entries.find((e) => e.exerciseId === 'run-intervals')!;
    expect(run.prescription).toMatchObject({ sets: 3, repMin: 30, repMax: 30, restMin: 30 });
    expect(run.sets.map((s) => s.reps)).toEqual([30, 30, 30]);
    for (const e of log.entries) for (const s of e.sets) s.done = true;
    finishSession(state, log.id);
    expect(state.settings.runningStage).toBe(0);

    setRunningStage(state, 1, 'Physio OK on 8 Dec');
    expect(state.changes.at(-1)!.kind).toBe('running');
    log = startSession(state, 'run-physio', '2026-12-13');
    run = log.entries.find((e) => e.exerciseId === 'run-intervals')!;
    expect(run.prescription.repMax).toBe(60);
  });
});
