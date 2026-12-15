import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, Heart, Pencil, Plus, Save, Trash2, UtensilsCrossed, Search } from 'lucide-react';
import { Sheet, useUI } from '../../ui/UIContext';
import { Empty, Field, NumberInput, Notice, Segmented, Spinner } from '../../ui/components';
import { db, uid } from '../../db/db';
import * as repo from '../../db/repo';
import { fmtNutrient, portionNutrients, recipeNutrition, scaleNutrients } from '../../lib/calc';
import { useP } from '../../hooks';
import { today } from '../../lib/dates';
import type { PortionUnit, Recipe } from '../../types';
import { defaultPortion, MealChips, missingKeys, NutritionTable, RecipeThumb, unitText, guessMeal } from './common';
import { AddFoodSheet } from './AddFoodSheet';

/** Add a saved meal/recipe to the diary: pick portions and meal, done. */
export function RecipeAddSheet({ recipeId, date, meal: initialMeal }: { recipeId: string; date: string; meal: string }) {
  const ui = useUI();
  const profile = useP();
  const data = useLiveQuery(() => repo.recipePerPortion(recipeId), [recipeId], null);
  const [portions, setPortions] = useState<number | null>(1);
  const [meal, setMeal] = useState(initialMeal);
  if (data === null) return <Sheet title="Saved meal"><div className="center"><Spinner /></div></Sheet>;
  if (!data) return <Sheet title="Saved meal"><Notice kind="err">This recipe no longer exists.</Notice></Sheet>;
  const { recipe, perPortion, ingredients } = data;
  const valid = portions != null && portions > 0;
  const result = scaleNutrients(perPortion, portions ?? 0);
  const add = async () => {
    if (!valid) return;
    await repo.addRecipeToDiary(recipe.id, portions!, date, meal);
    ui.toast(`Added ${recipe.name}`);
    ui.closeAll();
  };
  return (
    <Sheet
      title={recipe.name} full
      headerExtra={<button className={`icon-btn plain ${recipe.favourite ? 'on' : ''}`} onClick={() => db.recipes.update(recipe.id, { favourite: recipe.favourite ? 0 : 1 })} aria-label="Favourite"><Heart size={20} fill={recipe.favourite ? 'currentColor' : 'none'} /></button>}
      footer={<button className="btn primary lg block" onClick={add} disabled={!valid}><Plus size={20} /> Add to diary · {fmtNutrient('kcal', result.kcal)} kcal</button>}
    >
      <div className="stack">
        <div className="muted small">{recipe.kind === 'meal' ? 'Saved meal' : `Recipe · makes ${recipe.portions} portions`}</div>
        <Field label={recipe.kind === 'meal' && recipe.portions === 1 ? 'How many?' : 'Portions eaten'}>
          <NumberInput value={portions} onChange={setPortions} suffix="×" ariaLabel="Portions" />
        </Field>
        <div className="chips">{[0.5, 1, 1.5, 2].map((v) => <button key={v} className={`chip ${portions === v ? 'active' : ''}`} onClick={() => setPortions(v)}>{v}</button>)}</div>
        <div><div className="label" style={{ marginBottom: 8 }}>Meal</div><MealChips meals={profile.meals} value={meal} onChange={setMeal} /></div>
        <NutritionTable columns={[{ label: 'per portion', values: perPortion }, { label: 'your amount', values: result }]} />
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Ingredients{recipe.kind === 'recipe' ? ' (whole recipe)' : ''}</div>
          <div className="card flush list">
            {ingredients.map((i) => (
              <div key={i.id} className="item">
                <div className="grow"><div className="title">{i.name}</div><div className="meta">{unitText(i.quantity, i.unit, i.snapshot)}</div></div>
                <div className="end num">{fmtNutrient('kcal', i.nutrients.kcal)} kcal</div>
              </div>
            ))}
          </div>
        </div>
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => ui.push(<RecipeEditor recipeId={recipe.id} />)}><Pencil size={16} /> Edit recipe</button>
      </div>
    </Sheet>
  );
}

interface DraftIngredient extends repo.IngredientDraft { key: string; basis?: 'g' | 'ml'; servingSize?: number }

