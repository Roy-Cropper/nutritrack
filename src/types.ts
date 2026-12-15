// Core domain types for NutriTrack.
// Nutrient values use `number | null`: null means "unknown / not supplied",
// which is deliberately different from a confirmed 0.

export const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'satFat', 'fibre', 'sugar', 'salt'] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number | null>;

/** Base measure a food's per-100 values refer to. */
export type Basis = 'g' | 'ml';
/** Units a quantity can be entered in. */
export type PortionUnit = 'g' | 'ml' | 'serving' | 'portion';

export type FoodSource = 'starter' | 'custom' | 'off';

export interface Food {
  id: string;
  name: string;
  brand?: string;
  barcode?: string;
  basis: Basis;
  /** Nutrients per 100 g or 100 ml. */
  per100: Nutrients;
  /** Size of one serving in the basis unit (g/ml), if known. */
  servingSize?: number;
  servingLabel?: string;
  /** Pack size as printed, e.g. "400 g". */
  packQuantity?: string;
  imageUrl?: string;
  source: FoodSource;
  /** True once the user has changed values that came from an external source. */
  edited: boolean;
  /** The values exactly as last retrieved from Open Food Facts (for comparison and refresh). */
  sourceValues?: Nutrients;
  notes?: string;
  favourite: 0 | 1;
  useCount: number;
  lastUsedAt?: number;
  retrievedAt?: number;
  createdAt: number;
  updatedAt: number;
}

/** Snapshot of how an entry's nutrition was derived, kept so history survives food edits/deletion. */
export type NutritionSnapshot =
  | { kind: 'per100'; basis: Basis; per100: Nutrients; servingSize?: number; servingLabel?: string }
  | { kind: 'perPortion'; perPortion: Nutrients; portionLabel?: string };

export interface DiaryEntry {
  id: string;
  date: string; // YYYY-MM-DD (local)
  meal: string; // MealCategory id
  name: string;
  brand?: string;
  foodId?: string;
  recipeId?: string;
  barcode?: string;
  quantity: number;
  unit: PortionUnit;
  snapshot: NutritionSnapshot;
  /** Totals for this entry at the recorded quantity (derived, stored for fast queries/export). */
  nutrients: Nutrients;
  createdAt: number;
  updatedAt: number;
}

export interface Recipe {
  id: string;
  name: string;
  /** 'meal' = saved meal (usually 1 portion), 'recipe' = cooked dish divided into portions. */
  kind: 'meal' | 'recipe';
  portions: number;
  notes?: string;
  favourite: 0 | 1;
  useCount: number;
  lastUsedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface MealIngredient {
  id: string;
  recipeId: string;
  order: number;
  foodId?: string;
  name: string;
  brand?: string;
  quantity: number;
  unit: PortionUnit;
  snapshot: NutritionSnapshot;
  nutrients: Nutrients;
}

export interface MealCategory {
  id: string;
  name: string;
}

export interface FoodGroupTarget {
  id: string;
  name: string;
  target: number;
  unit: string; // e.g. "portions"
}

export interface NutritionTargets {
  id: string;
  /** Targets apply from this date onwards until a later record supersedes them. */
  effectiveFrom: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre?: number | null;
  sugar?: number | null;
  satFat?: number | null;
  salt?: number | null;
  waterMl: number;
  groups: FoodGroupTarget[];
  createdAt: number;
}

export type WeightUnit = 'kg' | 'lb';
export type LengthUnit = 'cm' | 'in';
export type WaterUnit = 'ml' | 'l';
export type Theme = 'dark' | 'light';

export interface UserProfile {
  id: 'profile';
  name?: string;
  startWeightKg: number;
  goalWeightKg: number;
  heightCm?: number | null;
  weightUnit: WeightUnit;
  lengthUnit: LengthUnit;
  waterUnit: WaterUnit;
  theme: Theme;
  meals: MealCategory[];
  waterQuickAdd: number[]; // ml
  onboarded: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ExerciseType = 'walking' | 'running' | 'cycling' | 'swimming' | 'weights' | 'gym' | 'other';

export interface ExerciseEntry {
  id: string;
  date: string;
  type: ExerciseType;
  label?: string;
  durationMin: number;
  distanceKm?: number | null;
  kcal?: number | null;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface WeightEntry {
  id: string;
  date: string;
  weightKg: number;
  note?: string;
  createdAt: number;
}

export const MEASUREMENT_KEYS = ['waist', 'hips', 'chest', 'arms', 'thighs'] as const;
export type MeasurementKey = (typeof MEASUREMENT_KEYS)[number];

export interface BodyMeasurement {
  id: string;
  date: string;
  /** All values stored in cm. */
  waist?: number | null;
  hips?: number | null;
  chest?: number | null;
  arms?: number | null;
  thighs?: number | null;
  createdAt: number;
}

export interface WaterEntry {
  id: string;
  date: string;
  ml: number;
  createdAt: number;
}

export interface GroupLog {
  id: string;
  date: string;
  groupId: string;
  amount: number;
  createdAt: number;
}

export const emptyNutrients = (): Nutrients => ({
  kcal: null, protein: null, carbs: null, fat: null, satFat: null, fibre: null, sugar: null, salt: null,
});
