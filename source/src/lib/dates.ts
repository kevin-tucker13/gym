import type { ISODate } from '../types';

/**
 * Date helpers that work on local calendar dates (yyyy-mm-dd strings).
 * Using strings avoids time-zone drift when data is stored or restored.
 */

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISO(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function isISODate(v: unknown): v is ISODate {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(fromISO(v).getTime());
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISO(now);
}

export function addDays(iso: ISODate, n: number): ISODate {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** 1 = Monday ... 7 = Sunday */
export function weekdayOf(iso: ISODate): number {
  const g = fromISO(iso).getDay();
  return g === 0 ? 7 : g;
}

export function startOfWeek(iso: ISODate): ISODate {
  return addDays(iso, 1 - weekdayOf(iso));
}

/** Whole days from a to b (b - a). Rounds to absorb daylight-saving shifts. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86_400_000);
}

export function nowTime(now: Date = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

const fmt = (iso: ISODate, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', opts).format(fromISO(iso));

/** "Mon 19 Oct" */
export const fmtShort = (iso: ISODate) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' });
/** "Monday 19 October" */
export const fmtLong = (iso: ISODate) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' });
/** "19 Oct 2026" */
export const fmtDate = (iso: ISODate) => fmt(iso, { day: 'numeric', month: 'short', year: 'numeric' });
/** "19 Oct" */
export const fmtDayMonth = (iso: ISODate) => fmt(iso, { day: 'numeric', month: 'short' });
/** "Mon" */
export const fmtWeekday = (iso: ISODate) => fmt(iso, { weekday: 'short' });

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function minutesBetween(startIso: string, endIso: string): number {
  return Math.max(0, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60_000));
}
