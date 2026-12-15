import { useEffect, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays, Info, AlertTriangle } from 'lucide-react';
import { addDays, formatDayLabel, today } from '../lib/dates';

export function Ring({ size = 160, stroke = 14, fraction, color, over, children }: {
  size?: number; stroke?: number; fraction: number; color: string; over?: boolean; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const [shown, setShown] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(f)); return () => cancelAnimationFrame(id); }, [f]);
  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle
          className="ring-bar" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          stroke={over ? 'var(--danger)' : color} strokeDasharray={c} strokeDashoffset={c * (1 - shown)}
        />
      </svg>
      {children && <div className="ring-center">{children}</div>}
    </div>
  );
}

export function Bar({ fraction, color, over }: { fraction: number; color: string; over?: boolean }) {
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  return (
    <div className={`bar ${over ? 'over' : ''}`} role="progressbar" aria-valuenow={Math.round(f * 100)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${f * 100}%`, background: over ? 'var(--danger)' : color }} />
    </div>
  );
}

export function DateNav({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  return (
    <div className="date-nav">
      <button className="icon-btn plain sm" onClick={() => onChange(addDays(date, -1))} aria-label="Previous day"><ChevronLeft size={20} /></button>
      <label className="date-label row" style={{ justifyContent: 'center', gap: 8 }}>
        <CalendarDays size={16} className="faint" />
        <span>{formatDayLabel(date)}</span>
        <input type="date" value={date} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Choose date" />
      </label>
      {date !== today() && <button className="btn sm ghost" onClick={() => onChange(today())}>Today</button>}
      <button className="icon-btn plain sm" onClick={() => onChange(addDays(date, 1))} aria-label="Next day"><ChevronRight size={20} /></button>
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="ico">{icon}</div>
      <div className="bold" style={{ color: 'var(--text)' }}>{title}</div>
      {text && <div className="small">{text}</div>}
      {action}
    </div>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'err' | 'ok'; children: ReactNode }) {
  return (
    <div className={`notice ${kind === 'info' ? '' : kind}`}>
      {kind === 'info' || kind === 'ok' ? <Info size={16} /> : <AlertTriangle size={16} />}
      <div>{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Numeric input that keeps the user's text while typing (so "1." or "" are allowed)
 * and reports a parsed number (or null when empty/invalid).
 */
export function NumberInput({ value, onChange, suffix, placeholder, min = 0, step = 'any', id, autoFocus, invalid, ariaLabel }: {
  value: number | null | undefined; onChange: (v: number | null) => void; suffix?: string; placeholder?: string;
  min?: number; step?: string; id?: string; autoFocus?: boolean; invalid?: boolean; ariaLabel?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    const parsed = text.trim() === '' ? null : Number(text.replace(',', '.'));
    if (parsed !== value && !(parsed != null && value != null && Math.abs(parsed - value) < 1e-9)) {
      setText(value == null ? '' : String(Math.round(value * 1000) / 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className="input-wrap">
      <input
        id={id} className={`input num ${invalid ? 'invalid' : ''}`} inputMode="decimal" type="text" value={text} placeholder={placeholder}
        autoFocus={autoFocus} aria-label={ariaLabel} data-min={min} data-step={step}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.,-]/g, '');
          setText(t);
          if (t.trim() === '') return onChange(null);
          const n = Number(t.replace(',', '.'));
          onChange(Number.isFinite(n) ? n : null);
        }}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </div>
  );
}

export function Field({ label, hint, children, full, htmlFor }: { label: ReactNode; hint?: ReactNode; children: ReactNode; full?: boolean; htmlFor?: string }) {
  return (
    <div className={`field ${full ? 'full' : ''}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="toggle" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

export function Spinner() { return <div className="spinner" role="status" aria-label="Loading" />; }
