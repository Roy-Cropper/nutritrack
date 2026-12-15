import { useState } from 'react';
import { Plus, MoreHorizontal, ScanBarcode, Copy, BookmarkPlus, Sparkles, Utensils, CalendarClock } from 'lucide-react';
import { useDay, useP, useSelectedDate, useTargets } from '../hooks';
import { Sheet, useUI } from '../ui/UIContext';
import { Bar, DateNav, Field, Notice } from '../ui/components';
import { fmtNutrient, NUTRIENT_LABELS, nutrientUnit, sumNutrients, targetProgress } from '../lib/calc';
import { addDays, formatDayLabel } from '../lib/dates';
import * as repo from '../db/repo';
import { db } from '../db/db';
import { NUTRIENT_KEYS, type DiaryEntry, type MealCategory } from '../types';
import { AddFoodSheet } from './food/AddFoodSheet';
import { ScannerSheet } from './food/Scanner';
import { PortionSheet } from './food/PortionSheet';
import { WhatCanIEat } from './food/WhatCanIEat';
import { MacroLine, unitText } from './food/common';

export function Diary() {
  const ui = useUI();
  const profile = useP();
  const { date, setDate } = useSelectedDate();
  const targets = useTargets(date);
  const day = useDay(date);
  const known = new Set(profile.meals.map((m) => m.id));
  // Entries whose meal category was since removed still show, under "Other".
  const orphan = day.entries.filter((e) => !known.has(e.meal));
  const meals: MealCategory[] = orphan.length ? [...profile.meals, { id: '__other', name: 'Other' }] : profile.meals;
  const kcal = targets ? targetProgress(day.totals.values.kcal, targets.kcal) : null;

  return (
    <div className="stack">
      <div className="page-head">
        <div><h1>Food diary</h1><div className="sub">{day.entries.length} item{day.entries.length === 1 ? '' : 's'} logged</div></div>
        <div className="row" style={{ gap: 8 }}>
          <button className="icon-btn accent" onClick={() => ui.push(<WhatCanIEat date={date} />)} aria-label="What can I eat?"><Sparkles size={20} /></button>
          <button className="icon-btn accent" onClick={() => ui.push(<ScannerSheet date={date} meal={profile.meals[0]?.id ?? 'snacks'} />)} aria-label="Scan barcode"><ScanBarcode size={20} /></button>
        </div>
      </div>
      <DateNav date={date} onChange={setDate} />

      {kcal && (
        <div className="card tight">
          <div className="row between" style={{ marginBottom: 8 }}>
            <span className="bold num">{Math.round(kcal.consumed)} <span className="faint small">/ {Math.round(kcal.target)} kcal</span></span>
            <span className={`small bold ${kcal.exceeded ? 'danger-text' : 'ok-text'}`}>{kcal.exceeded ? `${Math.round(kcal.over)} over` : `${Math.round(kcal.remaining)} left`}</span>
          </div>
          <Bar fraction={kcal.fraction} color="var(--kcal)" over={kcal.exceeded} />
          <div className="row" style={{ justifyContent: 'space-around', marginTop: 10 }}>
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <div key={k} className="center">
                <div className="bold num" style={{ color: `var(--${k})` }}>{fmtNutrient(k, day.totals.values[k])}g</div>
                <div className="tiny faint">{NUTRIENT_LABELS[k].replace('Carbohydrates', 'Carbs')}{targets?.[k] ? ` / ${targets[k]}g` : ''}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid two-col">
        {meals.map((m) => (
          <MealSection key={m.id} meal={m} date={date}
            entries={m.id === '__other' ? orphan : day.entries.filter((e) => e.meal === m.id)} />
        ))}
      </div>

      {day.entries.length > 0 && (
        <section className="card">
          <div className="card-title"><h2>Daily nutrition summary</h2></div>
          <table className="ntable">
            <thead><tr><th>Nutrient</th><th>Total</th><th>Target</th></tr></thead>
            <tbody>
              {NUTRIENT_KEYS.map((k) => {
                const t = targets?.[k as keyof typeof targets] as number | null | undefined;
                const over = t ? day.totals.values[k] > t : false;
                return (
                  <tr key={k}>
                    <td>{NUTRIENT_LABELS[k]}</td>
                    <td className={over ? 'danger-text' : ''}>
                      {day.totals.unknown[k] ? <span className="warn-text small">Not available</span> : <>{fmtNutrient(k, day.totals.values[k])} {nutrientUnit(k)}{day.totals.incomplete[k] && <span className="warn-text" title="Some foods are missing this value"> *</span>}</>}
                    </td>
                    <td className="faint">{t ? `${t} ${nutrientUnit(k)}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {NUTRIENT_KEYS.some((k) => day.totals.incomplete[k]) && <p className="tiny faint" style={{ marginTop: 8 }}>* Some foods don't list this nutrient, so the total only includes foods where it's known.</p>}
        </section>
      )}
    </div>
  );
}

function MealSection({ meal, date, entries }: { meal: MealCategory; date: string; entries: DiaryEntry[] }) {
  const ui = useUI();
  const totals = sumNutrients(entries.map((e) => e.nutrients));
  const isOther = meal.id === '__other';
  return (
    <section className="card flush" aria-label={meal.name}>
      <div className="meal-head">
        <div>
          <h3>{meal.name}</h3>
          {entries.length > 0 && <MacroLine n={{ ...totals.values, satFat: null, fibre: null, sugar: null, salt: null }} />}
        </div>
        <div className="row" style={{ gap: 4 }}>
          {entries.length > 0 && <span className="meal-kcal num" style={{ marginRight: 6 }}>{Math.round(totals.values.kcal)} <span className="faint small">kcal</span></span>}
          {!isOther && <button className="icon-btn plain sm" onClick={() => ui.push(<MealActions meal={meal} date={date} count={entries.length} />)} aria-label={`${meal.name} options`}><MoreHorizontal size={20} /></button>}
          {!isOther && <button className="icon-btn accent sm" onClick={() => ui.push(<AddFoodSheet date={date} meal={meal.id} />)} aria-label={`Add to ${meal.name}`}><Plus size={20} /></button>}
        </div>
      </div>
      {entries.length ? (
        <div className="list">
          {entries.map((e) => (
            <button key={e.id} className="item" onClick={() => ui.push(<PortionSheet mode="edit" entry={e} />)}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title ellipsis">{e.name}</div>
                <div className="meta ellipsis">{e.brand ? `${e.brand} · ` : ''}{unitText(e.quantity, e.unit, e.snapshot)}</div>
              </div>
              <div className="end"><div className="bold num">{fmtNutrient('kcal', e.nutrients.kcal)}</div><div className="tiny faint">kcal</div></div>
            </button>
          ))}
        </div>
      ) : (
        <button className="item" style={{ color: 'var(--faint)' }} onClick={() => ui.push(<AddFoodSheet date={date} meal={meal.id} />)}>
          <Utensils size={18} /> <span className="small">Nothing logged. Tap to add food.</span>
        </button>
      )}
    </section>
  );
}

function MealActions({ meal, date, count }: { meal: MealCategory; date: string; count: number }) {
  const ui = useUI();
  const [name, setName] = useState(`${meal.name} ${formatDayLabel(date)}`);
  const [saving, setSaving] = useState(false);
  const copyFrom = async (from: string) => {
    const n = await repo.copyMeal(from, meal.id, date, meal.id);
    if (n) ui.toast(`Copied ${n} item${n > 1 ? 's' : ''} from ${formatDayLabel(from).toLowerCase()}`);
    else ui.toast(`Nothing logged for ${meal.name} on ${formatDayLabel(from).toLowerCase()}`, { kind: 'error' });
    if (n) ui.pop();
  };
  const clear = async () => {
    if (!(await ui.confirm({ title: `Clear ${meal.name}?`, message: `Remove all ${count} items from ${meal.name} on ${formatDayLabel(date).toLowerCase()}.`, confirmLabel: 'Clear', danger: true }))) return;
    const items = await db.diary.where('[date+meal]').equals([date, meal.id]).toArray();
    await db.diary.bulkDelete(items.map((i) => i.id));
    ui.pop();
    ui.toast(`Cleared ${meal.name}`, { action: { label: 'Undo', run: () => db.diary.bulkPut(items) } });
  };
  return (
    <Sheet title={meal.name}>
      <div className="stack">
        <div className="card flush list">
          <button className="item" onClick={() => copyFrom(addDays(date, -1))}><Copy size={18} /> <span className="grow">Copy {meal.name.toLowerCase()} from the previous day</span></button>
          <label className="item clickable" style={{ cursor: 'pointer', position: 'relative' }}>
            <CalendarClock size={18} /> <span className="grow">Copy from another date…</span>
            <input type="date" style={{ position: 'absolute', inset: 0, opacity: 0 }} max={date} onChange={(e) => e.target.value && copyFrom(e.target.value)} aria-label="Copy from date" />
          </label>
        </div>
        {count > 0 && (
          <div className="card stack">
            <Field label="Save this meal for reuse"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <button className="btn primary block" disabled={saving || !name.trim()} onClick={async () => {
              setSaving(true);
              await repo.saveMealFromDiary(date, meal.id, name.trim());
              ui.toast('Saved meal created. Find it under Add food → Meals.');
              ui.pop();
            }}><BookmarkPlus size={18} /> Save as meal</button>
          </div>
        )}
        {count > 0 && <button className="btn danger block" onClick={clear}>Clear {meal.name.toLowerCase()}</button>}
        {count === 0 && <Notice>Tip: once you've logged a meal, you can save it here and add it again in one tap.</Notice>}
      </div>
    </Sheet>
  );
}

