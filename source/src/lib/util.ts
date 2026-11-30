/** Short unique id. Works without crypto.randomUUID (e.g. on plain-http LAN previews). */
export function uid(prefix = ''): string {
  const rnd =
    typeof crypto !== 'undefined' && 'getRandomValues' in crypto
      ? Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join('')
      : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  return `${prefix}${Date.now().toString(36)}${rnd.slice(0, 10)}`;
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Round to a sensible precision for kg values (avoids 82.49999). */
export const roundKg = (v: number) => Math.round(v * 100) / 100;

export function fmtKg(v: number | null | undefined, unit = true): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  const s = Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return unit ? `${s} kg` : s;
}

export function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  return v.toLocaleString('en-GB', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** Running interval length, always in seconds as the programme writes it: "90 s", "240 s". */
export function fmtSeconds(s: number | null | undefined): string {
  if (s === null || s === undefined) return '–';
  return `${s} s`;
}

/** Rest length: "60 s", "90 s", "2 min", "3 min". */
export function fmtRestSecs(s: number | null | undefined): string {
  if (s === null || s === undefined) return '–';
  return s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s} s`;
}

export function parseNum(s: string): number | null {
  const t = s.replace(',', '.').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function sum(ns: number[]): number {
  return ns.reduce((a, b) => a + b, 0);
}

export function mean(ns: number[]): number | null {
  return ns.length ? sum(ns) / ns.length : null;
}

export function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
