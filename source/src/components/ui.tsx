import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { clamp, parseNum, roundKg } from '../lib/util';

/* ------------------------------------------------------------------ */

export function PageHead({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="grow">
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {action}
    </header>
  );
}

export type Tone = 'warn' | 'good' | 'alert' | 'info' | 'neutral';

export function Badge({ tone, icon, children }: { tone: Tone; icon?: IconName; children: ReactNode }) {
  return (
    <span className={`badge ${tone}`}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

export function Notice({ tone = 'info', icon, title, children }: { tone?: Tone; icon?: IconName; title?: ReactNode; children?: ReactNode }) {
  const defaultIcon: IconName = tone === 'alert' ? 'alert' : tone === 'warn' ? 'shield' : tone === 'good' ? 'shieldCheck' : 'info';
  return (
    <div className={`notice ${tone}`} role={tone === 'alert' ? 'alert' : undefined}>
      <Icon name={icon ?? defaultIcon} />
      <div>
        {title && <strong>{title} </strong>}
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = `${useId()}-title`;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    // Focus the dialog itself (not a text field) so phones don't pop the keyboard open.
    window.setTimeout(() => ref.current?.focus({ preventScroll: true }), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (!document.querySelector('.sheet')) document.body.style.overflow = '';
      prev?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="sheet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn sheet-close" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        {children}
        {footer && <div className="sheet-actions">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function Stepper({
  value,
  onChange,
  step,
  min = 0,
  max = 9999,
  unit,
  label,
  decimals = 2,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step: number;
  min?: number;
  max?: number;
  unit: string;
  label: string;
  decimals?: number;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(value === null ? '' : String(value));
  }, [value, editing]);
  const bump = (dir: 1 | -1) => {
    const base = value ?? (dir > 0 ? min - step : min + step);
    const next = clamp(roundKg(base + dir * step), min, max);
    onChange(Number(next.toFixed(decimals)));
  };
  return (
    <div className="stepper">
      <button type="button" onClick={() => bump(-1)} aria-label={`Decrease ${label}`}>
        <Icon name="minus" />
      </button>
      <label className="value">
        <input
          inputMode="decimal"
          aria-label={label}
          value={text}
          placeholder="–"
          onFocus={(e) => {
            setEditing(true);
            e.currentTarget.select();
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            setEditing(false);
            const n = parseNum(text);
            onChange(n === null ? null : clamp(n, min, max));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
        <span className="unit" aria-hidden="true">
          {unit}
        </span>
      </label>
      <button type="button" onClick={() => bump(1)} aria-label={`Increase ${label}`}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  label,
  compact,
  allowClear = true,
  highlight,
}: {
  options: { value: T; label: ReactNode; aria?: string }[];
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  label: string;
  compact?: boolean;
  allowClear?: boolean;
  /** Values to outline as the target (e.g. the prescribed RIR). */
  highlight?: T[];
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={`chip${compact ? ' compact' : ''}${highlight?.includes(o.value) ? ' target' : ''}`}
          aria-pressed={value === o.value}
          aria-label={o.aria}
          onClick={() => onChange(value === o.value && allowClear ? null : o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="switch" onClick={() => onChange(!checked)}>
      <span className="grow">
        <span style={{ display: 'block', fontWeight: 600 }}>{label}</span>
        {hint && <span className="small muted">{hint}</span>}
      </span>
      <span className="track" aria-hidden="true" />
    </button>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="tab" type="button" aria-selected={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function NumberField({ label, value, onChange, suffix, placeholder }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; suffix?: string; placeholder?: string }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  useEffect(() => {
    setText(value === null || value === undefined ? '' : String(value));
  }, [value]);
  return (
    <label className="field">
      <span>
        {label}
        {suffix ? ` (${suffix})` : ''}
      </span>
      <input
        className="input num"
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseNum(e.target.value));
        }}
      />
    </label>
  );
}

export function TextField({ label, value, onChange, placeholder, multiline, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; type?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {multiline ? (
        <textarea className="input" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="input" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(clamp(value, 0, 1) * 100);
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
