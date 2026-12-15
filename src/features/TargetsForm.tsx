import { Plus, Trash2 } from 'lucide-react';
import { Field, NumberInput } from '../ui/components';
import { uid } from '../db/db';
import type { FoodGroupTarget, NutritionTargets, WaterUnit } from '../types';

export type TargetValues = Omit<NutritionTargets, 'id' | 'createdAt' | 'effectiveFrom'>;
export type TargetDraft = {
  kcal: number | null; protein: number | null; carbs: number | null; fat: number | null;
  fibre: number | null; sugar: number | null; satFat: number | null; salt: number | null;
  waterMl: number | null; groups: FoodGroupTarget[];
};

export const draftFromTargets = (t?: NutritionTargets): TargetDraft => ({
  kcal: t?.kcal ?? null, protein: t?.protein ?? null, carbs: t?.carbs ?? null, fat: t?.fat ?? null,
  fibre: t?.fibre ?? null, sugar: t?.sugar ?? null, satFat: t?.satFat ?? null, salt: t?.salt ?? null,
  waterMl: t?.waterMl ?? null, groups: t?.groups ?? [],
});

export function validateTargets(d: TargetDraft): string | null {
  if (!(d.kcal && d.kcal > 0)) return 'Enter your daily calorie allowance.';
  if (d.protein == null || d.carbs == null || d.fat == null) return 'Enter protein, carbohydrate and fat targets (0 is allowed).';
  if (!(d.waterMl && d.waterMl > 0)) return 'Enter a daily water target.';
  if (d.groups.some((g) => !g.name.trim() || !(g.target > 0))) return 'Each food-group target needs a name and an amount.';
  return null;
}

export const draftToValues = (d: TargetDraft): TargetValues => ({
  kcal: d.kcal!, protein: d.protein!, carbs: d.carbs!, fat: d.fat!,
  fibre: d.fibre || null, sugar: d.sugar || null, satFat: d.satFat || null, salt: d.salt || null,
  waterMl: d.waterMl!, groups: d.groups.map((g) => ({ ...g, name: g.name.trim() })),
});

export function TargetsForm({ value, onChange, waterUnit, showWater = true }: {
  value: TargetDraft; onChange: (d: TargetDraft) => void; waterUnit: WaterUnit; showWater?: boolean;
}) {
  const set = <K extends keyof TargetDraft>(k: K, v: TargetDraft[K]) => onChange({ ...value, [k]: v });
  const setGroup = (i: number, patch: Partial<FoodGroupTarget>) =>
    set('groups', value.groups.map((g, j) => (j === i ? { ...g, ...patch } : g)));
  return (
    <div className="stack">
      <Field label="Daily calorie allowance" hint="Use the figure from your programme. NutriTrack never sets this for you.">
        <NumberInput value={value.kcal} onChange={(v) => set('kcal', v)} suffix="kcal" placeholder="e.g. from your plan" ariaLabel="Daily calories" />
      </Field>
      <div className="grid-3">
        <Field label="Protein"><NumberInput value={value.protein} onChange={(v) => set('protein', v)} suffix="g" ariaLabel="Protein target" /></Field>
        <Field label="Carbs"><NumberInput value={value.carbs} onChange={(v) => set('carbs', v)} suffix="g" ariaLabel="Carbohydrate target" /></Field>
        <Field label="Fat"><NumberInput value={value.fat} onChange={(v) => set('fat', v)} suffix="g" ariaLabel="Fat target" /></Field>
      </div>
      <div className="label" style={{ marginTop: 18 }}>Optional targets <span className="faint">(leave blank to skip)</span></div>
      <div className="form-grid">
        <Field label="Fibre"><NumberInput value={value.fibre} onChange={(v) => set('fibre', v)} suffix="g" ariaLabel="Fibre target" /></Field>
        <Field label="Sugar (limit)"><NumberInput value={value.sugar} onChange={(v) => set('sugar', v)} suffix="g" ariaLabel="Sugar target" /></Field>
        <Field label="Saturated fat (limit)"><NumberInput value={value.satFat} onChange={(v) => set('satFat', v)} suffix="g" ariaLabel="Saturated fat target" /></Field>
        <Field label="Salt (limit)"><NumberInput value={value.salt} onChange={(v) => set('salt', v)} suffix="g" ariaLabel="Salt target" /></Field>
      </div>
      {showWater && (
        <Field label="Daily water target">
          <NumberInput
            value={value.waterMl == null ? null : waterUnit === 'l' ? value.waterMl / 1000 : value.waterMl}
            onChange={(v) => set('waterMl', v == null ? null : waterUnit === 'l' ? v * 1000 : v)}
            suffix={waterUnit === 'l' ? 'L' : 'ml'} ariaLabel="Water target"
          />
        </Field>
      )}
      <div>
        <div className="label" style={{ marginTop: 18 }}>Food-group targets</div>
        <p className="tiny faint" style={{ margin: '4px 0 10px' }}>Daily counters such as fruit &amp; veg portions or dairy servings. You tick them off on the dashboard.</p>
        <div className="col">
          {value.groups.map((g, i) => (
            <div key={g.id} className="row">
              <input className="input grow" value={g.name} placeholder="Name, e.g. Fruit & veg" onChange={(e) => setGroup(i, { name: e.target.value })} aria-label="Food group name" />
              <div style={{ width: 92 }}><NumberInput value={g.target} onChange={(v) => setGroup(i, { target: v ?? 0 })} ariaLabel="Daily amount" /></div>
              <input className="input" style={{ width: 96 }} value={g.unit} onChange={(e) => setGroup(i, { unit: e.target.value })} aria-label="Unit" />
              <button className="icon-btn plain sm" onClick={() => set('groups', value.groups.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 size={18} /></button>
            </div>
          ))}
          <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }}
            onClick={() => set('groups', [...value.groups, { id: uid(), name: '', target: 5, unit: 'portions' }])}>
            <Plus size={16} /> Add food-group target
          </button>
        </div>
      </div>
    </div>
  );
}
