// "What can I eat?": local matching of saved foods and recipes against the remaining allowance.
// Pure and deterministic. Nothing is sent anywhere.

import { portionNutrients, round } from './calc';
import type { Food, Nutrients, NutritionSnapshot, PortionUnit } from '../types';
import { snapshotFromFood } from '../db/repo';

export interface Remaining {
  kcal: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface Candidate {
  key: string;
  name: string;
  brand?: string;
  kind: 'food' | 'recipe';
  foodId?: string;
  recipeId?: string;
  snapshot: NutritionSnapshot;
  favourite: boolean;
  useCount: number;
  servingSize?: number;
  basis?: 'g' | 'ml';
}

export interface SuggestionItem {
  candidate: Candidate;
  quantity: number;
  unit: PortionUnit;
  label: string;
  nutrients: Nutrients;
}

export interface Suggestion {
  items: SuggestionItem[];
  totals: { kcal: number; protein: number; carbs: number; fat: number };
  /** Human-readable notes about any limit this suggestion would go over. */
  exceeds: string[];
  score: number;
}

export function candidateFromFood(f: Food): Candidate | null {
  if (f.per100.kcal == null) return null;
  return {
    key: `f:${f.id}`, name: f.name, brand: f.brand, kind: 'food', foodId: f.id, snapshot: snapshotFromFood(f),
    favourite: !!f.favourite, useCount: f.useCount ?? 0, servingSize: f.servingSize, basis: f.basis,
  };
}

/** Sensible portion options. Energy-dense foods get small portions only. */
function options(c: Candidate, budget: number): SuggestionItem[] {
  const out: SuggestionItem[] = [];
  const add = (quantity: number, unit: PortionUnit, label: string) => {
    const nutrients = portionNutrients(c.snapshot, quantity, unit);
    if (nutrients.kcal == null || nutrients.kcal <= 0) return;
    if (nutrients.kcal > budget * 1.1) return; // never consider oversized portions
    out.push({ candidate: c, quantity, unit, label, nutrients });
  };
  if (c.snapshot.kind === 'perPortion') {
    add(1, 'portion', '1 portion');
    return out;
  }
  const b = c.basis ?? 'g';
  const per100 = c.snapshot.per100.kcal ?? 0;
  if (c.servingSize) {
    const perServing = (per100 * c.servingSize) / 100;
    add(1, 'serving', '1 serving');
    if (perServing < 220) add(2, 'serving', '2 servings');
    if (perServing > 150) add(0.5, 'serving', '½ serving');
  } else {
    const qs = per100 >= 350 ? [25, 50] : per100 >= 200 ? [50, 100] : [100, 150, 200];
    for (const q of qs) add(q, b, `${q} ${b}`);
  }
  return out;
}

const n0 = (v: number | null) => v ?? 0;

function evaluate(items: SuggestionItem[], r: Remaining, budget: number): Suggestion {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const it of items) {
    totals.kcal += n0(it.nutrients.kcal);
    totals.protein += n0(it.nutrients.protein);
    totals.carbs += n0(it.nutrients.carbs);
    totals.fat += n0(it.nutrients.fat);
  }
  const exceeds: string[] = [];
  let score = 0;
  // Share of the remaining allowance this suggestion is meant to cover.
  const share = Math.min(1, budget / r.kcal);

  // Calories: aim for the budget; anything beyond the remaining allowance is flagged and penalised.
  const kOver = totals.kcal - r.kcal;
  if (kOver > 0.5) {
    score += 4 * (kOver / r.kcal);
    exceeds.push(`Calories: ${Math.round(kOver)} kcal over your remaining allowance`);
  }
  const kDiff = totals.kcal - budget;
  score += (kDiff > 0 ? 1.6 : 1.2) * (Math.abs(kDiff) / budget);

