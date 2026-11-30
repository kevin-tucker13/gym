import { describe, expect, it } from 'vitest';
import { createInitialState, SEED_EXERCISES } from '../data/seed';
import { addSampleData, removeSampleData } from '../data/sample';
import { csvCell, exerciseLogRows, toCSV } from './csv';
import { makeBackup, migrate, parseBackup } from './backup';
import { fmtPrescription, fmtRest, fmtRir } from './prescription';
import { finishSession, setApproval, startSession, updateItemPrescription } from './session';
import { buildPlan } from './schedule';

describe('seed programme integrity', () => {
  const s = createInitialState();

  it('every session item points at a real exercise and approval', () => {
    for (const t of s.templates) {
      for (const i of t.items) {
        expect(s.exercises[i.exerciseId]).toBeDefined();
        if (i.approvalId) expect(s.approvals[i.approvalId]).toBeDefined();
      }
    }
    for (const e of SEED_EXERCISES) if (e.approvalId) expect(s.approvals[e.approvalId]).toBeDefined();
  });

  it('keeps physiotherapy and running clinician-controlled', () => {
    for (const e of Object.values(s.exercises)) if (e.domain !== 'gym') expect(e.progression).toBe('clinician');
  });

  it('matches the programme document', () => {
    const a = s.templates.find((t) => t.id === 'gym-a')!;
    const names = a.items.map((i) => `${i.superset ? `${i.superset}. ` : ''}${i.label ?? s.exercises[i.exerciseId].name}`);
    expect(names).toEqual([
      'Heavy DB split squat',
      'Single-leg seated hamstring curl',
      'Left seated calf raise',
      'A1. Incline DB press',
      'A2. Chest-supported row',
      'B1. DB lateral raise',
      'B2. Cable crunch',
      'DB biceps curl',
    ]);
    const split = a.items[0].prescription;
    expect(fmtPrescription(split)).toBe('3 × 5–8 each');
    expect(fmtRest(split)).toBe('Rest 3 min');
    expect(fmtRir(split)).toBe('RIR 2–3');
    expect(fmtRest(a.items[3].prescription)).toBe('Rest as needed');
    expect(fmtRest(a.items[4].prescription)).toBe('Rest 90 s');
    const b = s.templates.find((t) => t.id === 'gym-b')!;
    expect(b.items.find((i) => i.exerciseId === 'db-lateral-raise')!.optional).toBe(true);
    expect(fmtPrescription(b.items.find((i) => i.id === 'gym-b-calf')!.prescription)).toBe('2 × 20–30');
    const sun = s.templates.find((t) => t.weekday === 7)!;
    expect(sun.items.map((i) => i.exerciseId)).toEqual(['run-intervals', 'step-up-driver', 'banded-split-squat']);
  });
});

describe('CSV export', () => {
  it('escapes commas, quotes and formula-like text', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell(null)).toBe('');
    expect(toCSV([['a', 1]]).startsWith('﻿a,1')).toBe(true);
  });

  it('writes one row per logged set with snapshots', () => {
    const s = createInitialState();
    const log = startSession(s, 'gym-a', '2026-11-30');
    const inc = log.entries.find((e) => e.exerciseId === 'incline-db-press')!;
    inc.sets.forEach((st) => Object.assign(st, { weight: 26, reps: 10, rir: 2, done: true }));
    finishSession(s, log.id);
    const header = rows0(s);
    const idx = header.indexOf('exercise_id');
    const rows = exerciseLogRows(s).filter((r) => r[idx] === 'incline-db-press');
    expect(rows).toHaveLength(3);
    expect(rows[0][header.indexOf('superset')]).toBe('A1');
    expect(rows[0][header.indexOf('weight_kg')]).toBe(26);
  });
});

const rows0 = (s: ReturnType<typeof createInitialState>) => exerciseLogRows(s)[0] as string[];

