import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bike, Dumbbell, Footprints, Plus, Save, Trash2, Waves, Activity, PersonStanding, HeartPulse, Flame, Clock } from 'lucide-react';
import { BarChart, Bar as RBar, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid } from 'recharts';
import { db } from '../db/db';
import * as repo from '../db/repo';
import { useSelectedDate } from '../hooks';
import { Sheet, useUI } from '../ui/UIContext';
import { DateNav, Empty, Field, NumberInput, Notice } from '../ui/components';
import { addDays, formatDayLabel, formatShort, startOfWeek, weekDates, weekdayShort } from '../lib/dates';
import type { ExerciseEntry, ExerciseType } from '../types';

export const EXERCISE_TYPES: { id: ExerciseType; label: string; icon: typeof Bike; distance: boolean }[] = [
  { id: 'walking', label: 'Walking', icon: Footprints, distance: true },
  { id: 'running', label: 'Running', icon: PersonStanding, distance: true },
  { id: 'cycling', label: 'Cycling', icon: Bike, distance: true },
  { id: 'swimming', label: 'Swimming', icon: Waves, distance: true },
  { id: 'weights', label: 'Weight training', icon: Dumbbell, distance: false },
  { id: 'gym', label: 'Gym session', icon: HeartPulse, distance: false },
  { id: 'other', label: 'Other', icon: Activity, distance: true },
];
const typeInfo = (t: ExerciseType) => EXERCISE_TYPES.find((x) => x.id === t) ?? EXERCISE_TYPES[6];

export function Exercise() {
  const ui = useUI();
  const { date, setDate } = useSelectedDate();
  const weekStart = startOfWeek(date);
  const week = weekDates(weekStart);
  const dayEntries = useLiveQuery(() => db.exercise.where('date').equals(date).toArray(), [date], [] as ExerciseEntry[]);
  const weekEntries = useLiveQuery(() => db.exercise.where('date').between(week[0], week[6], true, true).toArray(), [weekStart], [] as ExerciseEntry[]);
  const recent = useLiveQuery(() => db.exercise.orderBy('date').reverse().limit(30).toArray(), [], [] as ExerciseEntry[]);

  const sum = (l: ExerciseEntry[]) => ({
    min: l.reduce((s, e) => s + e.durationMin, 0),
    kcal: l.reduce((s, e) => s + (e.kcal ?? 0), 0),
    km: l.reduce((s, e) => s + (e.distanceKm ?? 0), 0),
  });
  const d = sum(dayEntries);
  const w = sum(weekEntries);
  const chart = week.map((dt) => ({ day: weekdayShort(dt), min: weekEntries.filter((e) => e.date === dt).reduce((s, e) => s + e.durationMin, 0) }));

  return (
    <div className="stack">
      <div className="page-head">
        <div><h1>Exercise</h1><div className="sub">Week of {formatShort(weekStart)}</div></div>
        <button className="btn primary" onClick={() => ui.push(<ExerciseEditor date={date} />)}><Plus size={18} /> Log</button>
      </div>
      <DateNav date={date} onChange={setDate} />

      <div className="grid two-col">
        <section className="card">
          <div className="card-title"><h2>{formatDayLabel(date)}</h2></div>
          <div className="grid-3">
            <div className="stat"><div className="k">Duration</div><div className="v num">{d.min}<span className="small faint"> min</span></div></div>
            <div className="stat"><div className="k">Burned</div><div className="v num">{Math.round(d.kcal)}<span className="small faint"> kcal</span></div></div>
            <div className="stat"><div className="k">Distance</div><div className="v num">{Math.round(d.km * 10) / 10}<span className="small faint"> km</span></div></div>
          </div>
          <div style={{ marginTop: 12 }}>
            {dayEntries.length ? <div className="card flush list" style={{ background: 'var(--card-2)' }}>{dayEntries.map((e) => <ExerciseRow key={e.id} e={e} />)}</div>
              : <Empty icon={<Dumbbell />} title="No exercise logged" action={<button className="btn sm primary" onClick={() => ui.push(<ExerciseEditor date={date} />)}><Plus size={16} /> Log exercise</button>} />}
          </div>
        </section>

        <section className="card">
          <div className="card-title"><h2>This week</h2><span className="badge accent">{new Set(weekEntries.map((e) => e.date)).size} active day{new Set(weekEntries.map((e) => e.date)).size === 1 ? '' : 's'}</span></div>
          <div className="grid-3">
            <div className="stat"><div className="k">Sessions</div><div className="v num">{weekEntries.length}</div></div>
            <div className="stat"><div className="k">Minutes</div><div className="v num">{w.min}</div></div>
            <div className="stat"><div className="k">kcal burned</div><div className="v num">{Math.round(w.kcal)}</div></div>
          </div>
          <div className="chart-box" style={{ height: 170, marginTop: 12 }}>
            <ResponsiveContainer>
              <BarChart data={chart} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: 'var(--card-2)' }} content={({ active, payload, label }) => active && payload?.length ? <div className="chart-tip">{label}: <b>{payload[0].value} min</b></div> : null} />
                <RBar dataKey="min" fill="var(--exercise)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="row between" style={{ marginTop: 6 }}>
            <button className="btn sm ghost" onClick={() => setDate(addDays(weekStart, -7))}>‹ Previous week</button>
            <button className="btn sm ghost" onClick={() => setDate(addDays(weekStart, 7))}>Next week ›</button>
          </div>
        </section>
      </div>

      <Notice>Exercise is tracked separately. Calories burned are <b>not</b> added to your daily food allowance.</Notice>

      <section className="card flush">
        <div className="meal-head"><h3>Recent activity</h3></div>
        {recent.length ? <div className="list">{recent.map((e) => <ExerciseRow key={e.id} e={e} showDate />)}</div>
          : <div className="item faint small">Your exercise history will appear here.</div>}
      </section>
    </div>
  );
}

