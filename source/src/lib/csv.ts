import type { AppState } from '../types';
import { describePrescription } from './prescription';
import { sortedCheckins } from './stats';

type Cell = string | number | boolean | null | undefined;

/** Escape a value for CSV, and neutralise spreadsheet formula injection in text cells. */
export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  let s = v;
  if (/^[=+@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with a UTF-8 byte-order mark and CRLF line endings so Excel opens it cleanly. */
export function toCSV(rows: Cell[][]): string {
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export const EXERCISE_LOG_HEADER = [
  'date',
  'programme_week',
  'session',
  'session_type',
  'session_status',
  'duration_min',
  'session_difficulty',
  'exercise',
  'exercise_id',
  'role',
  'superset',
  'prescription',
  'set',
  'side',
  'weight_kg',
  'reps_or_seconds',
  'rir',
  'completed',
  'extra_set',
  'technique_controlled',
  'exercise_note',
  'session_note',
  'sample_data',
];

export function exerciseLogRows(state: Pick<AppState, 'logs'>): Cell[][] {
  const rows: Cell[][] = [EXERCISE_LOG_HEADER];
  const logs = [...state.logs].sort((a, b) => (a.date === b.date ? (a.startedAt < b.startedAt ? -1 : 1) : a.date < b.date ? -1 : 1));
  for (const log of logs) {
    for (const e of log.entries) {
      const counter: Record<string, number> = {};
      const sets = e.sets.length ? e.sets : [null];
      for (const s of sets) {
        const sideKey = s?.side ?? '-';
        counter[sideKey] = (counter[sideKey] ?? 0) + 1;
        rows.push([
          log.date,
          log.week ?? null,
          log.templateName,
          log.kind,
          log.status,
          log.durationMin ?? null,
          log.difficulty ?? null,
          e.name,
          e.exerciseId,
          e.role,
          e.superset ?? null,
          describePrescription(e.prescription),
          s ? counter[sideKey] : null,
          s?.side ?? null,
          s?.weight ?? null,
          s?.reps ?? null,
          s?.rir ?? null,
          s ? s.done : false,
          s?.extra ?? false,
          e.techniqueOk,
          e.skipped ? `Skipped. ${e.note}`.trim() : e.note,
          log.note,
          !!log.demo,
        ]);
      }
    }
  }
  return rows;
}

export function bodyRows(state: Pick<AppState, 'checkins'>): Cell[][] {
  const rows: Cell[][] = [
    [
      'date',
      'weight_kg',
      'waist_cm',
      'arm_left_cm',
      'arm_right_cm',
      'sleep_h',
      'knee_pain_0_10',
      'knee_swelling',
      'giving_way_episodes',
      'locking',
      'shoulder_symptoms_0_10',
      'shoulder_note',
      'energy_1_5',
      'note',
    ],
  ];
  for (const c of sortedCheckins(state.checkins)) {
    rows.push([c.date, c.weightKg, c.waistCm, c.armLCm, c.armRCm, c.sleepH, c.kneePain, c.kneeSwelling, c.givingWay, c.locking ?? false, c.shoulder, c.shoulderNote, c.energy, c.note]);
  }
  return rows;
}

export function nutritionRows(state: Pick<AppState, 'nutrition'>): Cell[][] {
  const rows: Cell[][] = [['date', 'time', 'meal', 'food', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'fruit_veg_portions', 'notes']];
  const entries = [...state.nutrition.entries].sort((a, b) => (a.date + (a.time ?? '') < b.date + (b.time ?? '') ? -1 : 1));
  for (const f of entries) rows.push([f.date, f.time, f.meal, f.name, f.kcal, f.protein, f.carbs, f.fat, f.fibre, f.fv, f.notes]);
  return rows;
}