describe('backup and restore', () => {
  it('round-trips state through JSON', () => {
    const s = createInitialState();
    addSampleData(s);
    const parsed = parseBackup(JSON.stringify(makeBackup(s)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.state.logs.length).toBe(s.logs.length);
  });

  it('rejects files that are not backups', () => {
    expect(parseBackup('not json').ok).toBe(false);
    expect(parseBackup('{"hello":1}').ok).toBe(false);
  });

  it('refuses backups from a newer schema', () => {
    const s = createInitialState();
    expect(parseBackup(JSON.stringify({ ...makeBackup(s), state: { ...s, schemaVersion: 99 } })).ok).toBe(false);
  });

  it('removes sample data cleanly', () => {
    const s = createInitialState();
    addSampleData(s);
    expect(s.logs.length).toBeGreaterThan(0);
    removeSampleData(s);
    expect(s.logs).toHaveLength(0);
    expect(Object.keys(s.checkins)).toHaveLength(0);
  });
});

describe('upgrading data saved by the previous programme', () => {
  // Shape of data saved by version 1 (19 Oct programme).
  const v1 = {
    schemaVersion: 1,
    profile: { name: '', startWeightKg: 90, priorityMuscles: ['biceps', 'core'], medicalContext: 'kept' },
    settings: { programmeStart: '2026-10-19', programmeWeeks: 12, involvedSide: 'L', restSound: false, restVibrate: true, restDefault: 'min', nutritionEnabled: true },
    exercises: {
      'bench-press': { id: 'bench-press', name: 'Barbell bench press', domain: 'gym', primary: ['chest'], secondary: ['triceps'], tracking: 'weight-reps', sides: 'none', increment: 2.5, progression: 'double', cues: [], setupNotes: 'Rack pins 4' },
      'cable-crunch': { id: 'cable-crunch', name: 'Weighted cable crunch', domain: 'gym', primary: ['core'], secondary: [], tracking: 'weight-reps', sides: 'none', increment: 2.5, progression: 'double', cues: [], setupNotes: 'Rope, pin 12' },
    },
    templates: [{ id: 'gym-a', name: 'Full Body A', focus: 'Quads, chest and arms', kind: 'gym', weekday: 1, items: [] }],
    approvals: { 'appr-leg-press': { id: 'appr-leg-press', label: 'Leg press', detail: '', kind: 'gym-loading', approved: true } },
    changes: [],
    schedule: { '1:gym-a': { date: '2026-10-20', status: 'completed', logId: 'old1' } },
    logs: [
      {
        id: 'old1',
        date: '2026-10-20',
        templateId: 'gym-a',
        templateName: 'Full Body A',
        kind: 'gym',
        plannedKey: '1:gym-a',
        status: 'completed',
        startedAt: '2026-10-20T17:00:00.000Z',
        durationMin: 50,
        note: '',
        entries: [
          {
            id: 'e1',
            itemId: 'gym-a-bench',
            exerciseId: 'bench-press',
            name: 'Barbell bench press',
            role: 'programme',
            section: 'main',
            domain: 'gym',
            tracking: 'weight-reps',
            sides: 'none',
            prescription: { sets: 3, repMin: 4, repMax: 6 },
            approvalGranted: true,
            progressionEligible: true,
            sets: [{ id: 's1', weight: 80, reps: 6, rir: 2, done: true }],
            techniqueOk: true,
            note: '',
          },
        ],
        symptoms: {},
      },
    ],
    activeLogId: null,
    checkins: { '2026-10-21': { date: '2026-10-21', weightKg: 89.5 } },
    photos: [],
    assessments: [{ id: 'a1', date: '2026-10-02', testId: 'hamstring-curl', measure: 'max', left: 30, right: 45 }],
  };

  it('installs the new programme and keeps every log, check-in and result', () => {
    const m = migrate(structuredClone(v1));
    expect(m.schemaVersion).toBe(2);
    expect(m.settings).toMatchObject({ programmeStart: '2026-11-30', programmeEnd: '2027-01-06', programmeWeeks: 6, runningStage: 0, restSound: false });
    expect(m.templates.map((t) => t.name)).toContain('Running & physiotherapy');
    expect(m.schedule).toEqual({});
    expect(m.logs).toHaveLength(1);
    expect(m.logs[0].entries[0].name).toBe('Barbell bench press');
    expect(m.checkins['2026-10-21'].weightKg).toBe(89.5);
    expect(m.assessments).toHaveLength(1);
    expect(m.profile.startWeightKg).toBe(90);
    expect(m.profile.medicalContext).toBe('kept');
    expect(m.exercises['bench-press'].archived).toBe(true);
    expect(m.exercises['cable-crunch']).toMatchObject({ name: 'Cable crunch', primary: ['abs'], setupNotes: 'Rope, pin 12' });
    expect(m.exercises['cable-crunch'].archived).toBeFalsy();
    expect(m.changes.at(-1)!.kind).toBe('programme');
    expect(buildPlan(m)[0].date).toBe('2026-11-30');
  });

  it('upgrades a restored version 1 backup the same way', () => {
    const r = parseBackup(JSON.stringify({ app: 'strength-recovery', schemaVersion: 1, exportedAt: '2026-10-19T09:00:00Z', state: v1 }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.programme.name).toMatch(/Strength, muscle growth/);
  });

  it('does not reinstall the programme on version 2 data', () => {
    const s = createInitialState();
    s.templates[0].name = 'My Gym A';
    expect(migrate(JSON.parse(JSON.stringify(s))).templates[0].name).toBe('My Gym A');
  });
});

describe('history is preserved when the programme changes', () => {
  it('keeps the logged prescription and records the change separately', () => {
    const s = createInitialState();
    const log = startSession(s, 'gym-a', '2026-12-14');
    finishSession(s, log.id);
    updateItemPrescription(s, 'gym-a', 'gym-a-incline', { sets: 4, repMin: 6, repMax: 10, restMin: 120, restMax: 120 }, 'Strength block');
    expect(s.logs[0].entries.find((e) => e.exerciseId === 'incline-db-press')!.prescription.sets).toBe(3);
    expect(s.changes).toHaveLength(1);
    expect(s.changes[0].before).toMatch(/3 × 8–12/);
    expect(s.changes[0].after).toMatch(/4 × 6–10/);
  });

  it('logs approval changes', () => {
    const s = createInitialState();
    s.approvals['appr-x'] = { id: 'appr-x', label: 'Test', detail: '', kind: 'proposed-exercise', approved: false };
    setApproval(s, 'appr-x', true, 'Physio OK');
    expect(s.approvals['appr-x'].approved).toBe(true);
    expect(s.changes[0].kind).toBe('approval');
  });

  it('marks the optional lateral raise as skipped when not done', () => {
    const s = createInitialState();
    const log = startSession(s, 'gym-b', '2026-12-02');
    finishSession(s, log.id);
    expect(s.logs[0].entries.find((e) => e.optional)!.skipped).toBe(true);
  });
});
