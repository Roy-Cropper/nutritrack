import Dexie, { type EntityTable } from 'dexie';
import type {
  BodyMeasurement, DiaryEntry, ExerciseEntry, Food, GroupLog, MealIngredient, NutritionTargets,
  Recipe, UserProfile, WaterEntry, WeightEntry,
} from '../types';
import { STARTER_FOODS } from './starterFoods';

export const DB_NAME = 'nutritrack';

export class NutriDB extends Dexie {
  profile!: EntityTable<UserProfile, 'id'>;
  targets!: EntityTable<NutritionTargets, 'id'>;
  foods!: EntityTable<Food, 'id'>;
  diary!: EntityTable<DiaryEntry, 'id'>;
  recipes!: EntityTable<Recipe, 'id'>;
  ingredients!: EntityTable<MealIngredient, 'id'>;
  exercise!: EntityTable<ExerciseEntry, 'id'>;
  weights!: EntityTable<WeightEntry, 'id'>;
  measurements!: EntityTable<BodyMeasurement, 'id'>;
  water!: EntityTable<WaterEntry, 'id'>;
  groupLogs!: EntityTable<GroupLog, 'id'>;

  constructor(name = DB_NAME) {
    super(name);
    // Schema history. Never edit an existing version: add a new one with an
    // .upgrade() so installed copies migrate without losing data.
    this.version(1).stores({
      profile: 'id',
      targets: 'id, effectiveFrom',
      foods: 'id, name, barcode, favourite, source, lastUsedAt, useCount',
      diary: 'id, date, [date+meal], foodId, recipeId, createdAt',
      recipes: 'id, name, favourite, lastUsedAt',
      ingredients: 'id, recipeId',
      exercise: 'id, date',
      weights: 'id, &date',
      measurements: 'id, &date',
      water: 'id, date',
      groupLogs: 'id, date, [date+groupId]',
    });

    this.on('populate', (tx) => {
      const now = Date.now();
      tx.table('foods').bulkAdd(
        STARTER_FOODS.map((f, i) => ({ ...f, createdAt: now + i, updatedAt: now + i })),
      );
    });
  }
}

export const db = new NutriDB();

export const ALL_TABLES = [
  'profile', 'targets', 'foods', 'diary', 'recipes', 'ingredients',
  'exercise', 'weights', 'measurements', 'water', 'groupLogs',
] as const;
export type TableName = (typeof ALL_TABLES)[number];
export const SCHEMA_VERSION = 1;

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
