import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db, NutriDB } from '../db/db';
import * as repo from '../db/repo';
import { exportAll, validateBackup, importBackup, diaryCSV, weightCSV, exerciseCSV } from '../lib/backup';
import { emptyNutrients } from '../types';

beforeEach(async () => {
  db.close();
  await db.delete();
  await db.open();
});

describe('database', () => {
  it('seeds starter foods on first open', async () => {
    expect(await db.foods.count()).toBeGreaterThan(40);
    const f = await db.foods.get('starter-001');
    expect(f?.source).toBe('starter');
  });

  it('food create, edit, delete keeps diary snapshots', async () => {
    const food = await repo.saveFood({ name: 'Test bar', basis: 'g', per100: { ...emptyNutrients(), kcal: 400, protein: 20 }, source: 'custom', edited: false, servingSize: 50 });
    const e = await repo.addDiaryEntry(repo.entryFromFood(food, 1, 'serving', '2026-12-15', 'snacks'));
    expect(e.nutrients.kcal).toBe(200);
    await repo.saveFood({ ...food, per100: { ...food.per100, kcal: 999 } });
    expect((await db.foods.get(food.id))!.per100.kcal).toBe(999);
    await repo.deleteFood(food.id);
    expect(await db.foods.get(food.id)).toBeUndefined();
    const kept = await db.diary.get(e.id);
    expect(kept!.nutrients.kcal).toBe(200);
    await repo.updateDiaryEntry(e.id, { quantity: 150, unit: 'g' });
    expect((await db.diary.get(e.id))!.nutrients.kcal).toBe(600);
  });

  it('copies meals and duplicates entries', async () => {
    const f = (await db.foods.get('starter-033'))!; // banana
    await repo.addDiaryEntry(repo.entryFromFood(f, 1, 'serving', '2026-12-14', 'breakfast'));
    await repo.addDiaryEntry(repo.entryFromFood(f, 100, 'g', '2026-12-14', 'breakfast'));
    expect(await repo.copyMeal('2026-12-14', 'breakfast', '2026-12-15', 'snacks')).toBe(2);
    expect(await db.diary.where('[date+meal]').equals(['2026-12-15', 'snacks']).count()).toBe(2);
  });

  it('recipes calculate per portion and add to diary', async () => {
    const chicken = (await db.foods.get('starter-002'))!; // 165 kcal/100g
    const rice = (await db.foods.get('starter-023'))!; // 130 kcal/100g
    const r = await repo.saveRecipe({ name: 'Chicken & rice', kind: 'recipe', portions: 2 }, [
      { foodId: chicken.id, name: chicken.name, quantity: 300, unit: 'g', snapshot: repo.snapshotFromFood(chicken) },
      { foodId: rice.id, name: rice.name, quantity: 400, unit: 'g', snapshot: repo.snapshotFromFood(rice) },
    ]);
    const pp = await repo.recipePerPortion(r.id);
    expect(pp!.perPortion.kcal).toBeCloseTo((495 + 520) / 2);
    const e = await repo.addRecipeToDiary(r.id, 1, '2026-12-15', 'dinner');
    expect(e.nutrients.kcal).toBeCloseTo(507.5);
    const copy = await repo.duplicateRecipe(r.id);
    expect(await db.ingredients.where('recipeId').equals(copy!.id).count()).toBe(2);
    await repo.deleteRecipe(r.id);
    expect(await db.ingredients.where('recipeId').equals(r.id).count()).toBe(0);
  });

  it('targets keep history', async () => {
    const base = { kcal: 1800, protein: 120, carbs: 180, fat: 60, waterMl: 2000, groups: [] };
    await repo.setTargets(base, '2026-01-01');
    await repo.setTargets({ ...base, kcal: 1600 }, '2026-06-01');
    await repo.setTargets({ ...base, kcal: 1650 }, '2026-06-01'); // same day edits replace
    const all = await db.targets.toArray();
    expect(all.length).toBe(2);
    expect(repo.targetsForDate(all, '2026-03-03')!.kcal).toBe(1800);
    expect(repo.targetsForDate(all, '2026-07-01')!.kcal).toBe(1650);
  });

  it('weight is one per day, water and groups log', async () => {
    await repo.saveWeight('2026-12-15', 90);
    await repo.saveWeight('2026-12-15', 89.5);
    expect(await db.weights.count()).toBe(1);
    expect((await db.weights.toArray())[0].weightKg).toBe(89.5);
    await repo.addWater('2026-12-15', 250);
    await repo.addWater('2026-12-15', 500);
    expect((await db.water.where('date').equals('2026-12-15').toArray()).reduce((s, w) => s + w.ml, 0)).toBe(750);
    await repo.addGroupLog('2026-12-15', 'fv', 1);
    await repo.addGroupLog('2026-12-15', 'fv', 1);
    await repo.removeLastGroupLog('2026-12-15', 'fv');
    expect(await db.groupLogs.count()).toBe(1);
    await repo.saveMeasurement({ date: '2026-12-15', waist: 90 });
    await repo.saveMeasurement({ date: '2026-12-15', hips: 100 });
    const m = (await db.measurements.toArray())[0];
    expect(m.waist).toBe(90);
    expect(m.hips).toBe(100);
  });

  it('backup round-trip: validate, merge without overwrite, replace', async () => {
    await repo.saveWeight('2026-12-01', 91);
    await repo.saveExercise({ date: '2026-12-01', type: 'walking', durationMin: 40, notes: 'Park, "loop"' });
    const backup = JSON.parse(JSON.stringify(await exportAll()));
    const v = validateBackup(backup);
    expect(v.ok).toBe(true);
    expect(v.counts.weights).toBe(1);

    await repo.saveWeight('2026-12-01', 95); // local change
    const merged = await importBackup(v.data!, 'merge');
    expect(merged.added).toBe(0);
    expect((await db.weights.toArray())[0].weightKg).toBe(95); // not overwritten

    await importBackup(v.data!, 'replace');
    expect((await db.weights.toArray())[0].weightKg).toBe(91);

    expect(validateBackup({ app: 'other' }).ok).toBe(false);
    expect(validateBackup({ app: 'nutritrack', schemaVersion: 1, tables: { diary: [{ id: 'x', date: 'nope' }] } }).ok).toBe(false);

    expect(weightCSV(await db.weights.toArray())).toContain('2026-12-01,91,200.6');
    expect(exerciseCSV(await db.exercise.toArray())).toContain('"Park, ""loop"""');
    expect(diaryCSV([], repo.DEFAULT_MEALS).startsWith('date,meal,food')).toBe(true);
  });

  it('data persists across reopen (new connection)', async () => {
    await repo.saveWeight('2026-12-10', 88);
    db.close();
    const other = new NutriDB();
    await other.open();
    expect(await other.weights.count()).toBe(1);
    other.close();
    await db.open();
  });
});