/** Create or edit a recipe / saved meal. */
export function RecipeEditor({ recipeId }: { recipeId?: string }) {
  const ui = useUI();
  const [loaded, setLoaded] = useState(!recipeId);
  const [orig, setOrig] = useState<Recipe | undefined>();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'meal' | 'recipe'>('recipe');
  const [portions, setPortions] = useState<number | null>(4);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftIngredient[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!recipeId) return;
    (async () => {
      const d = await repo.recipePerPortion(recipeId);
      if (d) {
        setOrig(d.recipe); setName(d.recipe.name); setKind(d.recipe.kind); setPortions(d.recipe.portions); setNotes(d.recipe.notes ?? '');
        setItems(d.ingredients.map((i) => ({
          ...i, key: i.id,
          basis: i.snapshot.kind === 'per100' ? i.snapshot.basis : undefined,
          servingSize: i.snapshot.kind === 'per100' ? i.snapshot.servingSize : undefined,
        })));
      }
      setLoaded(true);
    })();
  }, [recipeId]);

  const nutrition = useMemo(
    () => recipeNutrition(items.map((i) => portionNutrients(i.snapshot, i.quantity, i.unit)), portions && portions > 0 ? portions : 1),
    [items, portions],
  );

  if (!loaded) return <Sheet title="Recipe"><div className="center"><Spinner /></div></Sheet>;

  const update = (key: string, patch: Partial<DraftIngredient>) => setItems((s) => s.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const addIngredient = () => ui.push(
    <AddFoodSheet date={today()} meal="snacks" onPick={(f) => {
      const d = defaultPortion(f);
      setItems((s) => [...s, {
        key: uid(), foodId: f.id, name: f.name, brand: f.brand,
        quantity: d.quantity, unit: d.unit, snapshot: repo.snapshotFromFood(f), basis: f.basis, servingSize: f.servingSize,
      }]);
    }} />,
  );

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError('Give it a name.');
    if (!items.length) return setError('Add at least one ingredient.');
    if (!(portions && portions > 0)) return setError('Enter the number of portions.');
    if (items.some((i) => !(i.quantity > 0))) return setError('Every ingredient needs a quantity.');
    await repo.saveRecipe({ ...(orig ?? {}), name: name.trim(), kind, portions, notes: notes.trim() || undefined }, items);
    ui.toast(orig ? 'Recipe updated' : 'Recipe saved');
    ui.pop();
  };

  const remove = async () => {
    if (!orig) return;
    if (!(await ui.confirm({ title: `Delete ${orig.name}?`, message: 'Diary entries already logged keep their values.', confirmLabel: 'Delete', danger: true }))) return;
    await repo.deleteRecipe(orig.id);
    ui.toast('Recipe deleted');
    ui.closeAll();
  };

  const pp = nutrition.perPortion;
  const missing = missingKeys(nutrition.total).filter((k) => ['kcal', 'protein', 'carbs', 'fat', 'fibre'].includes(k));

  return (
    <Sheet title={orig ? 'Edit recipe' : 'New recipe or meal'} full
      footer={<>
        {orig && <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={remove} aria-label="Delete recipe"><Trash2 size={20} /></button>}
        <button className="btn primary lg grow" onClick={save}><Save size={18} /> Save</button>
      </>}>
      <div className="stack">
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken stir-fry" /></Field>
        <Segmented value={kind} onChange={(k) => { setKind(k); if (k === 'meal') setPortions(1); }} options={[{ value: 'recipe', label: 'Recipe (makes portions)' }, { value: 'meal', label: 'Saved meal' }]} />
        <Field label="Number of portions" hint={kind === 'recipe' ? 'How many portions the whole recipe makes.' : 'Usually 1 for a saved meal.'}>
          <NumberInput value={portions} onChange={setPortions} ariaLabel="Portions" />
        </Field>

        <div className="row between"><h3>Ingredients</h3><button className="btn sm" onClick={addIngredient}><Plus size={16} /> Add</button></div>
        {items.length ? (
          <div className="card flush list">
            {items.map((i) => {
              const units: PortionUnit[] = i.snapshot.kind === 'perPortion' ? ['portion'] : [i.basis ?? 'g', ...(i.servingSize ? ['serving' as PortionUnit] : [])];
              const n = portionNutrients(i.snapshot, i.quantity, i.unit);
              return (
                <div key={i.key} className="item" style={{ flexWrap: 'wrap' }}>
                  <div className="grow" style={{ minWidth: 140 }}>
                    <div className="title">{i.name}</div>
                    <div className="meta">{fmtNutrient('kcal', n.kcal)} kcal · P {fmtNutrient('protein', n.protein)} · C {fmtNutrient('carbs', n.carbs)} · F {fmtNutrient('fat', n.fat)}</div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <div style={{ width: 90 }}><NumberInput value={i.quantity} onChange={(v) => update(i.key, { quantity: v ?? 0 })} ariaLabel={`${i.name} quantity`} /></div>
                    <select className="input" style={{ width: 96 }} value={i.unit} onChange={(e) => update(i.key, { unit: e.target.value as PortionUnit })} aria-label="Unit">
                      {units.map((u) => <option key={u} value={u}>{u === 'serving' ? 'serving' : u}</option>)}
                    </select>
                    <button className="icon-btn plain sm" onClick={() => setItems((s) => s.filter((x) => x.key !== i.key))} aria-label={`Remove ${i.name}`}><Trash2 size={17} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : <Empty icon={<UtensilsCrossed />} title="No ingredients yet" text="Add foods from your database." action={<button className="btn primary sm" onClick={addIngredient}><Plus size={16} /> Add ingredient</button>} />}

        {items.length > 0 && (
          <div className="card">
            <div className="card-title"><h3>Nutrition</h3><span className="badge accent">{portions || 1} portion{portions === 1 ? '' : 's'}</span></div>
            <div className="grid-2">
              <div className="stat"><div className="k">Per portion</div><div className="v num">{fmtNutrient('kcal', pp.kcal)} kcal</div><div className="s">P {fmtNutrient('protein', pp.protein)}g · C {fmtNutrient('carbs', pp.carbs)}g · F {fmtNutrient('fat', pp.fat)}g · Fibre {fmtNutrient('fibre', pp.fibre)}g</div></div>
              <div className="stat"><div className="k">Whole recipe</div><div className="v num">{fmtNutrient('kcal', nutrition.total.kcal)} kcal</div><div className="s">P {fmtNutrient('protein', nutrition.total.protein)}g · C {fmtNutrient('carbs', nutrition.total.carbs)}g · F {fmtNutrient('fat', nutrition.total.fat)}g</div></div>
            </div>
            {(missing.length > 0 || Object.values(nutrition.totals.incomplete).some(Boolean)) && <p className="tiny warn-text" style={{ marginTop: 8 }}>Some ingredients have missing values. Totals only include known values.</p>}
          </div>
        )}
        <Field label="Notes (optional)"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Method, tips…" /></Field>
        {error && <Notice kind="err">{error}</Notice>}
      </div>
    </Sheet>
  );
}

/** List of all recipes / saved meals for management (Settings). */
export function RecipesManager() {
  const ui = useUI();
  const profile = useP();
  const [q, setQ] = useState('');
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), [], [] as Recipe[]);
  const list = recipes.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title="Recipes & saved meals" full footer={<button className="btn primary lg block" onClick={() => ui.push(<RecipeEditor />)}><Plus size={18} /> New recipe or meal</button>}>
      <div className="stack">
        <div className="input-wrap"><span className="prefix-ico"><Search size={18} /></span><input className="input with-prefix" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search recipes" /></div>
        {list.length ? (
          <div className="card flush list">
            {list.map((r) => (
              <div key={r.id} className="item">
                <RecipeThumb />
                <button className="grow" style={{ all: 'unset', cursor: 'pointer', flex: 1 }} onClick={() => ui.push(<RecipeEditor recipeId={r.id} />)}>
                  <div className="title">{r.name}</div>
                  <div className="meta">{r.kind === 'meal' ? 'Saved meal' : `Recipe · ${r.portions} portions`}{r.useCount ? ` · used ${r.useCount}×` : ''}</div>
                </button>
                <div className="row" style={{ gap: 2 }}>
                  <button className={`icon-btn plain sm ${r.favourite ? 'on' : ''}`} onClick={() => db.recipes.update(r.id, { favourite: r.favourite ? 0 : 1 })} aria-label="Favourite"><Heart size={18} fill={r.favourite ? 'currentColor' : 'none'} /></button>
                  <button className="icon-btn plain sm" onClick={async () => { await repo.duplicateRecipe(r.id); ui.toast('Recipe duplicated'); }} aria-label="Duplicate"><Copy size={18} /></button>
                  <button className="icon-btn plain sm" onClick={() => ui.push(<RecipeAddSheet recipeId={r.id} date={today()} meal={guessMeal(profile.meals)} />)} aria-label="Add to diary"><Plus size={18} /></button>
                </div>
              </div>
            ))}
          </div>
        ) : <Empty icon={<UtensilsCrossed />} title={q ? 'No matches' : 'No recipes yet'} text="Build a recipe from foods in your database, or save a meal from the food diary." />}
      </div>
    </Sheet>
  );
}
