// Data access operations. UI components call these rather than touching tables directly.
import { db, uid } from './db';
import { portionNutrients, recipeNutrition } from '../lib/calc';
import { today } from '../lib/dates';
import type {
  BodyMeasurement, DiaryEntry, ExerciseEntry, Food, MealIngredient, Nutrients, NutritionSnapshot,
  NutritionTargets, PortionUnit, Recipe, UserProfile, WaterEntry,
} from '../types';

// ---------- Profile & targets ----------

export const DEFAULT_MEALS = [
  { id: 'breakfast', name: 'Breakfast' },
  { id: 'lunch', name: 'Lunch' },
  { id: 'dinner', name: 'Dinner' },
  { id: 'snacks', name: 'Snacks' },
];

export async function saveProfile(patch: Partial<UserProfile>) {
  const existing = await db.profile.get('profile');
  const now = Date.now();
  if (existing) await db.profile.update('profile', { ...patch, updatedAt: now });
  else {
    await db.profile.put({
      id: 'profile', startWeightKg: 0, goalWeightKg: 0, weightUnit: 'kg', lengthUnit: 'cm', waterUnit: 'ml',
      theme: 'dark', meals: DEFAULT_MEALS, waterQuickAdd: [250, 330, 500], onboarded: false,
      createdAt: now, updatedAt: now, ...patch,
    });
  }
}

/** Targets in force on a given date: latest record with effectiveFrom <= date (else the earliest). */
export function targetsForDate(all: NutritionTargets[], date: string): NutritionTargets | undefined {
  if (!all.length) return undefined;
  const sorted = [...all].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.createdAt - b.createdAt);
  let found: NutritionTargets | undefined;
  for (const t of sorted) if (t.effectiveFrom <= date) found = t;
  return found ?? sorted[0];
}

/**
 * Record new targets from a date. Earlier records are kept so past days are
 * still judged against the targets that applied at the time.
 */
export async function setTargets(values: Omit<NutritionTargets, 'id' | 'createdAt' | 'effectiveFrom'>, effectiveFrom = today()) {
  const existing = await db.targets.where('effectiveFrom').equals(effectiveFrom).first();
  const rec: NutritionTargets = { ...values, id: existing?.id ?? uid(), effectiveFrom, createdAt: Date.now() };
  await db.targets.put(rec);
  return rec;
}

// ---------- Foods ----------

export function snapshotFromFood(f: Pick<Food, 'basis' | 'per100' | 'servingSize' | 'servingLabel'>): NutritionSnapshot {
  return { kind: 'per100', basis: f.basis, per100: { ...f.per100 }, servingSize: f.servingSize, servingLabel: f.servingLabel };
}

export type FoodDraft = Omit<Food, 'id' | 'createdAt' | 'updatedAt' | 'useCount' | 'favourite'> &
  Partial<Pick<Food, 'id' | 'favourite' | 'useCount' | 'createdAt'>>;

export async function saveFood(draft: FoodDraft): Promise<Food> {
  const now = Date.now();
  const prev = draft.id ? await db.foods.get(draft.id) : undefined;
  const food: Food = {
    favourite: 0, useCount: 0, ...prev, ...draft,
    id: draft.id ?? uid(),
    createdAt: prev?.createdAt ?? draft.createdAt ?? now,
    updatedAt: now,
  } as Food;
  await db.foods.put(food);
  return food;
}

export async function deleteFood(id: string) {
  // Diary entries keep their own nutrition snapshot, so history is unaffected.
  await db.foods.delete(id);
}

export async function toggleFoodFavourite(f: Food) {
  await db.foods.update(f.id, { favourite: f.favourite ? 0 : 1 });
}

/** Look up a cached product by barcode, tolerating UPC-A vs EAN-13 (leading zero) forms. */
export async function findFoodByBarcode(code: string): Promise<Food | undefined> {
  const variants = new Set([code, code.replace(/^0+/, ''), code.padStart(13, '0'), code.padStart(12, '0')]);
  for (const v of variants) {
    if (!v) continue;
    const f = await db.foods.where('barcode').equals(v).first();
    if (f) return f;
  }
  return undefined;
}

