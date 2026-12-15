import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  User, Target, Utensils, Droplets, Palette, Database, BookOpen, Heart, Download, Upload, Trash2, Shield, ChevronRight,
  Plus, Save, ArrowUp, ArrowDown, Search, Globe, Info,
} from 'lucide-react';
import { useAllTargets, useP } from '../hooks';
import { Sheet, useUI } from '../ui/UIContext';
import { Empty, Field, NumberInput, Notice, Segmented, Toggle } from '../ui/components';
import { db, uid } from '../db/db';
import * as repo from '../db/repo';
import { fromDisplayLength, fromDisplayWeight, round, toDisplayLength, toDisplayWeight } from '../lib/calc';
import { formatShort, formatDayLabel, today } from '../lib/dates';
import type { Food, FoodSource, MealCategory, WeightUnit } from '../types';
import { TargetsForm, draftFromTargets, draftToValues, validateTargets } from './TargetsForm';
import { ClearDataSheet, ExportSheet, RestoreSheet } from './settings/DataSheets';
import { RecipesManager } from './food/RecipeSheets';
import { FoodEditor } from './food/FoodEditor';
import { FoodRow, searchFoods } from './food/AddFoodSheet';
import { SourceBadge } from './food/common';

function Row({ icon, label, detail, onClick, color }: { icon: React.ReactNode; label: string; detail?: string; onClick: () => void; color?: string }) {
  return (
    <button className="item" onClick={onClick}>
      <span className="thumb" style={{ width: 38, height: 38, borderRadius: 11, color: color ?? 'var(--accent)' }}>{icon}</span>
      <div className="grow"><div className="title">{label}</div>{detail && <div className="meta">{detail}</div>}</div>
      <ChevronRight size={18} className="faint" />
    </button>
  );
}

