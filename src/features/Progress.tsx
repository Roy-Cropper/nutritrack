import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ComposedChart, LineChart, Line, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, BarChart, Bar as RBar, Cell,
} from 'recharts';
import { Plus, Save, Trash2, Scale, Ruler, ChevronLeft, ChevronRight, Target, TrendingDown, TrendingUp, CalendarRange } from 'lucide-react';
import { db } from '../db/db';
import * as repo from '../db/repo';
import { useAllTargets, useP } from '../hooks';
import { Sheet, useUI } from '../ui/UIContext';
import { Empty, Field, NumberInput, Notice, Segmented, Spinner } from '../ui/components';
import { fromDisplayLength, fromDisplayWeight, round, smoothedTrend, toDisplayLength, toDisplayWeight, fmtNutrient } from '../lib/calc';
import { addDays, formatDayLabel, formatShort, parseISODate, startOfWeek, today, weekdayShort } from '../lib/dates';
import { buildWeekReport } from '../lib/report';
import { MEASUREMENT_KEYS, type BodyMeasurement, type MeasurementKey, type WeightEntry } from '../types';

type View = 'weight' | 'body' | 'weekly';

export function Progress() {
  const [view, setView] = useState<View>('weight');
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Progress</h1><div className="sub">Trends matter more than single days</div></div></div>
      <Segmented value={view} onChange={setView} options={[
        { value: 'weight', label: 'Weight' }, { value: 'body', label: 'Measurements' }, { value: 'weekly', label: 'Weekly report' },
      ]} />
      {view === 'weight' && <WeightView />}
      {view === 'body' && <BodyView />}
      {view === 'weekly' && <WeeklyView />}
    </div>
  );
}

const RANGES = [
  { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: 'all', label: 'All' },
] as const;
type Range = (typeof RANGES)[number]['value'];
const fromForRange = (r: Range) => (r === 'all' ? '0000-00-00' : addDays(today(), -Number(r) + 1));

const tickDate = (d: string) => formatShort(d);

// ---------------- Weight ----------------

