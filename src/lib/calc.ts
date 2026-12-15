// Calculation engine. Pure functions only, so it can be unit tested in isolation.
// Values are kept as full-precision floats; rounding happens only for display.

import {
  NUTRIENT_KEYS, emptyNutrients,
  type Nutrients, type NutrientKey, type NutritionSnapshot, type PortionUnit, type NutritionTargets,
} from '../types';

/** Sum of nutrient values with "incomplete" flags where at least one contributor was unknown. */
export interface NutrientTotals {
  values: Record<NutrientKey, number>;
  /** True if any contributing item had an unknown value for this nutrient. */
  incomplete: Record<NutrientKey, boolean>;
  /** True if no contributor had a known value at all. */
  unknown: Record<NutrientKey, boolean>;
  count: number;
}

const mapKeys = <T>(fn: (k: NutrientKey) => T) =>
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, fn(k)])) as Record<NutrientKey, T>;

/** Scale every known nutrient by a factor; unknown stays unknown. */
export function scaleNutrients(n: Nutrients, factor: number): Nutrients {
  return mapKeys((k) => (n[k] == null ? null : (n[k] as number) * factor));
}

/** Amount in base units (g/ml) for a per-100 snapshot, or null if the unit can't be resolved. */
export function baseAmount(snapshot: NutritionSnapshot, quantity: number, unit: PortionUnit): number | null {
  if (snapshot.kind !== 'per100') return null;
  if (unit === 'g' || unit === 'ml') return quantity;
  if (unit === 'serving') return snapshot.servingSize ? quantity * snapshot.servingSize : null;
  return null;
}

/**
 * Nutrients for a quantity of something described by a snapshot.
 * e.g. 200 kcal per 100 g, 150 g → 300 kcal.
 */
export function portionNutrients(snapshot: NutritionSnapshot, quantity: number, unit: PortionUnit): Nutrients {
  if (!Number.isFinite(quantity) || quantity < 0) return emptyNutrients();
  if (snapshot.kind === 'perPortion') {
    return scaleNutrients(snapshot.perPortion, quantity);
  }
  const amount = baseAmount(snapshot, quantity, unit);
  if (amount == null) return emptyNutrients();
  return scaleNutrients(snapshot.per100, amount / 100);
}

/** Sum a list of nutrient sets without treating unknowns as zero. */
export function sumNutrients(list: Nutrients[]): NutrientTotals {
  const values = mapKeys(() => 0);
  const incomplete = mapKeys(() => false);
  const known = mapKeys(() => 0);
  for (const n of list) {
    for (const k of NUTRIENT_KEYS) {
      const v = n[k];
      if (v == null || !Number.isFinite(v)) incomplete[k] = true;
      else { values[k] += v; known[k] += 1; }
    }
  }
  const unknown = mapKeys((k) => list.length > 0 && known[k] === 0);
  return { values, incomplete, unknown, count: list.length };
}

/** Convert totals back into a Nutrients object (unknown → null; partial sums kept). */
export function totalsToNutrients(t: NutrientTotals): Nutrients {
  return mapKeys((k) => (t.unknown[k] ? null : t.values[k]));
}

export interface TargetProgress {
  target: number;
  consumed: number;
  /** Never negative, so UI never draws a negative arc. */
  remaining: number;
  /** Amount over target (0 if within). */
  over: number;
  /** Uncapped percentage of target consumed. */
  percent: number;
  /** Clamped 0..1 for progress indicators. */
  fraction: number;
  exceeded: boolean;
}

export function targetProgress(consumed: number, target: number | null | undefined): TargetProgress | null {
  if (target == null || !Number.isFinite(target) || target <= 0) return null;
  const c = Math.max(0, consumed);
  return {
    target,
    consumed: c,
    remaining: Math.max(0, target - c),
    over: Math.max(0, c - target),
    percent: (c / target) * 100,
    fraction: Math.min(1, c / target),
    exceeded: c > target + 1e-9,
  };
}

export type TargetKey = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'sugar' | 'satFat' | 'salt';

export function targetFor(t: NutritionTargets, k: TargetKey): number | null {
  const v = t[k];
  return v == null || !(v > 0) ? null : v;
}