export function Settings() {
  const ui = useUI();
  const profile = useP();
  const targets = useAllTargets();
  const current = repo.targetsForDate(targets, today());
  const foodCount = useLiveQuery(() => db.foods.count(), [], 0);
  const favCount = useLiveQuery(() => db.foods.where('favourite').equals(1).count(), [], 0);
  const recipeCount = useLiveQuery(() => db.recipes.count(), [], 0);
  const lastBackup = Number(localStorage.getItem('lastBackup') || 0);

  return (
    <div className="stack">
      <div className="page-head"><div><h1>Settings</h1><div className="sub">{profile.name ? `${profile.name} · ` : ''}All data stored on this device</div></div></div>

      <div className="grid two-col">
        <div className="stack" style={{ marginTop: 0 }}>
          <section className="card flush list" aria-label="You">
            <Row icon={<User size={19} />} label="Personal information" detail={profile.goalWeightKg > 0 ? `Weights in ${profile.weightUnit} · goal ${round(toDisplayWeight(profile.goalWeightKg, profile.weightUnit), 1)} ${profile.weightUnit}` : 'Starting and goal weight not set'} onClick={() => ui.push(<ProfileSheet />)} />
            <Row icon={<Target size={19} />} label="Nutrition targets" detail={current ? `${current.kcal} kcal · P ${current.protein} · C ${current.carbs} · F ${current.fat}` : 'Not set'} onClick={() => ui.push(<TargetsSheet />)} />
            <Row icon={<Droplets size={19} />} color="var(--water)" label="Water" detail={`${current ? `Target ${current.waterMl} ml` : 'No target yet'} · quick add ${profile.waterQuickAdd.join(', ')} ml`} onClick={() => ui.push(<WaterSettingsSheet />)} />
            <Row icon={<Utensils size={19} />} label="Meal categories" detail={profile.meals.map((m) => m.name).join(', ')} onClick={() => ui.push(<MealsSheet />)} />
            <div className="item">
              <span className="thumb" style={{ width: 38, height: 38, borderRadius: 11, color: 'var(--sugar)' }}><Palette size={19} /></span>
              <div className="grow"><div className="title">Dark theme</div><div className="meta">Turn off for the light theme</div></div>
              <Toggle checked={profile.theme === 'dark'} onChange={(v) => repo.saveProfile({ theme: v ? 'dark' : 'light' })} label="Dark theme" />
            </div>
          </section>

          <section className="card flush list" aria-label="Food">
            <Row icon={<Database size={19} />} color="var(--teal)" label="Food database" detail={`${foodCount} foods`} onClick={() => ui.push(<FoodsManager />)} />
            <Row icon={<BookOpen size={19} />} color="var(--teal)" label="Recipes & saved meals" detail={`${recipeCount} saved`} onClick={() => ui.push(<RecipesManager />)} />
            <Row icon={<Heart size={19} />} color="var(--warn)" label="Favourites" detail={`${favCount} favourite foods`} onClick={() => ui.push(<FoodsManager initialFilter="fav" />)} />
          </section>
        </div>

        <div className="stack" style={{ marginTop: 0 }}>
          <section className="card flush list" aria-label="Data">
            <Row icon={<Download size={19} />} label="Export data" detail={lastBackup ? `Last backup ${new Date(lastBackup).toLocaleDateString()}` : 'JSON backup and CSV'} onClick={() => ui.push(<ExportSheet />)} />
            <Row icon={<Upload size={19} />} label="Restore from backup" detail="Validated before anything changes" onClick={() => ui.push(<RestoreSheet />)} />
            <Row icon={<Trash2 size={19} />} color="var(--danger)" label="Clear all data" onClick={() => ui.push(<ClearDataSheet />)} />
          </section>
          <section className="card flush list" aria-label="About">
            <Row icon={<Shield size={19} />} color="var(--teal)" label="Privacy" detail="What is stored and what is sent" onClick={() => ui.push(<PrivacySheet />)} />
            <Row icon={<Info size={19} />} color="var(--muted)" label="About NutriTrack" detail="Version 1.0 · data sources" onClick={() => ui.push(<AboutSheet />)} />
          </section>
          {!lastBackup && <Notice>Your data lives only on this device. Export a backup now and then, especially before changing phones or clearing browser data.</Notice>}
        </div>
      </div>
    </div>
  );
}

function ProfileSheet() {
  const ui = useUI();
  const p = useP();
  const [name, setName] = useState(p.name ?? '');
  const [unit, setUnit] = useState<WeightUnit>(p.weightUnit);
  const [lengthUnit, setLengthUnit] = useState(p.lengthUnit);
  const [start, setStart] = useState<number | null>(p.startWeightKg > 0 ? round(toDisplayWeight(p.startWeightKg, p.weightUnit), 1) : null);
  const [goal, setGoal] = useState<number | null>(p.goalWeightKg > 0 ? round(toDisplayWeight(p.goalWeightKg, p.weightUnit), 1) : null);
  const [height, setHeight] = useState<number | null>(p.heightCm ? round(toDisplayLength(p.heightCm, p.lengthUnit), 1) : null);
  const [err, setErr] = useState<string | null>(null);

  const switchUnit = (u: WeightUnit) => {
    if (u === unit) return;
    const conv = (v: number | null) => (v == null ? null : round(toDisplayWeight(fromDisplayWeight(v, unit), u), 1));
    setStart(conv(start)); setGoal(conv(goal)); setUnit(u);
  };
  const switchLength = (u: 'cm' | 'in') => {
    if (u === lengthUnit) return;
    setHeight(height == null ? null : round(toDisplayLength(fromDisplayLength(height, lengthUnit), u), 1));
    setLengthUnit(u);
  };
  const save = async () => {
    if ((start != null && !(start > 0)) || (goal != null && !(goal > 0))) return setErr('Weights must be greater than zero.');
    await repo.saveProfile({
      name: name.trim() || undefined, weightUnit: unit, lengthUnit,
      startWeightKg: start ? fromDisplayWeight(start, unit) : 0, goalWeightKg: goal ? fromDisplayWeight(goal, unit) : 0,
      heightCm: height ? fromDisplayLength(height, lengthUnit) : null,
    });
    ui.toast('Saved');
    ui.pop();
  };
  return (
    <Sheet title="Personal information" full footer={<button className="btn primary lg block" onClick={save}><Save size={18} /> Save</button>}>
      <div className="stack">
        <Field label="Display name (optional)"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Weight unit"><Segmented value={unit} onChange={switchUnit} options={[{ value: 'kg', label: 'Kilograms' }, { value: 'lb', label: 'Pounds' }]} /></Field>
        <Field label="Measurement unit"><Segmented value={lengthUnit} onChange={switchLength} options={[{ value: 'cm', label: 'Centimetres' }, { value: 'in', label: 'Inches' }]} /></Field>
        <div className="form-grid">
          <Field label="Starting weight"><NumberInput value={start} onChange={setStart} suffix={unit} ariaLabel="Starting weight" /></Field>
          <Field label="Goal weight"><NumberInput value={goal} onChange={setGoal} suffix={unit} ariaLabel="Goal weight" /></Field>
          <Field label="Height (optional)"><NumberInput value={height} onChange={setHeight} suffix={lengthUnit} ariaLabel="Height" /></Field>
        </div>
        <p className="tiny faint">Record your current weight from Progress → Weight. Weights are stored precisely and converted for display, so switching units loses nothing.</p>
        {err && <Notice kind="err">{err}</Notice>}
      </div>
    </Sheet>
  );
}

