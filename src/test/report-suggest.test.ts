import { describe, it, expect } from 'vitest';
import { buildWeekReport } from '../lib/report';
import { suggest, candidateFromFood } from '../lib/suggest';
import { STARTER_FOODS } from '../db/starterFoods';
import { emptyNutrients, type DiaryEntry, type Food, type NutritionTargets } from '../types';
import { targetsForDate } from '../db/repo';

const T = (effectiveFrom: string, kcal: number, protein = 120): NutritionTargets => ({
  id: effectiveFrom, effectiveFrom, kcal, protein, carbs: 150, fat: 60, waterMl: 2000, groups: [], createdAt: 0,
});
const entry = (date: string, kcal: number, protein: number): DiaryEntry => ({
  id: date + kcal, date, meal: 'lunch', name: 'x', quantity: 1, unit: 'portion',
  snapshot: { kind: 'perPortion', perPortion: { ...emptyNutrients(), kcal, protein } },
  nutrients: { ...emptyNutrients(), kcal, protein, carbs: 0, fat: 0 }, createdAt: 0, updatedAt: 0,
});

describe('targets history', () => {
  it('uses the targets in force on each date', () => {
    const all = [T('2026-01-01', 1800), T('2026-03-01', 1600)];
    expect(targetsForDate(all, '2026-02-15')!.kcal).toBe(1800);
    expect(targetsForDate(all, '2026-03-01')!.kcal).toBe(1600);
    expect(targetsForDate(all, '2025-12-01')!.kcal).toBe(1800); // before any: earliest
  });
});

describe('weekly report', () => {
  const r = buildWeekReport({
    start: '2026-12-07',
    diary: [entry('2026-12-07', 1700, 110), entry('2026-12-08', 1900, 114), entry('2026-12-09', 1500, 112)],
    exercise: [
      { id: 'a', date: '2026-12-07', type: 'walking', durationMin: 30, createdAt: 0, updatedAt: 0 },
      { id: 'b', date: '2026-12-09', type: 'running', durationMin: 25, kcal: 250, createdAt: 0, updatedAt: 0 },
      { id: 'c', date: '2026-12-09', type: 'gym', durationMin: 45, createdAt: 0, updatedAt: 0 },
    ],
    water: [{ id: 'w', date: '2026-12-07', ml: 2000, createdAt: 0 }, { id: 'w2', date: '2026-12-08', ml: 900, createdAt: 0 }],
    weights: [{ id: '1', date: '2026-12-01', weightKg: 90, createdAt: 0 }, { id: '2', date: '2026-12-13', weightKg: 89.2, createdAt: 0 }],
    targets: [T('2026-01-01', 1800)],
  });
  it('averages over logged days', () => {
    expect(r.loggedDays).toBe(3);
    expect(r.avg.kcal).toBe(1700);
    expect(r.avg.protein).toBe(112);
  });
  it('counts days within target, exercise and water', () => {
    expect(r.daysWithinKcal).toBe(2);
    expect(r.exerciseSessions).toBe(3);
    expect(r.exerciseDays).toBe(2);
    expect(r.exerciseMinutes).toBe(100);
    expect(r.waterDaysMet).toBe(1);
    expect(r.weightChangeKg).toBeCloseTo(-0.8);
  });
  it('writes neutral observations', () => {
    expect(r.observations).toContain('You averaged 112g of protein this week against your 120g target.');
    expect(r.observations.some((o) => o.includes('exercise on 2 days'))).toBe(true);
  });
});

describe('what can I eat', () => {
  const foods = STARTER_FOODS.map((f) => ({ ...f, createdAt: 0, updatedAt: 0 }) as Food);
  const cands = foods.map(candidateFromFood).filter(Boolean) as NonNullable<ReturnType<typeof candidateFromFood>>[];
  it('suggests combinations within remaining allowance', () => {
    const rem = { kcal: 450, protein: 35, carbs: 40, fat: 15 };
    const s = suggest(cands, rem);
    expect(s.length).toBeGreaterThan(0);
    const within = s.filter((x) => x.exceeds.length === 0);
    expect(within.length).toBeGreaterThan(0);
    for (const x of within) expect(x.totals.kcal).toBeLessThanOrEqual(450.5);
  });
  it('explains anything that goes over', () => {
    const s = suggest(cands, { kcal: 300, protein: 5, carbs: 5, fat: 1 });
    for (const x of s) if (x.totals.fat > 2) expect(x.exceeds.join(' ')).toMatch(/Fat/);
  });
  it('respects a meal-sized budget and skips drinks/oils', () => {
    const s = suggest(cands, { kcal: 1420, protein: 98, carbs: 131, fat: 48 }, 6, 600);
    expect(s.length).toBeGreaterThan(0);
    for (const x of s) {
      expect(x.totals.kcal).toBeLessThanOrEqual(660);
      for (const it of x.items) expect(it.candidate.name).not.toMatch(/Cola|wine|Lager|Olive oil|Butter/);
    }
  });
  it('returns nothing when no allowance left', () => {
    expect(suggest(cands, { kcal: 0 })).toEqual([]);
  });
});
