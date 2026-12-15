import { Apple, Globe, PencilLine, Sprout, UtensilsCrossed } from 'lucide-react';
import { NUTRIENT_KEYS, type Food, type MealCategory, type Nutrients, type PortionUnit, type NutritionSnapshot } from '../../types';
import { fmtNutrient, NUTRIENT_LABELS, nutrientUnit, round } from '../../lib/calc';

export function defaultPortion(f: Pick<Food, 'servingSize' | 'basis'>): { quantity: number; unit: PortionUnit } {
  return f.servingSize ? { quantity: 1, unit: 'serving' } : { quantity: 100, unit: f.basis };
}

export function unitText(quantity: number, unit: PortionUnit, snapshot?: NutritionSnapshot): string {
  const q = round(quantity, 2);
  if (unit === 'serving') {
    const lbl = snapshot?.kind === 'per100' ? snapshot.servingLabel : undefined;
    return `${q} serving${q === 1 ? '' : 's'}${lbl && q === 1 ? ` · ${lbl}` : ''}`;
  }
  if (unit === 'portion') {
    const lbl = snapshot?.kind === 'perPortion' ? snapshot.portionLabel ?? 'portion' : 'portion';
    return `${q} ${lbl}${q === 1 ? '' : 's'}`;
  }
  return `${q} ${unit}`;
}

export function SourceBadge({ food }: { food: Pick<Food, 'source' | 'edited'> }) {
  if (food.source === 'off')
    return food.edited
      ? <span className="badge warn"><PencilLine size={12} /> Open Food Facts · edited</span>
      : <span className="badge"><Globe size={12} /> Open Food Facts</span>;
  if (food.source === 'starter') return <span className="badge"><Sprout size={12} /> Example values</span>;
  return <span className="badge accent"><PencilLine size={12} /> Custom</span>;
}

export function FoodThumb({ food }: { food?: Pick<Food, 'imageUrl'> | null }) {
  return (
    <div className="thumb">
      {food?.imageUrl ? <img src={food.imageUrl} alt="" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : <Apple size={20} />}
    </div>
  );
}

export function RecipeThumb() {
  return <div className="thumb" style={{ color: 'var(--teal)' }}><UtensilsCrossed size={20} /></div>;
}

const SUB: Partial<Record<keyof Nutrients, boolean>> = { satFat: true, sugar: true };
const ORDER = ['kcal', 'fat', 'satFat', 'carbs', 'sugar', 'fibre', 'protein', 'salt'] as const;

/** Two-column nutrition table. Unknown values are shown explicitly as "Not available". */
export function NutritionTable({ columns }: { columns: { label: string; values: Nutrients }[] }) {
  return (
    <table className="ntable">
      <thead>
        <tr><th>Nutrient</th>{columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {ORDER.map((k) => (
          <tr key={k} className={SUB[k] ? 'sub' : ''}>
            <td>{SUB[k] ? 'of which ' : ''}{SUB[k] ? NUTRIENT_LABELS[k].toLowerCase() : NUTRIENT_LABELS[k]}</td>
            {columns.map((c) => c.values[k] == null
              ? <td key={c.label} className="missing">Not available</td>
              : <td key={c.label}>{fmtNutrient(k, c.values[k])} {nutrientUnit(k)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function missingKeys(n: Nutrients) {
  return NUTRIENT_KEYS.filter((k) => n[k] == null);
}

export function MealChips({ meals, value, onChange }: { meals: MealCategory[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="chips" role="radiogroup" aria-label="Meal">
      {meals.map((m) => (
        <button key={m.id} role="radio" aria-checked={m.id === value} className={`chip ${m.id === value ? 'active' : ''}`} onClick={() => onChange(m.id)}>
          {m.name}
        </button>
      ))}
    </div>
  );
}

/** Pick a sensible meal for "now" when none is given. */
export function guessMeal(meals: MealCategory[]): string {
  const h = new Date().getHours();
  const want = h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snacks';
  return meals.find((m) => m.id === want)?.id ?? meals[0]?.id ?? 'snacks';
}

export function MacroLine({ n }: { n: Nutrients }) {
  return (
    <span className="meal-macros">
      <span>P {fmtNutrient('protein', n.protein)}</span>
      <span>C {fmtNutrient('carbs', n.carbs)}</span>
      <span>F {fmtNutrient('fat', n.fat)}</span>
    </span>
  );
}