function WeightView() {
  const ui = useUI();
  const profile = useP();
  const unit = profile.weightUnit;
  const [range, setRange] = useState<Range>('30');
  const all = useLiveQuery(() => db.weights.orderBy('date').toArray(), [], null as WeightEntry[] | null);

  const data = useMemo(() => {
    if (!all) return [];
    // Trend is computed over full history, then windowed, so it isn't distorted by the range.
    const trend = smoothedTrend(all.map((w) => ({ date: w.date, value: w.weightKg })));
    return all.map((w, i) => ({ date: w.date, weight: round(toDisplayWeight(w.weightKg, unit), 2), trend: round(toDisplayWeight(trend[i], unit), 2) }))
      .filter((p) => p.date >= fromForRange(range));
  }, [all, range, unit]);

  if (!all) return <div className="center"><Spinner /></div>;
  const latest = all[all.length - 1];
  const hasStart = profile.startWeightKg > 0;
  const hasGoal = profile.goalWeightKg > 0;
  const currentKg = latest?.weightKg ?? profile.startWeightKg;
  const trendAll = smoothedTrend(all.map((w) => ({ date: w.date, value: w.weightKg })));
  const trendKg = trendAll[trendAll.length - 1] ?? currentKg;
  const changeKg = currentKg - profile.startWeightKg;
  const toGoKg = currentKg - profile.goalWeightKg;
  const losing = profile.goalWeightKg < profile.startWeightKg;
  const totalSpan = hasStart && hasGoal ? Math.abs(profile.startWeightKg - profile.goalWeightKg) : 0;
  const progressed = totalSpan > 0 ? Math.max(0, Math.min(1, (losing ? profile.startWeightKg - currentKg : currentKg - profile.startWeightKg) / totalSpan)) : 0;
  const fmt = (kg: number) => `${round(toDisplayWeight(kg, unit), 1)} ${unit}`;
  const goalDisp = round(toDisplayWeight(profile.goalWeightKg, unit), 1);
  const ys = data.flatMap((d) => [d.weight, d.trend]).concat(range === 'all' && hasGoal ? [goalDisp] : []);
  const yMin = Math.floor(Math.min(...ys, Infinity) - 1);
  const yMax = Math.ceil(Math.max(...ys, -Infinity) + 1);
  const goalInView = hasGoal && goalDisp >= yMin && goalDisp <= yMax;

  return (
    <div className="stack">
      <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        <div className="stat"><div className="k">Starting</div><div className="v num">{hasStart ? fmt(profile.startWeightKg) : '—'}</div>{!hasStart && <div className="s">Set in Settings</div>}</div>
        <div className="stat"><div className="k">Current</div><div className="v num">{currentKg > 0 ? fmt(currentKg) : '—'}</div><div className="s">{latest ? formatDayLabel(latest.date) : 'No entries yet'}</div></div>
        <div className="stat"><div className="k">Goal</div><div className="v num">{hasGoal ? fmt(profile.goalWeightKg) : '—'}</div>{!hasGoal && <div className="s">Set in Settings</div>}</div>
        <div className="stat"><div className="k row" style={{ gap: 4 }}>{changeKg <= 0 ? <TrendingDown size={13} /> : <TrendingUp size={13} />} Total change</div><div className="v num">{hasStart && currentKg > 0 ? `${changeKg > 0 ? '+' : ''}${fmt(changeKg)}` : '—'}</div></div>
        <div className="stat"><div className="k row" style={{ gap: 4 }}><Target size={13} /> To goal</div><div className="v num">{!hasGoal || !(currentKg > 0) ? '—' : (losing ? toGoKg <= 0 : toGoKg >= 0) ? 'Reached' : fmt(Math.abs(toGoKg))}</div><div className="s">{totalSpan > 0 ? `${Math.round(progressed * 100)}% of the way` : '\u00a0'}</div></div>
        <div className="stat"><div className="k">Trend weight</div><div className="v num">{all.length ? fmt(trendKg) : '—'}</div><div className="s">smoothed average</div></div>
      </div>

      <section className="card">
        <div className="card-title"><h2><Scale size={18} /> Weight history</h2><button className="btn sm primary" onClick={() => ui.push(<WeightEditor />)}><Plus size={16} /> Record</button></div>
        <Segmented value={range} onChange={setRange} options={RANGES.map((r) => ({ ...r }))} />
        {data.length ? (
          <>
            <div className="legend" style={{ marginTop: 12 }}>
              <span><i className="pt" style={{ background: 'var(--chart-2)' }} />Recorded weight</span>
              <span><i style={{ background: 'var(--chart-1)' }} />Trend</span>
              {goalInView && <span><i className="dash" />Goal</span>}
            </div>
            <div className="chart-box" role="img" aria-label="Weight history chart">
              <ResponsiveContainer>
                <ComposedChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="date" tickFormatter={tickDate} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis domain={[yMin, yMax]} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
                  <Tooltip cursor={{ stroke: 'var(--border-strong)' }} content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as { date: string; weight: number; trend: number };
                    return <div className="chart-tip"><div className="faint">{formatDayLabel(p.date)}</div><div>Recorded <b>{p.weight} {unit}</b></div><div>Trend <b>{p.trend} {unit}</b></div></div>;
                  }} />
                  {goalInView && <ReferenceLine y={goalDisp} stroke="var(--muted)" strokeDasharray="4 4" label={{ value: `Goal ${goalDisp}`, position: 'insideTopRight', fill: 'var(--muted)', fontSize: 11 }} />}
                  <Scatter dataKey="weight" fill="var(--chart-2)" shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={4} fill="var(--chart-2)" stroke="var(--card)" strokeWidth={2} />} isAnimationActive={false} />
                  <Line type="monotone" dataKey="trend" stroke="var(--chart-1)" strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: 'var(--card)', strokeWidth: 2 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <p className="tiny faint">The trend line smooths out day-to-day changes from water, food and timing, so it shows the overall direction.</p>
          </>
        ) : <Empty icon={<Scale />} title="No weights in this period" text="Record your weight to see your trend." />}
      </section>

      <section className="card flush">
        <div className="meal-head"><h3>Entries</h3></div>
        {all.length ? (
          <div className="list">
            {[...all].reverse().slice(0, 60).map((w, i, arr) => {
              const prev = arr[i + 1];
              const diff = prev ? toDisplayWeight(w.weightKg - prev.weightKg, unit) : null;
              return (
                <button key={w.id} className="item" onClick={() => ui.push(<WeightEditor entry={w} />)}>
                  <div className="grow"><div className="title num">{fmt(w.weightKg)}</div><div className="meta">{formatDayLabel(w.date)}{w.note ? ` · ${w.note}` : ''}</div></div>
                  {diff != null && <span className="small faint num">{diff > 0 ? '+' : ''}{round(diff, 1)}</span>}
                </button>
              );
            })}
          </div>
        ) : <div className="item faint small">No entries yet.</div>}
      </section>
    </div>
  );
}

