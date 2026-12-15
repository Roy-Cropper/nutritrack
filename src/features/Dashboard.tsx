import { Target, Droplets, Dumbbell, Flame, Minus, Plus, ScanBarcode, Sparkles, UtensilsCrossed, AlertTriangle, ChevronRight, ListChecks } from 'lucide-react';
import { useDay, useNav, useP, useSelectedDate, useTargets } from '../hooks';
import { useUI } from '../ui/UIContext';
import { Bar, DateNav, Ring, Notice } from '../ui/components';
import { TargetsSheet } from './Settings';
import { fmtNutrient, formatWater, NUTRIENT_SHORT, targetProgress, type TargetKey } from '../lib/calc';
import { formatLong } from '../lib/dates';
import * as repo from '../db/repo';
import { AddFoodSheet } from './food/AddFoodSheet';
import { ScannerSheet } from './food/Scanner';
import { WhatCanIEat } from './food/WhatCanIEat';
import { WaterSheet } from './WaterSheet';
import { guessMeal } from './food/common';

const MACROS: { key: TargetKey; color: string }[] = [
  { key: 'protein', color: 'var(--protein)' },
  { key: 'carbs', color: 'var(--carbs)' },
  { key: 'fat', color: 'var(--fat)' },
  { key: 'fibre', color: 'var(--fibre)' },
  { key: 'sugar', color: 'var(--sugar)' },
  { key: 'satFat', color: 'var(--satFat)' },
  { key: 'salt', color: 'var(--salt)' },
];
const LIMIT_KEYS: TargetKey[] = ['sugar', 'satFat', 'salt'];

