import type { AppState, ISODate, PlannedSession, ProgrammePhase, SessionLog, SessionTemplate } from '../types';
import { addDays, diffDays } from './dates';

export const planKey = (week: number, templateId: string) => `${week}:${templateId}`;

/** Programme week (1-based) that contains the given date. Can be < 1 or > programmeWeeks. */
export function programmeWeekOf(start: ISODate, date: ISODate): number {
  return Math.floor(diffDays(start, date) / 7) + 1;
}

export function weekDates(start: ISODate, week: number): ISODate[] {
  const first = addDays(start, (week - 1) * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export function phaseOf(state: Pick<AppState, 'programme'>, week: number): ProgrammePhase | undefined {
  return state.programme.phases.find((p) => p.week === week);
}

/** True when the date falls inside the planned programme. */
export function inProgramme(settings: AppState['settings'], date: ISODate): boolean {
  const week = programmeWeekOf(settings.programmeStart, date);
  if (week < 1 || week > settings.programmeWeeks) return false;
  return !settings.programmeEnd || date <= settings.programmeEnd;
}

function plannedFor(state: Pick<AppState, 'schedule' | 'settings'>, template: SessionTemplate, week: number): PlannedSession {
  const originalDate = addDays(state.settings.programmeStart, (week - 1) * 7 + (template.weekday - 1));
  const key = planKey(week, template.id);
  const o = state.schedule[key] ?? {};
  const date = o.date ?? originalDate;
  return {
    key,
    week,
    templateId: template.id,
    template,
    originalDate,
    date,
    status: o.status ?? 'planned',
    note: o.note ?? '',
    logId: o.logId,
    moved: date !== originalDate,
  };
}

/** Every planned session in the programme, including rest days. Days after programmeEnd are not planned. */
export function buildPlan(state: Pick<AppState, 'schedule' | 'settings' | 'templates'>): PlannedSession[] {
  const out: PlannedSession[] = [];
  const end = state.settings.programmeEnd;
  for (let w = 1; w <= state.settings.programmeWeeks; w++) {
    for (const t of state.templates) {
      const p = plannedFor(state, t, w);
      if (end && p.originalDate > end) continue;
      out.push(p);
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.template.weekday - b.template.weekday : a.date < b.date ? -1 : 1));
}

export function plannedOn(plan: PlannedSession[], date: ISODate): PlannedSession[] {
  return plan.filter((p) => p.date === date);
}

/** Sessions that need doing on a date (excludes rest days). */
export function trainingOn(plan: PlannedSession[], date: ISODate): PlannedSession[] {
  return plannedOn(plan, date).filter((p) => p.template.kind !== 'rest');
}

/** Logs that were started without a plan entry (extra or catch-up sessions). */
export function unplannedLogsOn(logs: SessionLog[], date: ISODate): SessionLog[] {
  return logs.filter((l) => l.date === date && !l.plannedKey);
}

export interface WeekSummary {
  gymDone: number;
  gymPlanned: number;
  physioDone: number;
  physioPlanned: number;
  skipped: number;
}

export function summariseWeek(plan: PlannedSession[], logs: SessionLog[], dates: ISODate[]): WeekSummary {
  const inWeek = plan.filter((p) => dates.includes(p.date) && p.template.kind !== 'rest');
  const extra = logs.filter((l) => dates.includes(l.date) && !l.plannedKey && l.status === 'completed');
  const count = (kind: 'gym' | 'physio') => ({
    planned: inWeek.filter((p) => p.template.kind === kind).length,
    done: inWeek.filter((p) => p.template.kind === kind && p.status === 'completed').length + extra.filter((l) => l.kind === kind).length,
  });
  const g = count('gym');
  const p = count('physio');
  return {
    gymDone: g.done,
    gymPlanned: g.planned,
    physioDone: p.done,
    physioPlanned: p.planned,
    skipped: inWeek.filter((x) => x.status === 'skipped').length,
  };
}
