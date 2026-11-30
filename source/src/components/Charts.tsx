import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ISODate } from '../types';
import { diffDays, fmtDayMonth } from '../lib/dates';

/**
 * Lightweight SVG charts (no chart library), drawn for the dark theme:
 * 2px lines, ≥8px markers, recessive grid, one y-axis, legends for multi-series,
 * hover/tap tooltips, and a table view for every chart.
 */

export interface Point {
  x: ISODate;
  y: number;
}

export interface LineSeries {
  name: string;
  color: string;
  points: Point[];
  dashed?: boolean;
  /** Draw markers only (no connecting line). */
  dotsOnly?: boolean;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || 320);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => setW(Math.max(200, Math.round(entries[0].contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const span = max - min;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

const fmtTick = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10));

function Legend({ items }: { items: { name: string; color: string; box?: boolean; dashed?: boolean }[] }) {
  if (items.length < 2) return null;
  return (
    <div className="legend">
      {items.map((i) => (
        <span className="key" key={i.name}>
          <span className={`swatch${i.box ? ' box' : ''}`} style={{ background: i.dashed ? `repeating-linear-gradient(90deg, ${i.color} 0 4px, transparent 4px 7px)` : i.color }} />
          {i.name}
        </span>
      ))}
    </div>
  );
}

function TableToggle({ children, label }: { children: ReactNode; label: string }) {
  return (
    <details className="cues">
      <summary>Show {label} as a table</summary>
      <div className="table-wrap">{children}</div>
    </details>
  );
}

export function LineChart({
  series,
  height = 200,
  unit = '',
  label,
  zeroBased = false,
  emptyText = 'No data yet.',
  yFormat = (v: number) => `${Math.round(v * 10) / 10}${unit ? ` ${unit}` : ''}`,
}: {
  series: LineSeries[];
  height?: number;
  unit?: string;
  label: string;
  zeroBased?: boolean;
  emptyText?: string;
  yFormat?: (v: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<ISODate | null>(null);
  const all = useMemo(() => series.flatMap((s) => s.points), [series]);
  const dates = useMemo(() => [...new Set(all.map((p) => p.x))].sort(), [all]);

  if (all.length === 0) return <div className="chart-empty">{emptyText}</div>;

  const pad = { l: 40, r: 12, t: 10, b: 24 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const x0 = dates[0];
  const span = Math.max(1, diffDays(x0, dates[dates.length - 1]));
  const ys = all.map((p) => p.y);
  let yMin = zeroBased ? 0 : Math.min(...ys);
  let yMax = Math.max(...ys);
  const yPad = (yMax - yMin) * 0.12 || Math.max(1, Math.abs(yMax) * 0.05);
  if (!zeroBased) yMin -= yPad;
  yMax += yPad;
  const ticks = niceTicks(yMin, yMax);
  yMin = Math.min(yMin, ticks[0]);
  yMax = Math.max(yMax, ticks[ticks.length - 1]);
  const sx = (d: ISODate) => pad.l + (dates.length === 1 ? iw / 2 : (diffDays(x0, d) / span) * iw);
  const sy = (v: number) => pad.t + ih - ((v - yMin) / (yMax - yMin)) * ih;

  const xTickCount = Math.min(dates.length, Math.max(2, Math.floor(iw / 80)));
  const xTicks = dates.length === 1 ? dates : Array.from({ length: xTickCount }, (_, i) => dates[Math.round((i / (xTickCount - 1)) * (dates.length - 1))]);

  const onMove = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const x = clientX - rect.left;
    let best = dates[0];
    let bd = Infinity;
    for (const d of dates) {
      const dd = Math.abs(sx(d) - x);
      if (dd < bd) {
        bd = dd;
        best = d;
      }
    }
    setHover(best);
  };

  const hx = hover ? sx(hover) : 0;
  const hoverRows = hover ? series.map((s) => ({ s, p: s.points.find((p) => p.x === hover) })).filter((r) => r.p) : [];

  return (
    <div>
      <Legend items={series.map((s) => ({ name: s.name, color: s.color, dashed: s.dashed }))} />
      <div className="chart" ref={ref} onPointerMove={(e) => onMove(e.clientX)} onPointerDown={(e) => onMove(e.clientX)} onPointerLeave={() => setHover(null)}>
        <svg width={width} height={height} role="img" aria-label={label}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="gridline" x1={pad.l} x2={width - pad.r} y1={sy(t)} y2={sy(t)} />
              <text className="tick" x={pad.l - 6} y={sy(t) + 4} textAnchor="end">
                {fmtTick(t)}
              </text>
            </g>
          ))}
          <line className="baseline" x1={pad.l} x2={width - pad.r} y1={pad.t + ih} y2={pad.t + ih} />
          {xTicks.map((d, i) => (
            <text key={`${d}-${i}`} className="tick" x={sx(d)} y={height - 6} textAnchor={dates.length === 1 ? 'middle' : i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}>
              {fmtDayMonth(d)}
            </text>
          ))}
          {series.map((s) => {
            const pts = [...s.points].sort((a, b) => (a.x < b.x ? -1 : 1));
            const d = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
            return (
              <g key={s.name}>
                {!s.dotsOnly && pts.length > 1 && <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '5 4' : undefined} />}
                {pts.map((p) => (
                  <circle key={p.x} cx={sx(p.x)} cy={sy(p.y)} r={s.dotsOnly ? 3.5 : pts.length > 24 ? 2.5 : 4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
                ))}
              </g>
            );
          })}
          {hover && <line x1={hx} x2={hx} y1={pad.t} y2={pad.t + ih} stroke="var(--text-3)" strokeWidth={1} />}
        </svg>
        {hover && hoverRows.length > 0 && (
          <div className="chart-tip" style={{ left: Math.min(Math.max(hx - 70, 0), width - 150), top: 0 }}>
            <div className="muted">{fmtDayMonth(hover)}</div>
            {hoverRows.map(({ s, p }) => (
              <div key={s.name} className="row" style={{ gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, background: s.color, display: 'inline-block' }} />
                <span>{series.length > 1 ? `${s.name}: ` : ''}</span>
                <strong className="num">{yFormat(p!.y)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
      <TableToggle label={label.toLowerCase()}>
        <table className="data">
          <thead>
            <tr>
              <th>Date</th>
              {series.map((s) => (
                <th key={s.name} className="r">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...dates].reverse().map((d) => (
              <tr key={d}>
                <td>{fmtDayMonth(d)}</td>
                {series.map((s) => {
                  const p = s.points.find((x) => x.x === d);
                  return (
                    <td key={s.name} className="r">
                      {p ? yFormat(p.y) : '–'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

export interface BarSeries {
  name: string;
  color: string;
  values: (number | null)[];
}

export function BarChart({
  categories,
  series,
  height = 190,
  label,
  yFormat = (v: number) => String(Math.round(v * 10) / 10),
  emptyText = 'No data yet.',
}: {
  categories: string[];
  series: BarSeries[];
  height?: number;
  label: string;
  yFormat?: (v: number) => string;
  emptyText?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const vals = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (!vals.length || vals.every((v) => v === 0)) return <div className="chart-empty">{emptyText}</div>;

  const pad = { l: 40, r: 8, t: 10, b: 26 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const ticks = niceTicks(0, Math.max(...vals));
  const yMax = ticks[ticks.length - 1] || 1;
  const sy = (v: number) => pad.t + ih - (v / yMax) * ih;
  const band = iw / categories.length;
  const groupW = Math.min(band * 0.7, 26 * series.length + 2 * (series.length - 1));
  const barW = (groupW - 2 * (series.length - 1)) / series.length;
  const labelEvery = Math.ceil(categories.length / Math.max(1, Math.floor(iw / 44)));

  return (
    <div>
      <Legend items={series.map((s) => ({ name: s.name, color: s.color, box: true }))} />
      <div className="chart" ref={ref} onPointerLeave={() => setHover(null)}>
        <svg width={width} height={height} role="img" aria-label={label}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="gridline" x1={pad.l} x2={width - pad.r} y1={sy(t)} y2={sy(t)} />
              <text className="tick" x={pad.l - 6} y={sy(t) + 4} textAnchor="end">
                {fmtTick(t)}
              </text>
            </g>
          ))}
          {categories.map((c, i) => {
            const gx = pad.l + i * band + (band - groupW) / 2;
            return (
              <g key={`${c}-${i}`} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                <rect x={pad.l + i * band} y={pad.t} width={band} height={ih} fill={hover === i ? 'rgba(255,255,255,0.04)' : 'transparent'} />
                {series.map((s, si) => {
                  const v = s.values[i];
                  if (v === null || v === undefined || v <= 0) return null;
                  const h = Math.max(1, pad.t + ih - sy(v));
                  const x = gx + si * (barW + 2);
                  const r = Math.min(4, barW / 2, h);
                  const y = sy(v);
                  const d = `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + barW - r}Q${x + barW},${y} ${x + barW},${y + r}V${y + h}Z`;
                  return <path key={s.name} d={d} fill={s.color} />;
                })}
                {i % labelEvery === 0 && (
                  <text className="tick" x={pad.l + i * band + band / 2} y={height - 8} textAnchor="middle">
                    {c}
                  </text>
                )}
              </g>
            );
          })}
          <line className="baseline" x1={pad.l} x2={width - pad.r} y1={pad.t + ih} y2={pad.t + ih} />
        </svg>
        {hover !== null && (
          <div className="chart-tip" style={{ left: Math.min(Math.max(pad.l + hover * band + band / 2 - 70, 0), width - 150), top: 0 }}>
            <div className="muted">{categories[hover]}</div>
            {series.map((s) => (
              <div key={s.name} className="row" style={{ gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: s.color, display: 'inline-block' }} />
                <span>{series.length > 1 ? `${s.name}: ` : ''}</span>
                <strong className="num">{s.values[hover] === null ? '–' : yFormat(s.values[hover] as number)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
      <TableToggle label={label.toLowerCase()}>
        <table className="data">
          <thead>
            <tr>
              <th />
              {series.map((s) => (
                <th key={s.name} className="r">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {categories.map((c, i) => (
              <tr key={`${c}-${i}`}>
                <td>{c}</td>
                {series.map((s) => (
                  <td key={s.name} className="r">
                    {s.values[i] === null ? '–' : yFormat(s.values[i] as number)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

export interface VolumeRow {
  label: string;
  value: number;
  target?: number;
  targetMax?: number;
  emphasis?: boolean;
}

/** Horizontal bars of weekly sets with each row's planned target marked. */
export function VolumeBars({ rows }: { rows: VolumeRow[] }) {
  const m = Math.max(1, ...rows.map((r) => Math.max(r.value, r.targetMax ?? r.target ?? 0))) * 1.1;
  return (
    <div className="vol" role="list">
      {rows.map((r) => {
        const t = r.target;
        const tm = r.targetMax;
        const text = t === undefined ? `${r.value}` : `${r.value} / ${tm ? `${t}–${tm}` : t}`;
        return (
          <div className="vol-row" role="listitem" key={r.label} aria-label={`${r.label}: ${r.value} sets${t !== undefined ? `, plan ${tm ? `${t} to ${tm}` : t}` : ''}`}>
            <span style={{ fontWeight: r.emphasis ? 650 : 400, color: r.emphasis ? 'var(--text)' : 'var(--text-2)' }}>{r.label}</span>
            <span className="vol-track" aria-hidden="true">
              <span className="vol-fill" style={{ width: `${(r.value / m) * 100}%` }} />
              {t !== undefined && !tm && <span className="vol-target" style={{ left: `${(t / m) * 100}%` }} />}
              {t !== undefined && tm && <span className="vol-band" style={{ left: `${(t / m) * 100}%`, width: `${((tm - t) / m) * 100}%` }} />}
            </span>
            <span className="vol-num small">{text}</span>
          </div>
        );
      })}
    </div>
  );
}
