import { describe, expect, it } from 'vitest';
import { createInitialState } from '../data/seed';
import { addDays, diffDays, weekdayOf } from './dates';
import { buildPlan, programmeWeekOf, summariseWeek, trainingOn, weekDates } from './schedule';
import { deleteSession, finishSession, movePlanned, setPlanStatus, startSession } from './session';

describe('dates', () => {
  it('handles the clocks changing without drifting', () => {
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(diffDays('2026-11-30', '2026-12-14')).toBe(14);
    expect(weekdayOf('2026-11-29')).toBe(7);
  });
});

describe('7 December – 13 January plan', () => {
  const state = createInitialState();

  it('follows the weekly schedule', () => {
    const plan = buildPlan(state);
    const week1 = weekDates(state.settings.programmeStart, 1);
    expect(week1[0]).toBe('2026-12-07');
    const names = week1.map((d) => plan.filter((p) => p.date === d).map((p) => p.template.name).join());
    expect(names).toEqual(['Gym A', 'Physiotherapy', 'Gym B', 'Physiotherapy', 'Gym C', 'Recovery', 'Running & physiotherapy']);
    expect(trainingOn(plan, week1[5])).toHaveLength(0);
  });

  it('ends on 13 January', () => {
    const plan = buildPlan(state);
    expect(plan.at(-1)!.date).toBe('2027-01-13');
    expect(plan.filter((p) => p.week === 6).map((p) => p.template.name)).toEqual(['Gym A', 'Physiotherapy', 'Gym B']);
    expect(plan.filter((p) => p.template.kind !== 'rest')).toHaveLength(33);
    expect(programmeWeekOf(state.settings.programmeStart, '2027-01-11')).toBe(6);
  });

  it('reschedules, skips and completes sessions', () => {
    const s = structuredClone(state);
    let plan = buildPlan(s);
    const christmas = plan.find((p) => p.date === '2026-12-25')!;
    expect(christmas.template.name).toBe('Gym C');
    movePlanned(s, christmas, '2026-12-26');
    plan = buildPlan(s);
    const moved = plan.find((p) => p.key === christmas.key)!;
    expect(moved.date).toBe('2026-12-26');
    expect(moved.moved).toBe(true);

    setPlanStatus(s, plan.find((p) => p.week === 3 && p.templateId === 'physio-thu')!.key, 'skipped');
    const log = startSession(s, 'gym-c', '2026-12-26', moved);
    expect(log.week).toBe(3);
    finishSession(s, log.id, { difficulty: 7 });
    plan = buildPlan(s);
    const sum = summariseWeek(plan, s.logs, weekDates(s.settings.programmeStart, 3));
    expect(sum.gymDone).toBe(1);
    expect(sum.skipped).toBe(1);

    deleteSession(s, log.id);
    expect(buildPlan(s).find((p) => p.key === christmas.key)!.status).toBe('planned');
  });

  it('prevents two sessions running at once', () => {
    const s = structuredClone(state);
    startSession(s, 'gym-a', '2026-12-07');
    expect(() => startSession(s, 'gym-b', '2026-12-07')).toThrow('already in progress');
  });
});
