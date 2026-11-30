import type { PhaseOverride, Prescription, SessionItem } from '../types';

export function fmtSets(p: Prescription): string {
  return p.setsMax && p.setsMax > p.sets ? `${p.sets}–${p.setsMax}` : `${p.sets}`;
}

export function fmtReps(p: Prescription): string {
  return p.repMax > p.repMin ? `${p.repMin}–${p.repMax}` : `${p.repMin}`;
}

/** "3 × 8–12 per arm" */
export function fmtPrescription(p: Prescription, unit?: 'seconds'): string {
  if (unit === 'seconds') return `${fmtSets(p)} × ${p.repMin === p.repMax ? p.repMin : fmtReps(p)} s`;
  const per = p.perSide ? (p.perSide === 'leg' || p.perSide === 'arm' ? ' each' : ' per side') : '';
  return `${fmtSets(p)} × ${fmtReps(p)}${per}`;
}

/** "RIR 2–3", "RIR 2", or '' */
export function fmtRir(p: Prescription): string {
  if (p.rirMin === undefined) return '';
  const max = p.rirMax ?? p.rirMin;
  return max > p.rirMin ? `RIR ${p.rirMin}–${max}` : `RIR ${p.rirMin}`;
}

function fmtSecondsShort(s: number): string {
  if (s % 60 === 0) return `${s / 60}`;
  return `${s}`;
}

/** "Rest 2–3 min", "Rest 60–90 s", "Rest as needed" */
export function fmtRest(p: Prescription): string {
  const a = p.restMin;
  const b = p.restMax ?? p.restMin;
  if (a === undefined || b === undefined) return 'Rest as needed';
  const minutes = a % 60 === 0 && b % 60 === 0;
  if (minutes) return a === b ? `Rest ${fmtSecondsShort(a)} min` : `Rest ${fmtSecondsShort(a)}–${fmtSecondsShort(b)} min`;
  return a === b ? `Rest ${a} s` : `Rest ${a}–${b} s`;
}

/** Number of set rows to show for one side. */
export function plannedSetCount(p: Prescription): number {
  return Math.max(1, p.setsMax ?? p.sets);
}

export function prescriptionEquals(a: Prescription, b: Prescription): boolean {
  return JSON.stringify(normalise(a)) === JSON.stringify(normalise(b));
}

function normalise(p: Prescription) {
  return {
    sets: p.sets,
    setsMax: p.setsMax ?? null,
    repMin: p.repMin,
    repMax: p.repMax,
    perSide: p.perSide ?? null,
    restMin: p.restMin ?? null,
    restMax: p.restMax ?? null,
    rirMin: p.rirMin ?? null,
    rirMax: p.rirMax ?? null,
    load: p.load ?? null,
    fixedLoadKg: p.fixedLoadKg ?? null,
    tbc: !!p.tbc,
    note: p.note ?? null,
  };
}

/** Human-readable full description used in the change log. */
export function describePrescription(p: Prescription): string {
  const parts = [p.tbc ? `${fmtPrescription(p)} (to be confirmed)` : fmtPrescription(p), fmtRest(p)];
  const rir = fmtRir(p);
  if (rir) parts.push(rir);
  if (p.load) parts.push(p.load);
  if (p.note) parts.push(p.note);
  return parts.join('; ');
}

/** The phase override that applies to an item in a given programme week, if any. */
export function phaseFor(item: Pick<SessionItem, 'phases'>, week: number | undefined): PhaseOverride | undefined {
  if (week === undefined) return undefined;
  return item.phases?.find((ph) => ph.weeks.includes(week));
}

/** The prescription that applies to an item in a given programme week. */
export function effectivePrescription(item: Pick<SessionItem, 'prescription' | 'phases'>, week: number | undefined): Prescription {
  const ph = phaseFor(item, week);
  return ph ? { ...item.prescription, ...ph.prescription } : item.prescription;
}
