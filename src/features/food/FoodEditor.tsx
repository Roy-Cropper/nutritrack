import { useEffect, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { Sheet, useUI } from '../../ui/UIContext';
import { Field, NumberInput, Notice, Segmented, Spinner } from '../../ui/components';
import { db } from '../../db/db';
import * as repo from '../../db/repo';
import { kcalFromMacros, NUTRIENT_LABELS, scaleNutrients } from '../../lib/calc';
import { NUTRIENT_KEYS, emptyNutrients, type Basis, type Food, type Nutrients, type NutrientKey } from '../../types';

interface Props {
  foodId?: string;
  /** Prefill for a new food, e.g. a barcode that wasn't found. */
  initial?: Partial<Food>;
  onSaved?: (food: Food) => void;
}

const sameNutrients = (a?: Nutrients, b?: Nutrients) =>
  !!a && !!b && NUTRIENT_KEYS.every((k) => (a[k] == null && b[k] == null) || (a[k] != null && b[k] != null && Math.abs((a[k] as number) - (b[k] as number)) < 1e-6));

/** Create or edit a food. Blank nutrient fields are saved as "unknown", never as zero. */
export function FoodEditor({ foodId, initial, onSaved }: Props) {
  const ui = useUI();
  const [loaded, setLoaded] = useState(!foodId);
  const [orig, setOrig] = useState<Food | undefined>();
  const [name, setName] = useState(initial?.name ?? '');
  const [brand, setBrand] = useState(initial?.brand ?? '');
  const [barcode, setBarcode] = useState(initial?.barcode ?? '');
  const [basis, setBasis] = useState<Basis>(initial?.basis ?? 'g');
  const [entryMode, setEntryMode] = useState<'per100' | 'serving'>('per100');
  const [values, setValues] = useState<Nutrients>(initial?.per100 ?? emptyNutrients());
  const [servingSize, setServingSize] = useState<number | null>(initial?.servingSize ?? null);
  const [servingLabel, setServingLabel] = useState(initial?.servingLabel ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!foodId) return;
    db.foods.get(foodId).then((f) => {
      if (f) {
        setOrig(f); setName(f.name); setBrand(f.brand ?? ''); setBarcode(f.barcode ?? ''); setBasis(f.basis);
        setValues(f.per100); setServingSize(f.servingSize ?? null); setServingLabel(f.servingLabel ?? '');
        setNotes(f.source === 'starter' ? '' : f.notes ?? '');
      }
      setLoaded(true);
    });
  }, [foodId]);

  if (!loaded) return <Sheet title="Edit food"><div className="center"><Spinner /></div></Sheet>;

  const setV = (k: NutrientKey, v: number | null) => setValues((s) => ({ ...s, [k]: v }));
  const changeMode = (m: 'per100' | 'serving') => {
    if (m === entryMode) return;
    if (!servingSize) { setError('Enter the serving size first to type values per serving.'); return; }
    setError(null);
    setValues((v) => scaleNutrients(v, m === 'serving' ? servingSize / 100 : 100 / servingSize));
    setEntryMode(m);
  };

  const per100 = entryMode === 'serving' && servingSize ? scaleNutrients(values, 100 / servingSize) : values;
  const macroKcal = kcalFromMacros(per100);
  const mismatch = per100.kcal != null && macroKcal != null && Math.abs(macroKcal - per100.kcal) > Math.max(25, per100.kcal * 0.2);

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError('Give the food a name.');
    if (per100.kcal == null) return setError('Enter the calories (as printed on the label).');
    if (NUTRIENT_KEYS.some((k) => per100[k] != null && (per100[k] as number) < 0)) return setError('Values cannot be negative.');
    if (servingLabel && !servingSize) return setError('Enter the serving size in ' + basis + ' for the serving description.');
    const code = barcode.replace(/\D/g, '');
    if (code) {
      const clash = await repo.findFoodByBarcode(code);
      if (clash && clash.id !== orig?.id) return setError(`Barcode already used by "${clash.name}".`);
    }
    const isSourced = orig?.source === 'off';
    const edited = isSourced ? !sameNutrients(per100, orig?.sourceValues) : false;
    const food = await repo.saveFood({
      ...(orig ?? {}),
      ...(initial ?? {}),
      id: orig?.id,
      name: name.trim(), brand: brand.trim() || undefined, barcode: code || undefined, basis,
      per100, servingSize: servingSize || undefined, servingLabel: servingLabel.trim() || undefined,
      notes: notes.trim() || (orig?.source === 'starter' ? orig.notes : undefined),
      source: orig?.source === 'off' ? 'off' : orig?.source === 'starter' && sameNutrients(per100, orig.per100) ? 'starter' : 'custom',
      edited,
    });
    ui.toast(orig ? 'Food updated' : 'Food saved');
    if (onSaved) onSaved(food);
    else ui.pop();
  };

  const remove = async () => {
    if (!orig) return;
    const ok = await ui.confirm({
      title: `Delete ${orig.name}?`,
      message: 'It will be removed from your food database. Diary entries that used it keep their recorded values.',
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    await repo.deleteFood(orig.id);
    ui.toast('Food deleted');
    ui.closeAll();
  };

  const unitLabel = entryMode === 'serving' ? 'per serving' : `per 100 ${basis}`;

  return (
    <Sheet
      title={orig ? 'Edit food' : 'New food'}
      full
      footer={<>
        {orig && <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={remove} aria-label="Delete food"><Trash2 size={20} /></button>}
        <button className="btn primary lg grow" onClick={save}><Save size={18} /> Save food</button>
      </>}
    >
      <div className="stack">
        {orig?.source === 'off' && <Notice>Values from Open Food Facts. Changes you make are saved as your own corrections, and refreshing will not overwrite them without asking.</Notice>}
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Overnight oats" /></Field>
        <div className="form-grid">
          <Field label="Brand (optional)"><input className="input" value={brand} onChange={(e) => setBrand(e.target.value)} /></Field>
          <Field label="Barcode (optional)"><input className="input num" inputMode="numeric" value={barcode} onChange={(e) => setBarcode(e.target.value)} /></Field>
        </div>
        <Field label="Measured in">
          <Segmented value={basis} onChange={setBasis} options={[{ value: 'g', label: 'Grams (solid)' }, { value: 'ml', label: 'Millilitres (liquid)' }]} />
        </Field>
        <div className="form-grid">
          <Field label={`Serving size (${basis})`} hint="Optional. Lets you log by serving."><NumberInput value={servingSize} onChange={setServingSize} suffix={basis} ariaLabel="Serving size" /></Field>
          <Field label="Serving description"><input className="input" value={servingLabel} onChange={(e) => setServingLabel(e.target.value)} placeholder="e.g. 1 bar, 2 slices" /></Field>
        </div>

        <div className="divider" />
        <div className="row between">
          <h3>Nutrition {unitLabel}</h3>
        </div>
        <Segmented value={entryMode} onChange={changeMode} options={[{ value: 'per100', label: `Per 100 ${basis}` }, { value: 'serving', label: 'Per serving' }]} />
        <p className="tiny faint">Copy the figures from the label. Leave a field blank if it isn't listed: it will be marked as not available rather than counted as zero.</p>
        <div className="form-grid">
          {NUTRIENT_KEYS.map((k) => (
            <Field key={k} label={NUTRIENT_LABELS[k] + (k === 'kcal' ? ' *' : '')}>
              <NumberInput value={values[k]} onChange={(v) => setV(k, v)} suffix={k === 'kcal' ? 'kcal' : 'g'} ariaLabel={NUTRIENT_LABELS[k]} />
            </Field>
          ))}
        </div>
        {mismatch && <Notice kind="warn">Calories from macros would be about {Math.round(macroKcal!)} kcal per 100 {basis}. Your entered value is kept, so double-check the label.</Notice>}
        <Field label="Notes (optional)"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {error && <Notice kind="err">{error}</Notice>}
      </div>
    </Sheet>
  );
}