/** Remaining allowance per nutrient (signed: negative means over). */
export function remainingAllowance(totals: NutrientTotals, t: NutritionTargets): Partial<Record<TargetKey, number>> {
  const out: Partial<Record<TargetKey, number>> = {};
  (['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'salt'] as TargetKey[]).forEach((k) => {
    const target = targetFor(t, k);
    if (target != null) out[k] = target - totals.values[k];
  });
  return out;
}

/** Calories derived from macros (4/4/9). Informational only: never replaces supplied kcal. */
export function kcalFromMacros(n: Nutrients): number | null {
  if (n.protein == null || n.carbs == null || n.fat == null) return null;
  return n.protein * 4 + n.carbs * 4 + n.fat * 9;
}

/** Recipe totals and per-portion values. */
export function recipeNutrition(ingredients: Nutrients[], portions: number) {
  const totals = sumNutrients(ingredients);
  const total = totalsToNutrients(totals);
  const p = portions > 0 ? portions : 1;
  return { totals, total, perPortion: scaleNutrients(total, 1 / p) };
}

// ---------- Units ----------

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;

export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;
export const cmToIn = (cm: number) => cm / CM_PER_IN;
export const inToCm = (inch: number) => inch * CM_PER_IN;

export const toDisplayWeight = (kg: number, unit: 'kg' | 'lb') => (unit === 'kg' ? kg : kgToLb(kg));
export const fromDisplayWeight = (v: number, unit: 'kg' | 'lb') => (unit === 'kg' ? v : lbToKg(v));
export const toDisplayLength = (cm: number, unit: 'cm' | 'in') => (unit === 'cm' ? cm : cmToIn(cm));
export const fromDisplayLength = (v: number, unit: 'cm' | 'in') => (unit === 'cm' ? v : inToCm(v));

export function formatWater(ml: number, unit: 'ml' | 'l'): string {
  if (unit === 'l') return `${round(ml / 1000, 2)} L`;
  return `${Math.round(ml)} ml`;
}

export function sumWater(entries: { ml: number }[]): number {
  return entries.reduce((s, e) => s + (Number.isFinite(e.ml) ? e.ml : 0), 0);
}

// ---------- Rounding / averages ----------

export function round(v: number, dp = 0): number {
  const f = 10 ** dp;
  return Math.round((v + Number.EPSILON) * f) / f;
}

/** Display a nutrient value: kcal whole numbers, grams 1dp under 10 else whole, salt 2dp. */
export function fmtNutrient(k: NutrientKey, v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  if (k === 'kcal') return String(Math.round(v));
  if (k === 'salt') return String(round(v, 2));
  return String(Math.abs(v) < 10 ? round(v, 1) : Math.round(v));
}

export function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Trailing moving average (window in points) used to emphasise trend over fluctuation. */
export function movingAverage(values: number[], window: number): number[] {
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    out.push(sum / Math.min(i + 1, window));
  }
  return out;
}

/** Time-weighted trend: exponentially smoothed weight (alpha ~0.1/day as popular trend trackers use). */
export function smoothedTrend(points: { date: string; value: number }[], alpha = 0.1): number[] {
  const out: number[] = [];
  let prev: { t: number; v: number } | null = null;
  for (const p of points) {
    const t = Date.parse(p.date + 'T12:00:00');
    if (!prev) { prev = { t, v: p.value }; out.push(p.value); continue; }
    const days = Math.max(1, (t - prev.t) / 86400000);
    const a = 1 - Math.pow(1 - alpha, days);
    const v: number = prev.v + a * (p.value - prev.v);
    prev = { t, v };
    out.push(v);
  }
  return out;
}

export const NUTRIENT_LABELS: Record<NutrientKey, string> = {
  kcal: 'Calories', protein: 'Protein', carbs: 'Carbohydrates', fat: 'Fat',
  satFat: 'Saturated fat', fibre: 'Fibre', sugar: 'Sugar', salt: 'Salt',
};
export const NUTRIENT_SHORT: Record<NutrientKey, string> = {
  kcal: 'kcal', protein: 'Protein', carbs: 'Carbs', fat: 'Fat',
  satFat: 'Sat fat', fibre: 'Fibre', sugar: 'Sugar', salt: 'Salt',
};
export const nutrientUnit = (k: NutrientKey) => (k === 'kcal' ? 'kcal' : 'g');