function ExerciseRow({ e, showDate }: { e: ExerciseEntry; showDate?: boolean }) {
  const ui = useUI();
  const t = typeInfo(e.type);
  return (
    <button className="item" onClick={() => ui.push(<ExerciseEditor date={e.date} entry={e} />)}>
      <div className="thumb" style={{ color: 'var(--exercise)' }}><t.icon size={20} /></div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="title ellipsis">{e.label || t.label}</div>
        <div className="meta ellipsis">
          {showDate ? `${formatDayLabel(e.date)} · ` : ''}{e.durationMin} min{e.distanceKm ? ` · ${e.distanceKm} km` : ''}{e.notes ? ` · ${e.notes}` : ''}
        </div>
      </div>
      {e.kcal ? <div className="end"><div className="bold num">{Math.round(e.kcal)}</div><div className="tiny faint">kcal</div></div> : null}
    </button>
  );
}

function ExerciseEditor({ date: initialDate, entry }: { date: string; entry?: ExerciseEntry }) {
  const ui = useUI();
  const [type, setType] = useState<ExerciseType>(entry?.type ?? 'walking');
  const [label, setLabel] = useState(entry?.label ?? '');
  const [date, setDate] = useState(entry?.date ?? initialDate);
  const [duration, setDuration] = useState<number | null>(entry?.durationMin ?? null);
  const [distance, setDistance] = useState<number | null>(entry?.distanceKm ?? null);
  const [kcal, setKcal] = useState<number | null>(entry?.kcal ?? null);
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [err, setErr] = useState<string | null>(null);
  const info = typeInfo(type);

  const save = async () => {
    if (!(duration && duration > 0)) return setErr('Enter how long you exercised.');
    if (!date) return setErr('Choose a date.');
    await repo.saveExercise({
      id: entry?.id, date, type, label: label.trim() || undefined, durationMin: duration,
      distanceKm: info.distance ? distance : null, kcal, notes: notes.trim() || undefined,
    });
    ui.toast(entry ? 'Exercise updated' : 'Exercise logged');
    ui.pop();
  };
  const remove = async () => {
    if (!entry) return;
    await db.exercise.delete(entry.id);
    ui.pop();
    ui.toast('Exercise deleted', { action: { label: 'Undo', run: () => db.exercise.put(entry) } });
  };

  return (
    <Sheet title={entry ? 'Edit exercise' : 'Log exercise'} full
      footer={<>
        {entry && <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={remove} aria-label="Delete"><Trash2 size={20} /></button>}
        <button className="btn primary lg grow" onClick={save}><Save size={18} /> Save</button>
      </>}>
      <div className="stack">
        <div className="grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))' }}>
          {EXERCISE_TYPES.map((t) => (
            <button key={t.id} className={`qa ${type === t.id ? 'active' : ''}`} style={type === t.id ? { borderColor: 'var(--accent)', color: 'var(--text)' } : undefined} onClick={() => setType(t.id)} aria-pressed={type === t.id}>
              <span className="ico" style={{ background: type === t.id ? 'var(--accent-soft)' : 'var(--card-2)', color: type === t.id ? 'var(--accent)' : undefined }}><t.icon size={20} /></span>{t.label}
            </button>
          ))}
        </div>
        <Field label="Description (optional)"><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={type === 'other' ? 'e.g. Yoga' : `e.g. ${info.label} with friends`} /></Field>
        <div className="form-grid">
          <Field label="Date"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label={<span className="row" style={{ gap: 4 }}><Clock size={13} /> Duration</span>}><NumberInput value={duration} onChange={setDuration} suffix="min" ariaLabel="Duration in minutes" /></Field>
          {info.distance && <Field label="Distance (optional)"><NumberInput value={distance} onChange={setDistance} suffix="km" ariaLabel="Distance" /></Field>}
          <Field label={<span className="row" style={{ gap: 4 }}><Flame size={13} /> Calories burned (optional)</span>}><NumberInput value={kcal} onChange={setKcal} suffix="kcal" ariaLabel="Calories burned" /></Field>
        </div>
        <Field label="Notes (optional)"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {err && <Notice kind="err">{err}</Notice>}
      </div>
    </Sheet>
  );
}
