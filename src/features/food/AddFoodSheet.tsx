import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Heart, PlusCircle, ScanBarcode, Search, Zap, Clock, UtensilsCrossed, ListFilter, Barcode } from 'lucide-react';
import { Sheet, useUI } from '../../ui/UIContext';
import { Empty, Field, NumberInput, Notice, Segmented } from '../../ui/components';
import { db } from '../../db/db';
import * as repo from '../../db/repo';
import { fmtNutrient } from '../../lib/calc';
import { useP } from '../../hooks';
import { formatDayLabel } from '../../lib/dates';
import { emptyNutrients, type Food, type Recipe } from '../../types';
import { FoodThumb, MealChips, RecipeThumb, SourceBadge } from './common';
import { PortionSheet } from './PortionSheet';
import { ScannerSheet, BarcodeLookupSheet } from './Scanner';
import { FoodEditor } from './FoodEditor';
import { RecipeAddSheet } from './RecipeSheets';

type TabId = 'all' | 'fav' | 'recent' | 'meals' | 'quick';

export function searchFoods(foods: Food[], q: string): Food[] {
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = tokens.length
    ? foods.filter((f) => {
        const hay = `${f.name} ${f.brand ?? ''} ${f.barcode ?? ''}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
    : foods;
  return [...list].sort((a, b) => {
    if (tokens.length) {
      const sa = a.name.toLowerCase().startsWith(tokens[0]) ? 0 : 1;
      const sb = b.name.toLowerCase().startsWith(tokens[0]) ? 0 : 1;
      if (sa !== sb) return sa - sb;
    }
    return b.favourite - a.favourite || (b.useCount ?? 0) - (a.useCount ?? 0) || a.name.localeCompare(b.name);
  });
}

export function FoodRow({ food, onClick, right }: { food: Food; onClick: () => void; right?: React.ReactNode }) {
  const per = food.servingSize ? { lbl: food.servingLabel ?? `${food.servingSize} ${food.basis}`, kcal: food.per100.kcal == null ? null : (food.per100.kcal * food.servingSize) / 100 } : { lbl: `100 ${food.basis}`, kcal: food.per100.kcal };
  return (
    <button className="item" onClick={onClick}>
      <FoodThumb food={food} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="title ellipsis">{food.name}{food.favourite ? <Heart size={12} fill="var(--warn)" color="var(--warn)" style={{ marginLeft: 6 }} /> : null}</div>
        <div className="meta ellipsis">{food.brand ? `${food.brand} · ` : ''}{per.lbl}</div>
      </div>
      <div className="end">
        {right ?? <><div className="bold num">{fmtNutrient('kcal', per.kcal)}</div><div className="tiny faint">kcal</div></>}
      </div>
    </button>
  );
}

interface Props {
  date: string;
  meal: string;
  /** Pick mode: used by the recipe editor to choose an ingredient. */
  onPick?: (food: Food) => void;
  initialTab?: TabId;
}

export function AddFoodSheet({ date, meal: initialMeal, onPick, initialTab }: Props) {
  const ui = useUI();
  const profile = useP();
  const [tab, setTab] = useState<TabId>(initialTab ?? 'all');
  const [q, setQ] = useState('');
  const [meal, setMeal] = useState(initialMeal);
  const foods = useLiveQuery(() => db.foods.toArray(), [], [] as Food[]);
  const recipes = useLiveQuery(() => db.recipes.toArray(), [], [] as Recipe[]);

  const list = useMemo(() => {
    if (tab === 'fav') return searchFoods(foods.filter((f) => f.favourite), q);
    if (tab === 'recent') return searchFoods(foods.filter((f) => f.lastUsedAt), q).sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0)).slice(0, 50);
    return searchFoods(foods, q).slice(0, 120);
  }, [foods, tab, q]);

  const recipeList = useMemo(() => {
    const t = q.toLowerCase();
    return recipes.filter((r) => !t || r.name.toLowerCase().includes(t))
      .sort((a, b) => b.favourite - a.favourite || (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || a.name.localeCompare(b.name));
  }, [recipes, q]);

  const open = (f: Food) => {
    if (onPick) { onPick(f); ui.pop(); return; }
    ui.push(<PortionSheet mode="add" foodId={f.id} date={date} meal={meal} />);
  };

  const digits = q.replace(/\D/g, '');
  const looksLikeBarcode = /^\d{8,14}$/.test(q.trim()) && !list.some((f) => f.barcode === digits);

  const tabs: { value: TabId; label: React.ReactNode }[] = [
    { value: 'all', label: <><ListFilter size={15} /> All</> },
    { value: 'fav', label: <><Heart size={15} /> Favourites</> },
    { value: 'recent', label: <><Clock size={15} /> Recent</> },
    ...(onPick ? [] : [{ value: 'meals' as TabId, label: <><UtensilsCrossed size={15} /> Meals</> }, { value: 'quick' as TabId, label: <><Zap size={15} /> Quick</> }]),
  ];

  return (
    <Sheet title={onPick ? 'Choose ingredient' : `Add food · ${formatDayLabel(date)}`} full>
      <div className="stack">
        {!onPick && <MealChips meals={profile.meals} value={meal} onChange={setMeal} />}
        {tab !== 'quick' && (
          <div className="row">
            <div className="input-wrap grow">
              <span className="prefix-ico"><Search size={18} /></span>
              <input className="input with-prefix" type="search" placeholder="Search foods, brands or barcodes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search foods" />
            </div>
            {!onPick && <button className="icon-btn accent" style={{ width: 48, height: 48 }} onClick={() => ui.push(<ScannerSheet date={date} meal={meal} />)} aria-label="Scan barcode"><ScanBarcode size={22} /></button>}
          </div>
        )}
        <div style={{ overflowX: 'auto', margin: '0 -2px' }}>
          <Segmented value={tab} onChange={setTab} options={tabs.map((t) => ({ ...t, label: <span className="row" style={{ gap: 5, justifyContent: 'center' }}>{t.label}</span> }))} />
        </div>

        {looksLikeBarcode && !onPick && (
          <button className="btn ghost block" onClick={() => ui.push(<BarcodeLookupSheet code={digits} date={date} meal={meal} />)}>
            <Barcode size={18} /> Look up barcode {digits}
          </button>
        )}

        {tab === 'quick' ? <QuickAdd date={date} meal={meal} /> : tab === 'meals' ? (
          recipeList.length ? (
            <div className="card flush list">
              {recipeList.map((r) => (
                <button key={r.id} className="item" onClick={() => ui.push(<RecipeAddSheet recipeId={r.id} date={date} meal={meal} />)}>
                  <RecipeThumb />
                  <div className="grow"><div className="title">{r.name}{r.favourite ? <Heart size={12} fill="var(--warn)" color="var(--warn)" style={{ marginLeft: 6 }} /> : null}</div>
                    <div className="meta">{r.kind === 'meal' ? 'Saved meal' : `Recipe · ${r.portions} portions`}</div></div>
                </button>
              ))}
            </div>
          ) : <Empty icon={<UtensilsCrossed />} title="No saved meals yet" text="Create recipes in Settings → Recipes & meals, or save a meal from your diary." />
        ) : list.length ? (
          <div className="card flush list">
            {list.map((f) => <FoodRow key={f.id} food={f} onClick={() => open(f)} />)}
          </div>
        ) : (
          <Empty
            icon={tab === 'fav' ? <Heart /> : <Search />}
            title={tab === 'fav' ? 'No favourites yet' : tab === 'recent' ? 'Nothing logged yet' : 'No matching foods'}
            text={tab === 'fav' ? 'Tap the heart on any food to add it here.' : 'Try another search, scan the barcode, or create the food.'}
          />
        )}

        {tab !== 'quick' && (
          <button className="btn ghost block" onClick={() => ui.push(<FoodEditor initial={{ name: q && !/^\d+$/.test(q) ? q : '' }} onSaved={(f) => onPick ? (onPick(f), ui.pop(2)) : ui.replace(<PortionSheet mode="add" foodId={f.id} date={date} meal={meal} />)} />)}>
            <PlusCircle size={18} /> Create a custom food
          </button>
        )}
        {tab === 'all' && !q && <div className="center"><SourceBadge food={{ source: 'starter', edited: false }} /> <span className="tiny faint">foods contain typical values. Check labels where possible.</span></div>}
      </div>
    </Sheet>
  );
}

/** Log calories/macros directly without creating a food (e.g. a restaurant meal). */
function QuickAdd({ date, meal }: { date: string; meal: string }) {
  const ui = useUI();
  const [name, setName] = useState('');
  const [v, setV] = useState({ kcal: null as number | null, protein: null as number | null, carbs: null as number | null, fat: null as number | null });
  const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    if (!(v.kcal != null && v.kcal >= 0)) return setErr('Enter calories.');
    await repo.addDiaryEntry({
      date, meal, name: name.trim() || 'Quick add', quantity: 1, unit: 'portion',
      snapshot: { kind: 'perPortion', perPortion: { ...emptyNutrients(), ...v }, portionLabel: 'item' },
    });
    ui.toast('Added to diary');
    ui.closeAll();
  };
  return (
    <div className="card stack">
      <Notice>Quick add logs values directly, which is handy for meals out. Leave a macro blank if you don't know it.</Notice>
      <Field label="Description"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Restaurant pasta" /></Field>
      <div className="form-grid">
        <Field label="Calories"><NumberInput value={v.kcal} onChange={(x) => setV({ ...v, kcal: x })} suffix="kcal" ariaLabel="Calories" /></Field>
        <Field label="Protein"><NumberInput value={v.protein} onChange={(x) => setV({ ...v, protein: x })} suffix="g" ariaLabel="Protein" /></Field>
        <Field label="Carbs"><NumberInput value={v.carbs} onChange={(x) => setV({ ...v, carbs: x })} suffix="g" ariaLabel="Carbs" /></Field>
        <Field label="Fat"><NumberInput value={v.fat} onChange={(x) => setV({ ...v, fat: x })} suffix="g" ariaLabel="Fat" /></Field>
      </div>
      {err && <Notice kind="err">{err}</Notice>}
      <button className="btn primary lg block" onClick={add}><Zap size={18} /> Add to diary</button>
    </div>
  );
}
