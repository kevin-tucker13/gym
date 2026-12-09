import { describe, expect, it } from 'vitest';
import { createInitialState } from '../data/seed';
import { e1rm, personalBests, recentClinicalFlags, sessionVolume, setPB, setsPerMuscle, weeklyAverageWeight } from './stats';
import { finishSession, startSession } from './session';
import { weekDates } from './schedule';
import { weekdayOf } from './dates';

type State = ReturnType<typeof createInitialState>;

function inclineSession(state: State, date: string, weight: number, reps: number[]) {
  const log = startSession(state, 'gym-a', date);
  for (const e of log.entries) {
    if (e.exerciseId !== 'incline-db-press') continue;
    e.sets.forEach((s, i) => {
      s.weight = weight;
      s.reps = reps[i] ?? null;
      s.done = reps[i] !== undefined;
    });
  }
  finishSession(state, log.id);
  return log;
}

function fullWeek(state: State, week: number) {
  for (const d of weekDates(state.settings.programmeStart, week)) {
    const t = state.templates.find((x) => x.weekday === weekdayOf(d));
    if (!t || t.kind === 'rest') continue;
    const log = startSession(state, t.id, d);
    for (const e of log.entries) for (const s of e.sets) Object.assign(s, { weight: s.weight ?? 10, done: true });
    finishSession(state, log.id);
  }
}

describe('training statistics', () => {
  it('calculates volume, PBs and estimated strength', () => {
    const s = createInitialState();
    const a = inclineSession(s, '2026-12-07', 26, [12, 11, 10]);
    expect(sessionVolume(a)).toBe(26 * 33);
    inclineSession(s, '2026-12-14', 28, [9, 8, 8]);
    const pb = personalBests(s.logs, 'incline-db-press');
    expect(pb.heaviest).toMatchObject({ weight: 28, reps: 9 });
    expect(pb.bestSessionVolume?.volume).toBe(26 * 33);
    expect(e1rm(100, 5)).toBeCloseTo(116.67, 1);
    expect(e1rm(100, 15)).toBeNull();
  });

  it('detects weight and rep PBs against earlier sessions only', () => {
    const s = createInitialState();
    inclineSession(s, '2026-12-07', 26, [12, 11, 10]);
    const log = startSession(s, 'gym-a', '2026-12-14');
    expect(setPB(s.logs, 'incline-db-press', { id: 'x', weight: 28, reps: 8, rir: 2, done: true }, log.id)).toBe('weight');
    expect(setPB(s.logs, 'incline-db-press', { id: 'y', weight: 26, reps: 13, rir: 1, done: true }, log.id)).toBe('reps');
    expect(setPB(s.logs, 'incline-db-press', { id: 'z', weight: 26, reps: 12, rir: 1, done: true }, log.id)).toBeNull();
  });

  it('matches the planned weekly sets per muscle in weeks 3–5', () => {
    const s = createInitialState();
    fullWeek(s, 3);
    const [from, , , , , , to] = weekDates(s.settings.programmeStart, 3);
    const m = setsPerMuscle(s.logs, s.exercises, from, to, false);
    expect(m.quads).toMatchObject({ L: 6, R: 6 });
    expect(m.hamstrings).toMatchObject({ L: 9, R: 5 });
    expect(m.glutes).toMatchObject({ L: 9, R: 9 });
    expect(m.calves).toMatchObject({ L: 9, R: 3 });
    expect(m.chest.total).toBe(10);
    expect(m.back.total).toBe(10);
    expect(m['side-delts'].total).toBe(10);
    expect(m['rear-delts'].total).toBe(3);
    expect(m.biceps.total).toBe(6);
    expect(m.triceps.total).toBe(5);
    expect(m.abs.total).toBe(6);
  });

  it('keeps the optional fourth sets in week 4', () => {
    const s = createInitialState();
    fullWeek(s, 4);
    const [from, , , , , , to] = weekDates(s.settings.programmeStart, 4);
    const m = setsPerMuscle(s.logs, s.exercises, from, to, false);
    expect(m.chest.total).toBe(10);
    expect(m.back.total).toBe(10);
    expect(m['side-delts'].total).toBe(10);
    expect(m.quads).toMatchObject({ L: 6, R: 6 });
  });

  it('uses two sets on the heavy leg lifts in weeks 1–2', () => {
    const s = createInitialState();
    fullWeek(s, 1);
    const [from, , , , , , to] = weekDates(s.settings.programmeStart, 1);
    const m = setsPerMuscle(s.logs, s.exercises, from, to, false);
    expect(m.quads).toMatchObject({ L: 4, R: 4 });
    expect(m.hamstrings).toMatchObject({ L: 8, R: 4 });
  });

  it('averages morning weight per Monday–Sunday week', () => {
    const w = weeklyAverageWeight({
      '2026-12-07': { date: '2026-12-07', weightKg: 91 },
      '2026-12-09': { date: '2026-12-09', weightKg: 90.6 },
      '2026-12-14': { date: '2026-12-14', weightKg: 90.4 },
    });
    expect(w).toEqual([
      { weekStart: '2026-12-07', average: 90.8, count: 2 },
      { weekStart: '2026-12-14', average: 90.4, count: 1 },
    ]);
  });

  it('raises the clinical-review reminder for giving way, locking or new swelling', () => {
    const flags = recentClinicalFlags(
      {
        '2026-11-20': { date: '2026-11-20', kneeSwelling: 'none' },
        '2026-11-28': { date: '2026-11-28', kneeSwelling: 'mild' },
        '2026-11-29': { date: '2026-11-29', givingWay: 1, locking: true },
      },
      [],
      '2026-11-30',
    );
    expect(flags.map((f) => f.kind).sort()).toEqual(['giving-way', 'locking', 'swelling']);
    expect(recentClinicalFlags({ '2026-11-29': { date: '2026-11-29', givingWay: 0, kneeSwelling: 'none' } }, [], '2026-11-30')).toHaveLength(0);
  });
});