function WeightEditor({ entry }: { entry?: WeightEntry }) {
  const ui = useUI();
  const profile = useP();
  const unit = profile.weightUnit;
  const [date, setDate] = useState(entry?.date ?? today());
  const [value, setValue] = useState<number | null>(entry ? round(toDisplayWeight(entry.weightKg, unit), 2) : null);
  const [note, setNote] = useState(entry?.note ?? '');
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!(value && value > 0)) return setErr('Enter your weight.');
    const existing = await db.weights.where('date').equals(date).first();
    if (existing && existing.id !== entry?.id) {
      const ok = await ui.confirm({ title: 'Replace existing entry?', message: `You already recorded ${round(toDisplayWeight(existing.weightKg, unit), 1)} ${unit} on ${formatDayLabel(date)}.`, confirmLabel: 'Replace' });
      if (!ok) return;
    }
    if (entry && entry.date !== date) await db.weights.delete(entry.id);
    await repo.saveWeight(date, fromDisplayWeight(value, unit), note.trim() || undefined);
    ui.toast('Weight saved');
    ui.pop();
  };
  const remove = async () => {
    if (!entry) return;
    await db.weights.delete(entry.id);
    ui.pop();
    ui.toast('Entry deleted', { action: { label: 'Undo', run: () => db.weights.put(entry) } });
  };
  return (
    <Sheet title={entry ? 'Edit weight' : 'Record weight'}
      footer={<>
        {entry && <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={remove} aria-label="Delete"><Trash2 size={20} /></button>}
        <button className="btn primary lg grow" onClick={save}><Save size={18} /> Save</button>
      </>}>
      <div className="stack">
        <div className="form-grid">
          <Field label="Date"><input className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Weight"><NumberInput value={value} onChange={setValue} suffix={unit} autoFocus ariaLabel="Weight" /></Field>
        </div>
        <Field label="Note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {err && <Notice kind="err">{err}</Notice>}
      </div>
    </Sheet>
  );
}

// ---------------- Body measurements ----------------

const M_LABEL: Record<MeasurementKey, string> = { waist: 'Waist', hips: 'Hips', chest: 'Chest', arms: 'Arms', thighs: 'Thighs' };