export function TargetsSheet() {
  const ui = useUI();
  const p = useP();
  const all = useAllTargets();
  const current = repo.targetsForDate(all, today());
  const [draft, setDraft] = useState(() => draftFromTargets(current));
  const [from, setFrom] = useState(today());
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const e = validateTargets(draft);
    if (e) return setErr(e);
    await repo.setTargets(draftToValues(draft), from);
    ui.toast(`Targets saved from ${formatDayLabel(from).toLowerCase()}`);
    ui.pop();
  };
  const history = [...all].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return (
    <Sheet title="Nutrition targets" full footer={<button className="btn primary lg block" onClick={save}><Save size={18} /> Save targets</button>}>
      <div className="stack">
        <Notice>NutriTrack doesn't calculate targets. Enter the ones from your programme.</Notice>
        <TargetsForm value={draft} onChange={setDraft} waterUnit={p.waterUnit} />
        <Field label="Apply from" hint="Earlier days keep the targets that applied at the time."><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        {err && <Notice kind="err">{err}</Notice>}
        {history.length > 0 && (
          <div>
            <div className="label" style={{ marginBottom: 6 }}>Target history</div>
            <div className="card flush list">
              {history.map((t) => (
                <div key={t.id} className="item">
                  <div className="grow"><div className="title">From {formatShort(t.effectiveFrom)} {t.effectiveFrom.slice(0, 4)}</div><div className="meta">{t.kcal} kcal · P {t.protein}g · C {t.carbs}g · F {t.fat}g · water {t.waterMl} ml</div></div>
                  {history.length > 1 && <button className="icon-btn plain sm" aria-label="Delete this target record" onClick={async () => {
                    if (await ui.confirm({ title: 'Delete this target record?', message: 'Days it covered will use the previous targets instead.', confirmLabel: 'Delete', danger: true })) await db.targets.delete(t.id);
                  }}><Trash2 size={17} /></button>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function WaterSettingsSheet() {
  const ui = useUI();
  const p = useP();
  const all = useAllTargets();
  const current = repo.targetsForDate(all, today());
  const [unit, setUnit] = useState(p.waterUnit);
  const [target, setTarget] = useState<number | null>(current?.waterMl ?? null);
  const [quick, setQuick] = useState<(number | null)[]>(p.waterQuickAdd);
  const save = async () => {
    if (current && !(target && target > 0)) return ui.toast('Enter a water target', { kind: 'error' });
    const q = quick.filter((v): v is number => v != null && v > 0);
    await repo.saveProfile({ waterUnit: unit, waterQuickAdd: q.length ? q : [250] });
    if (!current) {
      await repo.saveProfile({ waterUnit: unit, waterQuickAdd: q.length ? q : [250] });
      ui.toast('Saved. Set your nutrition targets to add a water target.');
      ui.pop();
      return;
    }
    if (target && current.waterMl !== target) {
      const { id: _id, createdAt: _c, effectiveFrom: _e, ...rest } = current;
      await repo.setTargets({ ...rest, waterMl: target }, today());
    }
    ui.toast('Water settings saved');
    ui.pop();
  };
  return (
    <Sheet title="Water" footer={<button className="btn primary lg block" onClick={save}><Save size={18} /> Save</button>}>
      <div className="stack">
        <Field label="Display unit"><Segmented value={unit} onChange={setUnit} options={[{ value: 'ml', label: 'Millilitres' }, { value: 'l', label: 'Litres' }]} /></Field>
        {current
          ? <Field label="Daily target"><NumberInput value={target} onChange={setTarget} suffix="ml" ariaLabel="Daily water target" /></Field>
          : <Notice>Your water target is set together with your nutrition targets (Settings → Nutrition targets).</Notice>}
        <Field label="Quick-add buttons (ml)">
          <div className="grid-3">{[0, 1, 2].map((i) => <NumberInput key={i} value={quick[i] ?? null} onChange={(v) => setQuick((q) => { const n = [...q]; n[i] = v; return n; })} suffix="ml" ariaLabel={`Quick add ${i + 1}`} />)}</div>
        </Field>
      </div>
    </Sheet>
  );
}

function MealsSheet() {
  const ui = useUI();
  const p = useP();
  const [meals, setMeals] = useState<MealCategory[]>(p.meals);
  const move = (i: number, d: number) => setMeals((m) => { const n = [...m]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });
  const save = async () => {
    const clean = meals.map((m) => ({ ...m, name: m.name.trim() })).filter((m) => m.name);
    if (!clean.length) return ui.toast('Keep at least one meal category', { kind: 'error' });
    await repo.saveProfile({ meals: clean });
    ui.toast('Meal categories saved');
    ui.pop();
  };
  return (
    <Sheet title="Meal categories" full footer={<button className="btn primary lg block" onClick={save}><Save size={18} /> Save</button>}>
      <div className="stack">
        <p className="small muted">Rename, reorder, add or remove meal categories. Removing one doesn't delete its diary entries: they appear under "Other".</p>
        {meals.map((m, i) => (
          <div key={m.id} className="row">
            <input className="input grow" value={m.name} onChange={(e) => setMeals(meals.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)))} aria-label="Meal name" />
            <button className="icon-btn plain sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp size={17} /></button>
            <button className="icon-btn plain sm" disabled={i === meals.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown size={17} /></button>
            <button className="icon-btn plain sm" onClick={() => setMeals(meals.filter((x) => x.id !== m.id))} aria-label="Remove"><Trash2 size={17} /></button>
          </div>
        ))}
        <button className="btn ghost" onClick={() => setMeals([...meals, { id: uid(), name: '' }])}><Plus size={16} /> Add category</button>
      </div>
    </Sheet>
  );
}

export function FoodsManager({ initialFilter = 'all' }: { initialFilter?: 'all' | FoodSource | 'fav' }) {
  const ui = useUI();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(initialFilter);
  const foods = useLiveQuery(() => db.foods.toArray(), [], [] as Food[]);
  const list = useMemo(() => {
    const f = filter === 'all' ? foods : filter === 'fav' ? foods.filter((x) => x.favourite) : foods.filter((x) => x.source === filter);
    return searchFoods(f, q).slice(0, 300);
  }, [foods, filter, q]);
  return (
    <Sheet title={filter === 'fav' ? 'Favourites' : 'Food database'} full footer={<button className="btn primary lg block" onClick={() => ui.push(<FoodEditor />)}><Plus size={18} /> New food</button>}>
      <div className="stack">
        <div className="input-wrap"><span className="prefix-ico"><Search size={18} /></span><input className="input with-prefix" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search foods" /></div>
        <div className="chips">
          {([['all', 'All'], ['fav', 'Favourites'], ['custom', 'Custom'], ['off', 'Scanned'], ['starter', 'Starter']] as const).map(([v, l]) => (
            <button key={v} className={`chip ${filter === v ? 'active' : ''}`} onClick={() => setFilter(v)}>{l}</button>
          ))}
        </div>
        {filter === 'off' && <p className="tiny faint row" style={{ gap: 6 }}><Globe size={13} /> Products cached from Open Food Facts are available offline.</p>}
        {list.length ? (
          <div className="card flush list">
            {list.map((f) => (
              <div key={f.id} className="row" style={{ gap: 0 }}>
                <div className="grow"><FoodRow food={f} onClick={() => ui.push(<FoodEditor foodId={f.id} />)} right={<SourceBadge food={f} />} /></div>
                <button className={`icon-btn plain sm ${f.favourite ? 'on' : ''}`} style={{ marginRight: 8 }} onClick={() => repo.toggleFoodFavourite(f)} aria-label={f.favourite ? 'Unfavourite' : 'Favourite'}><Heart size={18} fill={f.favourite ? 'currentColor' : 'none'} /></button>
              </div>
            ))}
          </div>
        ) : <Empty icon={<Database />} title="No foods match" />}
      </div>
    </Sheet>
  );
}

function PrivacySheet() {
  return (
    <Sheet title="Privacy" full>
      <div className="stack small" style={{ lineHeight: 1.6 }}>
        <h3>Your data stays on your device</h3>
        <p className="muted">Everything you enter (profile, targets, food diary, recipes, exercise, weight, measurements and water) is stored in your browser's local database (IndexedDB) on this device only. There is no account, no server and no cloud sync.</p>
        <h3>What is sent over the internet</h3>
        <p className="muted">Only one thing: when you scan or type a barcode that isn't already saved, the <b>barcode number</b> is sent to Open Food Facts (world.openfoodfacts.org) to look up the product. No personal information, diary data or identifiers are included. Product photos are then loaded from Open Food Facts' image server.</p>
        <p className="muted">Nothing else is sent. There are no analytics, no tracking, no adverts and no third-party scripts. "What can I eat?" suggestions are calculated on your device.</p>
        <h3>Camera</h3>
        <p className="muted">The camera is only used while the barcode scanner is open, and the video never leaves your device. It is switched off as soon as you close the scanner.</p>
        <h3>Your control</h3>
        <p className="muted">You can export everything as JSON or CSV at any time, and delete all data from Settings → Clear all data. Clearing your browser's site data for this app also deletes it, so keep backups.</p>
      </div>
    </Sheet>
  );
}

function AboutSheet() {
  return (
    <Sheet title="About NutriTrack">
      <div className="stack small" style={{ lineHeight: 1.6 }}>
        <p className="muted">NutriTrack 1.0 is a private, offline-first nutrition, food diary and fitness tracker. It supports your existing programme: it never sets calorie targets or changes them for you, and exercise calories are never added to your allowance.</p>
        <p className="muted">Product information comes from <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, a free, collaborative database. The data is available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">Open Database License</a>, and product images are licensed CC BY-SA. Because the data is community-maintained, always check it against the packaging.</p>
        <p className="muted">Starter foods use typical example values for generic foods, not precise figures for any brand.</p>
      </div>
    </Sheet>
  );
}