async function markFoodUsed(id?: string) {
  if (!id) return;
  const f = await db.foods.get(id);
  if (f) await db.foods.update(id, { useCount: (f.useCount ?? 0) + 1, lastUsedAt: Date.now() });
}

async function markRecipeUsed(id?: string) {
  if (!id) return;
  const r = await db.recipes.get(id);
  if (r) await db.recipes.update(id, { useCount: (r.useCount ?? 0) + 1, lastUsedAt: Date.now() });
}

// ---------- Diary ----------

export interface NewEntry {
  date: string;
  meal: string;
  name: string;
  brand?: string;
  foodId?: string;
  recipeId?: string;
  barcode?: string;
  quantity: number;
  unit: PortionUnit;
  snapshot: NutritionSnapshot;
}

export async function addDiaryEntry(e: NewEntry): Promise<DiaryEntry> {
  const now = Date.now();
  const entry: DiaryEntry = {
    ...e, id: uid(), nutrients: portionNutrients(e.snapshot, e.quantity, e.unit), createdAt: now, updatedAt: now,
  };
  await db.transaction('rw', db.diary, db.foods, db.recipes, async () => {
    await db.diary.add(entry);
    await markFoodUsed(e.foodId);
    await markRecipeUsed(e.recipeId);
  });
  return entry;
}

export function entryFromFood(food: Food, quantity: number, unit: PortionUnit, date: string, meal: string): NewEntry {
  return {
    date, meal, name: food.name, brand: food.brand, foodId: food.id, barcode: food.barcode,
    quantity, unit, snapshot: snapshotFromFood(food),
  };
}

export async function updateDiaryEntry(id: string, patch: Partial<Pick<DiaryEntry, 'quantity' | 'unit' | 'meal' | 'date' | 'name' | 'snapshot'>>) {
  const e = await db.diary.get(id);
  if (!e) return;
  const next = { ...e, ...patch };
  next.nutrients = portionNutrients(next.snapshot, next.quantity, next.unit);
  next.updatedAt = Date.now();
  await db.diary.put(next);
}

export async function deleteDiaryEntry(id: string) {
  await db.diary.delete(id);
}

export async function duplicateDiaryEntry(e: DiaryEntry, date: string, meal: string) {
  const now = Date.now();
  await db.diary.add({ ...e, id: uid(), date, meal, createdAt: now, updatedAt: now });
}

/** Copy every entry from one date/meal to another. Returns the number copied. */
export async function copyMeal(fromDate: string, fromMeal: string, toDate: string, toMeal: string) {
  const items = await db.diary.where('[date+meal]').equals([fromDate, fromMeal]).sortBy('createdAt');
  const now = Date.now();
  await db.diary.bulkAdd(items.map((e, i) => ({ ...e, id: uid(), date: toDate, meal: toMeal, createdAt: now + i, updatedAt: now + i })));
  return items.length;
}

// ---------- Recipes / saved meals ----------

export interface IngredientDraft {
  foodId?: string;
  name: string;
  brand?: string;
  quantity: number;
  unit: PortionUnit;
  snapshot: NutritionSnapshot;
}

export async function saveRecipe(recipe: Partial<Recipe> & Pick<Recipe, 'name' | 'kind' | 'portions'>, ingredients: IngredientDraft[]) {
  const now = Date.now();
  const id = recipe.id ?? uid();
  const prev = recipe.id ? await db.recipes.get(recipe.id) : undefined;
  const rec: Recipe = {
    favourite: 0, useCount: 0, ...prev, ...recipe, id, createdAt: prev?.createdAt ?? now, updatedAt: now,
  } as Recipe;
  const rows: MealIngredient[] = ingredients.map((g, i) => ({
    ...g, id: uid(), recipeId: id, order: i, nutrients: portionNutrients(g.snapshot, g.quantity, g.unit),
  }));
  await db.transaction('rw', db.recipes, db.ingredients, async () => {
    await db.recipes.put(rec);
    await db.ingredients.where('recipeId').equals(id).delete();
    await db.ingredients.bulkAdd(rows);
  });
  return rec;
}

