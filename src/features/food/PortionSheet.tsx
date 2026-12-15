import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, Heart, Pencil, RefreshCw, Trash2, Plus, Save, ExternalLink } from 'lucide-react';
import { Sheet, useUI } from '../../ui/UIContext';
import { Field, NumberInput, Notice, Segmented, Spinner } from '../../ui/components';
import { db } from '../../db/db';
import * as repo from '../../db/repo';
import { portionNutrients, fmtNutrient, kcalFromMacros } from '../../lib/calc';
import { lookupBarcode, offProductUrl } from '../../lib/off';
import { useP } from '../../hooks';
import { formatDayLabel } from '../../lib/dates';
import type { DiaryEntry, Food, PortionUnit } from '../../types';
import { defaultPortion, MealChips, missingKeys, NutritionTable, SourceBadge } from './common';
import { FoodEditor } from './FoodEditor';

type Props =
  | { mode: 'add'; foodId: string; date: string; meal: string; onAdded?: () => void }
  | { mode: 'edit'; entry: DiaryEntry };

/**
 * Product / food detail with quantity entry. Used for adding a food to the diary
 * (including straight after a barcode scan) and for editing an existing diary entry.
 */
export function PortionSheet(props: Props) {
  const ui = useUI();
  const profile = useP();
  const food = useLiveQuery(
    () => (props.mode === 'add' ? db.foods.get(props.foodId) : props.entry.foodId ? db.foods.get(props.entry.foodId) : undefined),
    [props.mode === 'add' ? props.foodId : props.entry.foodId],
    null as Food | undefined | null,
  );

  const entry = props.mode === 'edit' ? props.entry : null;
  const snapshot = useMemo(
    () => (entry ? entry.snapshot : food ? repo.snapshotFromFood(food) : null),
    [entry, food],
  );

  const [quantity, setQuantity] = useState<number | null>(entry?.quantity ?? null);
  const [unit, setUnit] = useState<PortionUnit | null>(entry?.unit ?? null);
  const [meal, setMeal] = useState(entry?.meal ?? (props.mode === 'add' ? props.meal : 'snacks'));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (props.mode === 'add' && food && unit == null) {
      const d = defaultPortion(food);
      setQuantity(d.quantity);
      setUnit(d.unit);
    }
  }, [food, props.mode, unit]);

  if (food === null && props.mode === 'add') return <Sheet title="Loading…"><div className="center" style={{ padding: 30 }}><Spinner /></div></Sheet>;
  if (props.mode === 'add' && !food) return <Sheet title="Food not found"><Notice kind="err">This food no longer exists.</Notice></Sheet>;
  if (!snapshot) return null;

  const isPortion = snapshot.kind === 'perPortion';
  const basis = snapshot.kind === 'per100' ? snapshot.basis : 'g';
  const unitOptions: { value: PortionUnit; label: string }[] = isPortion
    ? [{ value: 'portion', label: snapshot.portionLabel === 'meal' ? 'Meals' : 'Portions' }]
    : [{ value: basis, label: basis === 'ml' ? 'Millilitres' : 'Grams' }, ...(snapshot.servingSize ? [{ value: 'serving' as PortionUnit, label: 'Servings' }] : [])];
  const u = unit ?? unitOptions[0].value;
  const q = quantity ?? 0;
  const valid = quantity != null && quantity > 0;
  const result = portionNutrients(snapshot, q, u);
  const missing = snapshot.kind === 'per100' ? missingKeys(snapshot.per100) : missingKeys(snapshot.perPortion);
  const name = entry?.name ?? food?.name ?? '';
  const brand = entry?.brand ?? food?.brand;
  const macroKcal = snapshot.kind === 'per100' ? kcalFromMacros(snapshot.per100) : null;
  const kcalMismatch = snapshot.kind === 'per100' && snapshot.per100.kcal != null && macroKcal != null &&
    Math.abs(macroKcal - snapshot.per100.kcal) > Math.max(25, snapshot.per100.kcal * 0.2);

  const switchUnit = (next: PortionUnit) => {
    if (next === u || snapshot.kind !== 'per100') return setUnit(next);
    // Keep the same amount when switching between grams and servings.
    if (next === 'serving' && snapshot.servingSize) setQuantity(+(q / snapshot.servingSize).toFixed(2) || 1);
    else if (u === 'serving' && snapshot.servingSize) setQuantity(+(q * snapshot.servingSize).toFixed(1));
    setUnit(next);
  };

  const add = async () => {
    if (!valid || props.mode !== 'add' || !food) return;
    setBusy(true);
    try {
      await repo.addDiaryEntry(repo.entryFromFood(food, q, u, props.date, meal));
      const mealName = profile.meals.find((m) => m.id === meal)?.name ?? meal;
      ui.toast(`Added ${food.name} to ${mealName}`);
      props.onAdded?.();
      ui.closeAll();
    } catch (e) {
      ui.toast(`Could not add: ${(e as Error).message}`, { kind: 'error' });
      setBusy(false);
    }
  };

  const save = async () => {
    if (!valid || !entry) return;
    await repo.updateDiaryEntry(entry.id, { quantity: q, unit: u, meal });
    ui.toast('Entry updated');
    ui.pop();
  };

  const remove = async () => {
    if (!entry) return;
    const copy = { ...entry };
    await repo.deleteDiaryEntry(entry.id);
    ui.pop();
    ui.toast(`Deleted ${entry.name}`, { action: { label: 'Undo', run: () => db.diary.put(copy) } });
  };

  const duplicate = async () => {
    if (!entry) return;
    await repo.duplicateDiaryEntry(entry, entry.date, entry.meal);
    ui.toast('Entry duplicated');
    ui.pop();
  };

  const refresh = async () => {
    if (!food?.barcode) return;
    setBusy(true);
    try {
      const r = await lookupBarcode(food.barcode);
      if (r.status !== 'found') {
        ui.toast(r.status === 'offline' ? 'You are offline. Try again when connected.' : r.status === 'not_found' ? 'Product no longer found on Open Food Facts.' : r.message, { kind: 'error' });
        return;
      }
      if (food.edited) {
        const ok = await ui.confirm({
          title: 'Overwrite your corrections?',
          message: 'You have edited this product. Refreshing replaces your values with the latest Open Food Facts data. Choose "Keep mine" to keep your corrections.',
          confirmLabel: 'Use latest data', cancelLabel: 'Keep mine',
        });
        if (!ok) {
          await db.foods.update(food.id, { sourceValues: r.draft.sourceValues, retrievedAt: Date.now() });
          ui.toast('Kept your corrections. Source values updated for reference.');
          return;
        }
      }
      await repo.saveFood({ ...food, ...r.draft, id: food.id, favourite: food.favourite, edited: false });
      ui.toast('Product refreshed from Open Food Facts');
    } finally { setBusy(false); }
  };

  const columns = snapshot.kind === 'per100'
    ? [{ label: `per 100 ${basis}`, values: snapshot.per100 }, { label: valid ? 'your portion' : 'portion', values: result }]
    : [{ label: 'per portion', values: snapshot.perPortion }, { label: 'your amount', values: result }];

  return (
    <Sheet
      title={entry ? 'Edit entry' : 'Add food'}
      full
      headerExtra={food && (
        <button className={`icon-btn plain ${food.favourite ? 'on' : ''}`} aria-label={food.favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => repo.toggleFoodFavourite(food)}>
          <Heart size={20} fill={food.favourite ? 'currentColor' : 'none'} />
        </button>
      )}
      footer={entry ? (
        <>
          <button className="icon-btn" onClick={remove} aria-label="Delete entry" style={{ color: 'var(--danger)' }}><Trash2 size={20} /></button>
          <button className="icon-btn" onClick={duplicate} aria-label="Duplicate entry"><Copy size={20} /></button>
          <button className="btn primary lg grow" onClick={save} disabled={!valid}><Save size={18} /> Save changes</button>
        </>
      ) : (
        <button className="btn primary lg block" onClick={add} disabled={!valid || busy}>
          <Plus size={20} /> Add to diary{valid && result.kcal != null ? ` · ${fmtNutrient('kcal', result.kcal)} kcal` : ''}
        </button>
      )}
    >
      <div className="stack">
        <div className="product-hero">
          {food?.imageUrl && <div className="img"><img src={food.imageUrl} alt={name} /></div>}
          <div className="grow">
            <h2 style={{ fontSize: '1.2rem' }}>{name}</h2>
            {brand && <div className="muted">{brand}</div>}
            <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
              {food && <SourceBadge food={food} />}
              {entry && !food && entry.foodId && <span className="badge">Food since deleted · values kept</span>}
              {entry?.recipeId && <span className="badge accent">Saved meal / recipe</span>}
            </div>
          </div>
        </div>

        {(food?.barcode || food?.servingLabel || food?.packQuantity || snapshot.kind === 'per100') && (
          <div className="small muted col" style={{ gap: 2 }}>
            {food?.barcode && <span>Barcode: <span className="num">{food.barcode}</span></span>}
            {snapshot.kind === 'per100' && <span>Serving size: {snapshot.servingSize ? `${snapshot.servingLabel ?? ''}${snapshot.servingLabel ? ' · ' : ''}${snapshot.servingSize} ${basis}` : 'not specified'}</span>}
            {food?.packQuantity && <span>Pack: {food.packQuantity}</span>}
          </div>
        )}

        {missing.length > 0 && (
          <Notice kind="warn">Not available: {missing.map((k) => ({ kcal: 'calories', protein: 'protein', carbs: 'carbs', fat: 'fat', satFat: 'saturated fat', fibre: 'fibre', sugar: 'sugar', salt: 'salt' })[k]).join(', ')}. These are left out of totals, not counted as zero.</Notice>
        )}
        {food?.source === 'off' && <Notice>Open Food Facts data is community-maintained. Please check it against the packaging, and use the edit button to correct anything.</Notice>}
        {food?.source === 'starter' && <Notice>These are typical example values for a generic food. Check the packaging for exact figures.</Notice>}
        {kcalMismatch && <Notice kind="warn">The calories listed differ from those calculated from the macros ({Math.round(macroKcal!)} kcal). The listed value is used.</Notice>}
        {food?.notes && food.source !== 'starter' && <p className="small faint">{food.notes}</p>}

        <div className="card tight" style={{ background: 'var(--card)' }}>
          <Field label="Quantity">
            <div className="row">
              <div className="grow"><NumberInput value={quantity} onChange={setQuantity} invalid={quantity != null && !valid} ariaLabel="Quantity" suffix={u === 'serving' ? 'serv.' : u === 'portion' ? '×' : u} /></div>
            </div>
          </Field>
          {unitOptions.length > 1 && <div style={{ marginTop: 10 }}><Segmented value={u} onChange={switchUnit} options={unitOptions} /></div>}
          {!isPortion && (
            <div className="chips" style={{ marginTop: 10 }}>
              {(u === 'serving' ? [0.5, 1, 2] : [50, 100, 150, 200]).map((v) => (
                <button key={v} className={`chip ${q === v ? 'active' : ''}`} onClick={() => setQuantity(v)}>{v}{u === 'serving' ? '' : ` ${u}`}</button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="label" style={{ marginBottom: 8 }}>Meal{props.mode === 'add' ? ` · ${formatDayLabel(props.date)}` : ''}</div>
          <MealChips meals={profile.meals} value={meal} onChange={setMeal} />
        </div>

        <NutritionTable columns={columns} />

        {food && (
          <div className="row wrap">
            <button className="btn ghost sm" onClick={() => ui.push(<FoodEditor foodId={food.id} />)}><Pencil size={16} /> Edit food</button>
            {food.source === 'off' && food.barcode && (
              <button className="btn ghost sm" onClick={refresh} disabled={busy}><RefreshCw size={16} /> Refresh from Open Food Facts</button>
            )}
            {food.source === 'off' && food.barcode && (
              <a className="btn ghost sm" href={offProductUrl(food.barcode)} target="_blank" rel="noreferrer"><ExternalLink size={16} /> View on OFF</a>
            )}
          </div>
        )}
        {food?.retrievedAt && <p className="tiny faint">Retrieved {new Date(food.retrievedAt).toLocaleDateString()} · last updated {new Date(food.updatedAt).toLocaleDateString()}</p>}
      </div>
    </Sheet>
  );
}