function BodyView() {
  const ui = useUI();
  const profile = useP();
  const unit = profile.lengthUnit;
  const [key, setKey] = useState<MeasurementKey>('waist');
  const [range, setRange] = useState<Range>('all');
  const all = useLiveQuery(() => db.measurements.orderBy('date').toArray(), [], null as BodyMeasurement[] | null);
  if (!all) return <div className="center"><Spinner /></div>;
  const data = all.filter((m) => m[key] != null && m.date >= fromForRange(range)).map((m) => ({ date: m.date, v: round(toDisplayLength(m[key]!, unit), 1) }));
  const latestFor = (k: MeasurementKey) => [...all].reverse().find((m) => m[k] != null);
  const firstFor = (k: MeasurementKey) => all.find((m) => m[k] != null);

  return (
    <div className="stack">
      <div className="grid-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))' }}>
        {MEASUREMENT_KEYS.map((k) => {
          const l = latestFor(k), f = firstFor(k);
          const ch = l && f && l !== f ? toDisplayLength(l[k]! - f[k]!, unit) : null;
          return (
            <button key={k} className="stat" style={{ border: key === k ? '1px solid var(--accent)' : '1px solid transparent', textAlign: 'left' }} onClick={() => setKey(k)} aria-pressed={key === k}>
              <div className="k">{M_LABEL[k]}</div>
              <div className="v num">{l ? round(toDisplayLength(l[k]!, unit), 1) : '—'}<span className="small faint"> {unit}</span></div>
              <div className="s num">{ch != null ? `${ch > 0 ? '+' : ''}${round(ch, 1)} since start` : ' '}</div>
            </button>
          );
        })}
      </div>
      <section className="card">
        <div className="card-title"><h2><Ruler size={18} /> {M_LABEL[key]}</h2><button className="btn sm primary" onClick={() => ui.push(<MeasurementEditor />)}><Plus size={16} /> Record</button></div>
        <Segmented value={range} onChange={setRange} options={RANGES.map((r) => ({ ...r }))} />
        {data.length ? (
          <div className="chart-box" style={{ marginTop: 12 }} role="img" aria-label={`${M_LABEL[key]} chart`}>
            <ResponsiveContainer>
              <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="date" tickFormatter={tickDate} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis domain={['dataMin - 2', 'dataMax + 2']} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
                <Tooltip cursor={{ stroke: 'var(--border-strong)' }} content={({ active, payload }) => active && payload?.length ? <div className="chart-tip"><div className="faint">{formatDayLabel((payload[0].payload as { date: string }).date)}</div><b>{payload[0].value} {unit}</b></div> : null} />
                <Line type="monotone" dataKey="v" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--card)', strokeWidth: 2 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : <Empty icon={<Ruler />} title={`No ${M_LABEL[key].toLowerCase()} measurements yet`} />}
      </section>
      <section className="card flush">
        <div className="meal-head"><h3>History</h3></div>
        {all.length ? (
          <div className="list">
            {[...all].reverse().map((m) => (
              <button key={m.id} className="item" onClick={() => ui.push(<MeasurementEditor entry={m} />)}>
                <div className="grow"><div className="title">{formatDayLabel(m.date)}</div>
                  <div className="meta">{MEASUREMENT_KEYS.filter((k) => m[k] != null).map((k) => `${M_LABEL[k]} ${round(toDisplayLength(m[k]!, unit), 1)}`).join(' · ') || 'No values'}</div></div>
              </button>
            ))}
          </div>
        ) : <div className="item faint small">Measurements are optional. Record them whenever you like.</div>}
      </section>
    </div>
  );
}

function MeasurementEditor({ entry }: { entry?: BodyMeasurement }) {
  const ui = useUI();
  const unit = useP().lengthUnit;
  const [date, setDate] = useState(entry?.date ?? today());
  const [vals, setVals] = useState<Record<MeasurementKey, number | null>>(() =>
    Object.fromEntries(MEASUREMENT_KEYS.map((k) => [k, entry?.[k] != null ? round(toDisplayLength(entry[k]!, unit), 1) : null])) as Record<MeasurementKey, number | null>);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (MEASUREMENT_KEYS.every((k) => vals[k] == null)) return setErr('Enter at least one measurement.');
    if (entry && entry.date !== date) await db.measurements.delete(entry.id);
    const m: Omit<BodyMeasurement, 'id' | 'createdAt'> = { date };
    MEASUREMENT_KEYS.forEach((k) => { m[k] = vals[k] != null ? fromDisplayLength(vals[k]!, unit) : null; });
    await repo.saveMeasurement(m);
    ui.toast('Measurements saved');
    ui.pop();
  };
  const remove = async () => {
    if (!entry) return;
    await db.measurements.delete(entry.id);
    ui.pop();
    ui.toast('Deleted', { action: { label: 'Undo', run: () => db.measurements.put(entry) } });
  };
  return (
    <Sheet title={entry ? 'Edit measurements' : 'Record measurements'}
      footer={<>
        {entry && <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={remove} aria-label="Delete"><Trash2 size={20} /></button>}
        <button className="btn primary lg grow" onClick={save}><Save size={18} /> Save</button>
      </>}>
      <div className="stack">
        <Field label="Date"><input className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="form-grid">
          {MEASUREMENT_KEYS.map((k) => (
            <Field key={k} label={M_LABEL[k]}><NumberInput value={vals[k]} onChange={(v) => setVals({ ...vals, [k]: v })} suffix={unit} ariaLabel={M_LABEL[k]} /></Field>
          ))}
        </div>
        <p className="tiny faint">Leave any you don't measure blank. Recording on a date that already has measurements updates that day's values.</p>
        {err && <Notice kind="err">{err}</Notice>}
      </div>
    </Sheet>
  );
}

