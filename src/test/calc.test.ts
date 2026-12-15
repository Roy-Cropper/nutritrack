import { describe, it, expect } from 'vitest';
import {
  portionNutrients, sumNutrients, targetProgress, recipeNutrition, kgToLb, lbToKg, fromDisplayWeight,
  toDisplayWeight, round, fmtNutrient, sumWater, movingAverage, kcalFromMacros, scaleNutrients,
} from '../lib/calc';
import { emptyNutrients, type Nutrients, type NutritionSnapshot } from '../types';

const n = (p: Partial<Nutrients>): Nutrients => ({ ...emptyNutrients(), ...p });
const snap: NutritionSnapshot = { kind: 'per100', basis: 'g', per100: n({ kcal: 200, protein: 10, carbs: 20, fat: 8.5, fibre: 3 }), servingSize: 30 };

describe('portion scaling', () => {
  it('scales per-100g values to grams (200 kcal/100g × 150g = 300)', () => {
    const r = portionNutrients(snap, 150, 'g');
    expect(r.kcal).toBe(300);
    expect(r.protein).toBe(15);
    expect(r.fat).toBeCloseTo(12.75);
  });
  it('scales by servings', () => {
    expect(portionNutrients(snap, 2, 'serving').kcal).toBe(120);
  });
  it('keeps unknown values unknown rather than zero', () => {
    const r = portionNutrients(snap, 100, 'g');
    expect(r.sugar).toBeNull();
    expect(r.salt).toBeNull();
  });
  it('serving without a serving size gives unknowns, not zeros', () => {
    const s: NutritionSnapshot = { ...snap, servingSize: undefined } as NutritionSnapshot;
    expect(portionNutrients(s, 1, 'serving').kcal).toBeNull();
  });
  it('handles per-portion snapshots', () => {
    const p: NutritionSnapshot = { kind: 'perPortion', perPortion: n({ kcal: 450, protein: 30 }) };
    expect(portionNutrients(p, 1.5, 'portion').kcal).toBe(675);
  });
  it('rejects negative quantities', () => {
    expect(portionNutrients(snap, -5, 'g').kcal).toBeNull();
  });
});

describe('totals', () => {
  it('sums known values and flags incomplete nutrients', () => {
    const t = sumNutrients([n({ kcal: 100, sugar: 5 }), n({ kcal: 250.5 })]);
    expect(t.values.kcal).toBe(350.5);
    expect(t.incomplete.kcal).toBe(false);
    expect(t.values.sugar).toBe(5);
    expect(t.incomplete.sugar).toBe(true);
    expect(t.unknown.salt).toBe(true);
  });
  it('does not accumulate rounding error over many entries', () => {
    const t = sumNutrients(Array.from({ length: 1000 }, () => n({ kcal: 0.1 })));
    expect(round(t.values.kcal, 6)).toBe(100);
  });
});

describe('target progress', () => {
  it('computes remaining and percent', () => {
    const p = targetProgress(1500, 1800)!;
    expect(p.remaining).toBe(300);
    expect(Math.round(p.percent)).toBe(83);
    expect(p.exceeded).toBe(false);
  });
  it('never yields negative remaining and clamps fraction', () => {
    const p = targetProgress(2100, 1800)!;
    expect(p.remaining).toBe(0);
    expect(p.over).toBe(300);
    expect(p.fraction).toBe(1);
    expect(p.exceeded).toBe(true);
  });
  it('returns null with no target', () => {
    expect(targetProgress(10, null)).toBeNull();
    expect(targetProgress(10, 0)).toBeNull();
  });
});

describe('recipes', () => {
  it('totals ingredients and divides per portion', () => {
    const r = recipeNutrition([n({ kcal: 400, protein: 40, carbs: 10, fat: 20, fibre: 2 }), n({ kcal: 200, protein: 4, carbs: 40, fat: 1, fibre: 4 })], 4);
    expect(r.total.kcal).toBe(600);
    expect(r.perPortion.kcal).toBe(150);
    expect(r.perPortion.protein).toBe(11);
    expect(r.perPortion.fibre).toBe(1.5);
    expect(r.perPortion.sugar).toBeNull();
  });
});

describe('units and helpers', () => {
  it('converts kg/lb round trip', () => {
    expect(round(kgToLb(100), 2)).toBe(220.46);
    expect(round(lbToKg(220.462262), 3)).toBe(100);
    expect(round(toDisplayWeight(fromDisplayWeight(180, 'lb'), 'lb'), 6)).toBe(180);
  });
  it('sums water', () => expect(sumWater([{ ml: 250 }, { ml: 500 }])).toBe(750));
  it('formats nutrients', () => {
    expect(fmtNutrient('kcal', 299.6)).toBe('300');
    expect(fmtNutrient('protein', 4.25)).toBe('4.3');
    expect(fmtNutrient('salt', 0.107)).toBe('0.11');
    expect(fmtNutrient('fat', null)).toBe('—');
  });
  it('moving average', () => expect(movingAverage([1, 2, 3, 4], 2)).toEqual([1, 1.5, 2.5, 3.5]));
  it('macro-derived kcal is informational', () => {
    expect(kcalFromMacros(n({ protein: 10, carbs: 10, fat: 10 }))).toBe(170);
    expect(kcalFromMacros(n({ protein: 10 }))).toBeNull();
    expect(scaleNutrients(n({ kcal: 539 }), 0.15).kcal).toBeCloseTo(80.85);
  });
});