  const macro = (k: 'protein' | 'carbs' | 'fat', underW: number, label: string) => {
    const rem = r[k];
    if (rem == null) return;
    if (rem <= 0) {
      if (totals[k] > 1) { score += 0.02 * totals[k]; exceeds.push(`${label}: target already reached today (+${round(totals[k], 1)} g)`); }
      return;
    }
    const over = totals[k] - rem;
    if (over > 1) { score += 1.5 * (over / rem); exceeds.push(`${label}: ${round(over, 1)} g over remaining`); return; }
    const tgt = rem * share;
    const d = totals[k] - tgt;
    score += (d < 0 ? underW : 0.25) * (Math.abs(d) / Math.max(tgt, 1));
  };
  macro('protein', 0.8, 'Protein');
  macro('carbs', 0.3, 'Carbs');
  macro('fat', 0.3, 'Fat');

  // Gentle preference for familiar foods and simpler combinations.
  for (const it of items) {
    if (it.candidate.favourite) score -= 0.06;
    score -= Math.min(0.06, it.candidate.useCount * 0.006);
  }
  score += (items.length - 1) * 0.04;
  return { items, totals, exceeds, score };
}

/** Drinks, oils and spreads make odd "meals": leave them out unless the user favourited them. */
export function isMealLike(c: Candidate): boolean {
  if (c.favourite || c.kind === 'recipe') return true;
  if (c.snapshot.kind !== 'per100') return true;
  if (c.basis === 'ml') return false;
  return (c.snapshot.per100.kcal ?? 0) < 700;
}

/**
 * @param budget kcal this suggestion should roughly provide (e.g. a meal-sized share of what's left).
 *               Defaults to everything remaining. Limits are always checked against the full remaining allowance.
 */
export function suggest(candidates: Candidate[], remaining: Remaining, limit = 6, budget = remaining.kcal): Suggestion[] {
  if (!(remaining.kcal > 20)) return [];
  budget = Math.max(50, Math.min(budget, remaining.kcal));
  const pool = candidates.filter(isMealLike)
    .sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.useCount - a.useCount)
    .slice(0, 80);
  const opts = pool.flatMap((c) => options(c, budget));
  if (!opts.length) return [];

  const results: Suggestion[] = opts.map((o) => evaluate([o], remaining, budget));
  // Pairs from the strongest options (by individual score) to keep it fast on low-end phones.
  const top = [...results].sort((a, b) => a.score - b.score).slice(0, 60).map((s) => s.items[0]);
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      if (top[i].candidate.key === top[j].candidate.key) continue;
      const kcal = n0(top[i].nutrients.kcal) + n0(top[j].nutrients.kcal);
      if (kcal > budget * 1.1) continue;
      results.push(evaluate([top[i], top[j]], remaining, budget));
    }
  }
  const top3 = top.slice(0, 18);
  for (let i = 0; i < top3.length; i++)
    for (let j = i + 1; j < top3.length; j++)
      for (let k = j + 1; k < top3.length; k++) {
        const set = new Set([top3[i].candidate.key, top3[j].candidate.key, top3[k].candidate.key]);
        if (set.size < 3) continue;
        const kcal = n0(top3[i].nutrients.kcal) + n0(top3[j].nutrients.kcal) + n0(top3[k].nutrients.kcal);
        if (kcal > budget * 1.1) continue;
        results.push(evaluate([top3[i], top3[j], top3[k]], remaining, budget));
      }

  // Within-limit suggestions first; then by score. Ensure variety in the final list.
  results.sort((a, b) => Number(a.exceeds.length > 0) - Number(b.exceeds.length > 0) || a.score - b.score);
  const picked: Suggestion[] = [];
  const seenSig = new Set<string>();
  const uses = new Map<string, number>();
  for (const s of results) {
    const sig = s.items.map((i) => i.candidate.key).sort().join('|');
    if (seenSig.has(sig)) continue;
    if (s.items.some((i) => (uses.get(i.candidate.key) ?? 0) >= 2)) continue;
    seenSig.add(sig);
    s.items.forEach((i) => uses.set(i.candidate.key, (uses.get(i.candidate.key) ?? 0) + 1));
    picked.push(s);
    if (picked.length >= limit) break;
  }
  return picked;
}