export async function deleteRecipe(id: string) {
  await db.transaction('rw', db.recipes, db.ingredients, async () => {
    await db.ingredients.where('recipeId').equals(id).delete();
    await db.recipes.delete(id);
  });
}

export async function duplicateRecipe(id: string) {
  const r = await db.recipes.get(id);
  if (!r) return;
  const ings = await db.ingredients.where('recipeId').equals(id).sortBy('order');
  return saveRecipe({ ...r, id: undefined, name: `${r.name} (copy)`, favourite: 0, useCount: 0, lastUsedAt: undefined }, ings);
}

export async function recipePerPortion(id: string): Promise<{ recipe: Recipe; perPortion: Nutrients; ingredients: MealIngredient[] } | undefined> {
  const recipe = await db.recipes.get(id);
  if (!recipe) return;
  const ingredients = await db.ingredients.where('recipeId').equals(id).sortBy('order');
  const { perPortion } = recipeNutrition(ingredients.map((i) => i.nutrients), recipe.portions);
  return { recipe, perPortion, ingredients };
}

export async function addRecipeToDiary(recipeId: string, portions: number, date: string, meal: string) {
  const data = await recipePerPortion(recipeId);
  if (!data) throw new Error('Recipe not found');
  return addDiaryEntry({
    date, meal, name: data.recipe.name, recipeId, quantity: portions, unit: 'portion',
    snapshot: { kind: 'perPortion', perPortion: data.perPortion, portionLabel: data.recipe.kind === 'meal' ? 'meal' : 'portion' },
  });
}

/** Turn a diary meal into a saved meal. */
export async function saveMealFromDiary(date: string, meal: string, name: string) {
  const items = await db.diary.where('[date+meal]').equals([date, meal]).sortBy('createdAt');
  if (!items.length) throw new Error('This meal has no entries');
  return saveRecipe({ name, kind: 'meal', portions: 1 }, items.map((e) => ({
    foodId: e.foodId, name: e.name, brand: e.brand, quantity: e.quantity, unit: e.unit, snapshot: e.snapshot,
  })));
}

// ---------- Exercise, weight, measurements, water ----------

export async function saveExercise(e: Omit<ExerciseEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) {
  const now = Date.now();
  const prev = e.id ? await db.exercise.get(e.id) : undefined;
  await db.exercise.put({ ...e, id: e.id ?? uid(), createdAt: prev?.createdAt ?? now, updatedAt: now });
}

/** One weight per day: recording again on the same date replaces that day's value. */
export async function saveWeight(date: string, weightKg: number, note?: string) {
  const existing = await db.weights.where('date').equals(date).first();
  await db.weights.put({ id: existing?.id ?? uid(), date, weightKg, note, createdAt: existing?.createdAt ?? Date.now() });
}

export async function saveMeasurement(m: Omit<BodyMeasurement, 'id' | 'createdAt'>) {
  const existing = await db.measurements.where('date').equals(m.date).first();
  await db.measurements.put({ ...existing, ...m, id: existing?.id ?? uid(), createdAt: existing?.createdAt ?? Date.now() });
}

export async function addWater(date: string, ml: number): Promise<WaterEntry> {
  const e: WaterEntry = { id: uid(), date, ml, createdAt: Date.now() };
  await db.water.add(e);
  return e;
}

export async function addGroupLog(date: string, groupId: string, amount: number) {
  await db.groupLogs.add({ id: uid(), date, groupId, amount, createdAt: Date.now() });
}

/** Remove the most recent log for a group on a date (the "−" button). */
export async function removeLastGroupLog(date: string, groupId: string) {
  const logs = await db.groupLogs.where('[date+groupId]').equals([date, groupId]).sortBy('createdAt');
  const last = logs[logs.length - 1];
  if (last) await db.groupLogs.delete(last.id);
}

export async function clearAllData() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}