// ---------------- Weekly report ----------------

function WeeklyView() {
  const profile = useP();
  const targets = useAllTargets();
  const [start, setStart] = useState(startOfWeek(today()));
  const end = addDays(start, 6);
  const data = useLiveQuery(async () => {
    const [diary, exercise, water, weights] = await Promise.all([
      db.diary.where('date').between(start, end, true, true).toArray(),
      db.exercise.where('date').between(start, end, true, true).toArray(),
      db.water.where('date').between(start, end, true, true).toArray(),
      db.weights.toArray(),
    ]);
    return { diary, exercise, water, weights };
  }, [start]);
  if (!data) return <div className="center"><Spinner /></div>;
  const r = buildWeekReport({ start, ...data, targets, weightUnit: profile.weightUnit });
  const chart = r.days.map((d) => ({ day: weekdayShort(d.date), date: d.date, kcal: d.logged ? Math.round(d.kcal) : 0, logged: d.logged, over: d.withinKcal === false, target: d.kcalTarget }));
  const kcalTarget = r.targets.kcal;
  const isCurrent = start === startOfWeek(today());

  return (
    <div className="stack">
      <div className="date-nav">
        <button className="icon-btn plain sm" onClick={() => setStart(addDays(start, -7))} aria-label="Previous week"><ChevronLeft size={20} /></button>
        <div className="date-label row" style={{ justifyContent: 'center', gap: 8 }}><CalendarRange size={16} className="faint" />{formatShort(start)} – {formatShort(end)}{isCurrent ? ' (this week)' : ''}</div>
        <button className="icon-btn plain sm" onClick={() => setStart(addDays(start, 7))} disabled={isCurrent} aria-label="Next week"><ChevronRight size={20} /></button>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        <div className="stat"><div className="k">Avg calories</div><div className="v num">{r.avg.kcal != null ? Math.round(r.avg.kcal) : '—'}</div><div className="s">{kcalTarget ? `allowance ${Math.round(kcalTarget)}` : ''}</div></div>
        <div className="stat"><div className="k">Avg protein</div><div className="v num">{r.avg.protein != null ? `${Math.round(r.avg.protein)}g` : '—'}</div><div className="s">{r.targets.protein ? `target ${r.targets.protein}g` : ''}</div></div>
        <div className="stat"><div className="k">Avg carbs</div><div className="v num">{r.avg.carbs != null ? `${Math.round(r.avg.carbs)}g` : '—'}</div><div className="s">{r.targets.carbs ? `target ${r.targets.carbs}g` : ''}</div></div>
        <div className="stat"><div className="k">Avg fat</div><div className="v num">{r.avg.fat != null ? `${Math.round(r.avg.fat)}g` : '—'}</div><div className="s">{r.targets.fat ? `target ${r.targets.fat}g` : ''}</div></div>
        <div className="stat"><div className="k">Within allowance</div><div className="v num">{r.daysWithinKcal}<span className="small faint"> / {r.loggedDays} days</span></div><div className="s">logged days</div></div>
        <div className="stat"><div className="k">Exercise</div><div className="v num">{r.exerciseSessions}<span className="small faint"> sessions</span></div><div className="s">{r.exerciseMinutes} min total</div></div>
        <div className="stat"><div className="k">Water target met</div><div className="v num">{r.waterDaysMet}<span className="small faint"> / 7</span></div></div>
        <div className="stat"><div className="k">Weight change</div><div className="v num">{r.weightChangeKg != null ? `${r.weightChangeKg > 0 ? '+' : ''}${round(toDisplayWeight(r.weightChangeKg, profile.weightUnit), 1)} ${profile.weightUnit}` : '—'}</div><div className="s">{r.weightEnd != null ? `latest ${round(toDisplayWeight(r.weightEnd, profile.weightUnit), 1)}` : 'no entries'}</div></div>
      </div>

      <section className="card">
        <div className="card-title"><h2>Daily calories</h2></div>
        <div className="legend">
          <span><i className="pt" style={{ background: 'var(--chart-1)', borderRadius: 2 }} />Within allowance</span>
          <span><i className="pt" style={{ background: 'var(--danger)', borderRadius: 2 }} />Over allowance</span>
          {kcalTarget && <span><i className="dash" />Allowance</span>}
        </div>
        <div className="chart-box" role="img" aria-label="Daily calories this week">
          <ResponsiveContainer>
            <BarChart data={chart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="day" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} width={44} />
              <Tooltip cursor={{ fill: 'var(--card-2)' }} content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof chart)[number];
                return <div className="chart-tip"><div className="faint">{formatDayLabel(p.date)}</div>{p.logged ? <><b>{p.kcal} kcal</b>{p.target ? <div>{p.over ? `${p.kcal - p.target} over allowance` : `${p.target - p.kcal} under allowance`}</div> : null}</> : 'Nothing logged'}</div>;
              }} />
              {kcalTarget && <ReferenceLine y={kcalTarget} stroke="var(--muted)" strokeDasharray="4 4" />}
              <RBar dataKey="kcal" radius={[4, 4, 0, 0]} maxBarSize={30}>
                {chart.map((c) => <Cell key={c.date} fill={c.over ? 'var(--danger)' : 'var(--chart-1)'} />)}
              </RBar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <table className="ntable" style={{ marginTop: 10 }}>
          <thead><tr><th>Day</th><th>kcal</th><th>Protein</th><th>Water</th><th>Exercise</th></tr></thead>
          <tbody>
            {r.days.map((d) => (
              <tr key={d.date}>
                <td>{weekdayShort(d.date)} {parseISODate(d.date).getDate()}</td>
                <td className={d.withinKcal === false ? 'danger-text' : ''}>{d.logged ? Math.round(d.kcal) : '—'}</td>
                <td>{d.logged ? `${fmtNutrient('protein', d.protein)}g` : '—'}</td>
                <td className={d.waterMet ? 'ok-text' : ''}>{d.waterMl ? `${round(d.waterMl / 1000, 1)}L` : '—'}</td>
                <td>{d.exerciseMin ? `${d.exerciseMin}m` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <div className="card-title"><h2>Observations</h2></div>
        <ul className="col" style={{ margin: 0, paddingLeft: 18, gap: 8 }}>
          {r.observations.map((o, i) => <li key={i} className="muted">{o}</li>)}
        </ul>
      </section>
    </div>
  );
}