export function Dashboard() {
  const ui = useUI();
  const nav = useNav();
  const profile = useP();
  const { date, setDate } = useSelectedDate();
  const targets = useTargets(date);
  const day = useDay(date);
  const meal = guessMeal(profile.meals);

  const kcal = targets ? targetProgress(day.totals.values.kcal, targets.kcal) : null;
  const water = targetProgress(day.waterMl, targets?.waterMl);
  const mealsLogged = new Set(day.entries.map((e) => e.meal)).size;
  const exMin = day.exercise.reduce((s, e) => s + e.durationMin, 0);
  const exKcal = day.exercise.reduce((s, e) => s + (e.kcal ?? 0), 0);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const incomplete = (['kcal', 'protein', 'carbs', 'fat'] as const).filter((k) => day.totals.incomplete[k] && day.entries.length);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{greet}{profile.name ? `, ${profile.name}` : ''}</h1>
          <div className="sub">{formatLong(date)}</div>
        </div>
      </div>
      <DateNav date={date} onChange={setDate} />

      <div className="quick-actions">
        <button className="qa" onClick={() => ui.push(<AddFoodSheet date={date} meal={meal} />)}>
          <span className="ico" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><Plus size={22} /></span>Add food
        </button>
        <button className="qa" onClick={() => ui.push(<ScannerSheet date={date} meal={meal} />)}>
          <span className="ico" style={{ background: 'var(--teal-soft)', color: 'var(--teal)' }}><ScanBarcode size={22} /></span>Scan
        </button>
        <button className="qa" onClick={async () => { const ml = profile.waterQuickAdd[0] ?? 250; await repo.addWater(date, ml); ui.toast(`Added ${formatWater(ml, profile.waterUnit)} water`); }}>
          <span className="ico" style={{ background: 'rgba(110,195,232,.14)', color: 'var(--water)' }}><Droplets size={22} /></span>+{formatWater(profile.waterQuickAdd[0] ?? 250, profile.waterUnit)}
        </button>
        <button className="qa" onClick={() => ui.push(<WhatCanIEat date={date} />)}>
          <span className="ico" style={{ background: 'rgba(201,162,242,.14)', color: 'var(--sugar)' }}><Sparkles size={22} /></span>Ideas
        </button>
      </div>

      {targets && kcal ? (
      <div className="grid dash-grid">
        <div className="stack" style={{ marginTop: 0 }}>
          <section className="card" aria-label="Calories">
            <div className="card-title"><h2><Flame size={18} color="var(--kcal)" /> Calories</h2>{kcal.exceeded ? <span className="badge over"><AlertTriangle size={12} /> Over allowance</span> : <span className="badge">{Math.round(kcal.percent)}% used</span>}</div>
            <div className="kcal-hero">
              <Ring size={164} stroke={15} fraction={kcal.fraction} color="var(--kcal)" over={kcal.exceeded}>
                <div>
                  <div className="big num" style={{ color: kcal.exceeded ? 'var(--danger)' : undefined }}>{Math.round(kcal.exceeded ? kcal.over : kcal.remaining)}</div>
                  <div className="lbl">{kcal.exceeded ? 'kcal over' : 'kcal remaining'}</div>
                </div>
              </Ring>
              <div className="kcal-stats">
                <div className="kcal-stat"><div className="k"><span className="dot" style={{ background: 'var(--faint)' }} />Allowance</div><div className="v num">{Math.round(kcal.target)}</div></div>
                <div className="kcal-stat"><div className="k"><span className="dot" style={{ background: 'var(--kcal)' }} />Consumed</div><div className="v num">{Math.round(kcal.consumed)}</div></div>
                <div className="kcal-stat"><div className="k"><span className="dot" style={{ background: 'var(--teal)' }} />{kcal.exceeded ? 'Over by' : 'Remaining'}</div><div className={`v num ${kcal.exceeded ? 'danger-text' : ''}`}>{Math.round(kcal.exceeded ? kcal.over : kcal.remaining)}</div></div>
              </div>
            </div>
            {incomplete.length > 0 && <p className="tiny warn-text" style={{ marginTop: 12 }}>Some foods today have missing {incomplete.map((k) => NUTRIENT_SHORT[k].toLowerCase()).join(', ')} values, so totals may be underestimated.</p>}
          </section>

          <section className="card" aria-label="Macronutrients">
            <div className="card-title"><h2>Nutrients</h2></div>
            <div className="macro-grid">
              {MACROS.map(({ key, color }) => {
                const target = targets[key] as number | null | undefined;
                const p = targetProgress(day.totals.values[key], target);
                if (!p) return null;
                const isLimit = LIMIT_KEYS.includes(key);
                return (
                  <div className="macro" key={key}>
                    <Ring size={50} stroke={6} fraction={p.fraction} color={color} over={p.exceeded && (isLimit || key === 'fat' || key === 'carbs')}>
                      <span className="tiny bold num">{Math.min(999, Math.round(p.percent))}%</span>
                    </Ring>
                    <div style={{ minWidth: 0 }}>
                      <div className="name">{NUTRIENT_SHORT[key]}{isLimit ? ' (limit)' : ''}</div>
                      <div className="val num">{fmtNutrient(key, p.consumed)}<span className="faint small"> / {fmtNutrient(key, p.target)}g</span></div>
                      <div className={`rem ${p.exceeded ? 'danger-text' : ''}`}>{p.exceeded ? `${fmtNutrient(key, p.over)}g over` : `${fmtNutrient(key, p.remaining)}g left`}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="stack" style={{ marginTop: 0 }}>
          <section className="card" aria-label="Water">
            <div className="card-title">
              <h2><Droplets size={18} color="var(--water)" /> Water</h2>
              <button className="btn sm ghost" onClick={() => ui.push(<WaterSheet date={date} />)}>Details <ChevronRight size={16} /></button>
            </div>
            <div className="row between" style={{ marginBottom: 8 }}>
              <span className="bold num" style={{ fontSize: '1.3rem' }}>{formatWater(day.waterMl, profile.waterUnit)}</span>
              <span className="muted small">of {formatWater(targets.waterMl, profile.waterUnit)}{water ? ` · ${Math.round(water.percent)}%` : ''}</span>
            </div>
            <Bar fraction={water?.fraction ?? 0} color="var(--water)" />
            <div className="row" style={{ marginTop: 12, gap: 8 }}>
              {profile.waterQuickAdd.map((ml) => (
                <button key={ml} className="btn sm grow" onClick={() => repo.addWater(date, ml)}><Plus size={14} />{formatWater(ml, profile.waterUnit)}</button>
              ))}
            </div>
          </section>

          <div className="grid-2">
            <button className="stat" style={{ border: 0, textAlign: 'left' }} onClick={() => nav('diary')}>
              <div className="k row" style={{ gap: 6 }}><UtensilsCrossed size={14} /> Meals logged</div>
              <div className="v num">{mealsLogged}<span className="faint small"> / {profile.meals.length}</span></div>
              <div className="s">{day.entries.length} item{day.entries.length === 1 ? '' : 's'}</div>
            </button>
            <button className="stat" style={{ border: 0, textAlign: 'left' }} onClick={() => nav('exercise')}>
              <div className="k row" style={{ gap: 6 }}><Dumbbell size={14} /> Exercise</div>
              <div className="v num">{exMin}<span className="faint small"> min</span></div>
              <div className="s">{day.exercise.length ? `${day.exercise.length} session${day.exercise.length > 1 ? 's' : ''}${exKcal ? ` · ${Math.round(exKcal)} kcal burned` : ''}` : 'None logged'}</div>
            </button>
          </div>
          {exKcal > 0 && <p className="tiny faint">Exercise calories are shown separately and are not added to your food allowance.</p>}

          {targets.groups.length > 0 && (
            <section className="card" aria-label="Food groups">
              <div className="card-title"><h2><ListChecks size={18} color="var(--teal)" /> Food groups</h2></div>
              <div className="col">
                {targets.groups.map((g) => {
                  const done = day.groupLogs.filter((l) => l.groupId === g.id).reduce((s, l) => s + l.amount, 0);
                  const p = targetProgress(done, g.target);
                  return (
                    <div key={g.id}>
                      <div className="row between" style={{ marginBottom: 6 }}>
                        <span className="bold">{g.name}</span>
                        <div className="counter">
                          <button className="icon-btn sm" onClick={() => repo.removeLastGroupLog(date, g.id)} aria-label={`Remove one ${g.name}`} disabled={!done}><Minus size={16} /></button>
                          <span className="v num">{done}/{g.target}</span>
                          <button className="icon-btn sm accent" onClick={() => repo.addGroupLog(date, g.id, 1)} aria-label={`Add one ${g.name}`}><Plus size={16} /></button>
                        </div>
                      </div>
                      <Bar fraction={p?.fraction ?? 0} color="var(--teal)" />
                      <div className="tiny faint" style={{ marginTop: 4 }}>{g.unit}</div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {!day.loading && day.entries.length === 0 && (
            <Notice>Nothing logged for this day yet. Tap <b>Add food</b> or <b>Scan</b> to start.</Notice>
          )}
        </div>
      </div>
      ) : (
        <NoTargets date={date} />
      )}
    </div>
  );
}

/** Shown when setup was skipped: logging works, but there is nothing to measure against yet. */
function NoTargets({ date }: { date: string }) {
  const ui = useUI();
  const profile = useP();
  const day = useDay(date);
  const t = day.totals.values;
  return (
    <div className="grid dash-grid">
      <section className="card stack" aria-label="Set your targets">
        <div className="card-title" style={{ marginBottom: 0 }}><h2><Target size={18} color="var(--accent)" /> Set your targets</h2></div>
        <p className="muted small">Add your calorie allowance and macro targets from your programme to see what's remaining, progress rings and weekly reports. Everything you log now is kept and will be measured once targets are set.</p>
        <button className="btn primary block" onClick={() => ui.push(<TargetsSheet />)}><Target size={18} /> Set targets</button>
      </section>
      <section className="card" aria-label="Today so far">
        <div className="card-title"><h2><Flame size={18} color="var(--kcal)" /> So far</h2></div>
        <div className="grid-2">
          <div className="stat"><div className="k">Calories</div><div className="v num">{Math.round(t.kcal)}<span className="small faint"> kcal</span></div></div>
          <div className="stat"><div className="k">Protein</div><div className="v num">{fmtNutrient('protein', t.protein)}<span className="small faint"> g</span></div></div>
          <div className="stat"><div className="k">Carbs</div><div className="v num">{fmtNutrient('carbs', t.carbs)}<span className="small faint"> g</span></div></div>
          <div className="stat"><div className="k">Fat</div><div className="v num">{fmtNutrient('fat', t.fat)}<span className="small faint"> g</span></div></div>
          <button className="stat" style={{ border: 0, textAlign: 'left' }} onClick={() => ui.push(<WaterSheet date={date} />)}>
            <div className="k row" style={{ gap: 6 }}><Droplets size={14} /> Water</div><div className="v num">{formatWater(day.waterMl, profile.waterUnit)}</div>
          </button>
          <div className="stat"><div className="k row" style={{ gap: 6 }}><UtensilsCrossed size={14} /> Items logged</div><div className="v num">{day.entries.length}</div></div>
        </div>
      </section>
    </div>
  );
}
