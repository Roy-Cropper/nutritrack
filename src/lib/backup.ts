// JSON backup/restore and CSV export.
import { db, ALL_TABLES, SCHEMA_VERSION, type TableName } from '../db/db';
import { isISODate } from './dates';
import { NUTRIENT_KEYS, type DiaryEntry, type ExerciseEntry, type WeightEntry, type MealCategory } from '../types';
import { fmtNutrient, kgToLb, round } from './calc';

export const BACKUP_APP_ID = 'nutritrack';

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  schemaVersion: number;
  exportedAt: string;
  tables: Partial<Record<TableName, unknown[]>>;
}

export async function exportAll(): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  await db.transaction('r', db.tables, async () => {
    for (const t of ALL_TABLES) tables[t] = await db.table(t).toArray();
  });
  return { app: BACKUP_APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), tables };
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  counts: Partial<Record<TableName, number>>;
  data?: BackupFile;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const rowChecks: Partial<Record<TableName, (r: Record<string, unknown>) => string | null>> = {
  foods: (r) => (typeof r.name !== 'string' ? 'food without a name' : !isObj(r.per100) ? 'food without nutrition values' : null),
  diary: (r) => (!isISODate(r.date) ? 'diary entry with invalid date' : !isObj(r.nutrients) || !isObj(r.snapshot) ? 'diary entry without nutrition' : typeof r.quantity !== 'number' ? 'diary entry without quantity' : null),
  targets: (r) => (!isISODate(r.effectiveFrom) ? 'targets with invalid date' : typeof r.kcal !== 'number' ? 'targets without calories' : null),
  weights: (r) => (!isISODate(r.date) || typeof r.weightKg !== 'number' ? 'invalid weight entry' : null),
  exercise: (r) => (!isISODate(r.date) || typeof r.durationMin !== 'number' ? 'invalid exercise entry' : null),
  water: (r) => (!isISODate(r.date) || typeof r.ml !== 'number' ? 'invalid water entry' : null),
  measurements: (r) => (!isISODate(r.date) ? 'invalid measurement entry' : null),
  recipes: (r) => (typeof r.name !== 'string' || typeof r.portions !== 'number' ? 'invalid recipe' : null),
  ingredients: (r) => (typeof r.recipeId !== 'string' || !isObj(r.snapshot) ? 'invalid recipe ingredient' : null),
  groupLogs: (r) => (!isISODate(r.date) || typeof r.groupId !== 'string' ? 'invalid food-group log' : null),
  profile: (r) => (r.id !== 'profile' ? 'invalid profile' : null),
};

export function validateBackup(raw: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const counts: ValidationResult['counts'] = {};
  if (!isObj(raw)) return { ok: false, errors: ['File is not a JSON object.'], warnings, counts };
  if (raw.app !== BACKUP_APP_ID) errors.push('This does not look like a NutriTrack backup file.');
  if (typeof raw.schemaVersion !== 'number') errors.push('Backup is missing its schema version.');
  else if (raw.schemaVersion > SCHEMA_VERSION) errors.push('Backup was made by a newer version of NutriTrack. Update the app first.');
  if (!isObj(raw.tables)) errors.push('Backup has no data tables.');
  if (errors.length) return { ok: false, errors, warnings, counts };

  const tables = raw.tables as Record<string, unknown>;
  for (const key of Object.keys(tables)) {
    if (!(ALL_TABLES as readonly string[]).includes(key)) { warnings.push(`Ignoring unknown section "${key}".`); continue; }
    const rows = tables[key];
    if (!Array.isArray(rows)) { errors.push(`Section "${key}" is not a list.`); continue; }
    const check = rowChecks[key as TableName];
    let bad = 0;
    const ids = new Set<string>();
    rows.forEach((r, i) => {
      if (!isObj(r) || typeof r.id !== 'string') { bad++; if (bad <= 3) errors.push(`${key} row ${i + 1}: missing id.`); return; }
      if (ids.has(r.id)) { bad++; if (bad <= 3) errors.push(`${key} row ${i + 1}: duplicate id.`); return; }
      ids.add(r.id);
      const msg = check?.(r);
      if (msg) { bad++; if (bad <= 3) errors.push(`${key} row ${i + 1}: ${msg}.`); }
    });
    if (bad > 3) errors.push(`${key}: ${bad - 3} more invalid rows.`);
    counts[key as TableName] = rows.length;
  }
  const ok = errors.length === 0;
  return { ok, errors, warnings, counts, data: ok ? (raw as unknown as BackupFile) : undefined };
}

/**
 * replace: wipe everything then load the backup.
 * merge: add only records whose id does not already exist (existing data is never overwritten).
 */
export async function importBackup(data: BackupFile, mode: 'replace' | 'merge'): Promise<{ added: number; skipped: number }> {
  let added = 0, skipped = 0;
  await db.transaction('rw', db.tables, async () => {
    if (mode === 'replace') await Promise.all(db.tables.map((t) => t.clear()));
    for (const name of ALL_TABLES) {
      const rows = (data.tables[name] ?? []) as { id: string }[];
      if (!rows.length) continue;
      const table = db.table(name);
      if (mode === 'replace') { await table.bulkPut(rows); added += rows.length; continue; }
      const existing = new Set((await table.bulkGet(rows.map((r) => r.id))).filter(Boolean).map((r) => (r as { id: string }).id));
      let fresh = rows.filter((r) => !existing.has(r.id));
      // Unique-by-date tables: don't clash with a day that already has a record.
      if (name === 'weights' || name === 'measurements') {
        const dates = new Set((await table.toArray()).map((r: { date: string }) => r.date));
        fresh = fresh.filter((r) => !dates.has((r as unknown as { date: string }).date));
      }
      await table.bulkAdd(fresh);
      added += fresh.length;
      skipped += rows.length - fresh.length;
    }
  });
  return { added, skipped };
}

// ---------- CSV ----------

export function csvEscape(v: unknown): string {
  if (v == null) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n';
}

export function diaryCSV(entries: DiaryEntry[], meals: MealCategory[]): string {
  const mealName = (id: string) => meals.find((m) => m.id === id)?.name ?? id;
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  return toCSV(
    ['date', 'meal', 'food', 'brand', 'quantity', 'unit', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'sat_fat_g', 'fibre_g', 'sugar_g', 'salt_g'],
    sorted.map((e) => [
      e.date, mealName(e.meal), e.name, e.brand ?? '', round(e.quantity, 2), e.unit,
      ...NUTRIENT_KEYS.map((k) => (e.nutrients[k] == null ? '' : fmtNutrient(k, e.nutrients[k]))),
    ]),
  );
}

export function weightCSV(entries: WeightEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return toCSV(['date', 'weight_kg', 'weight_lb', 'note'], sorted.map((w) => [w.date, round(w.weightKg, 2), round(kgToLb(w.weightKg), 1), w.note ?? '']));
}

export function exerciseCSV(entries: ExerciseEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return toCSV(['date', 'activity', 'description', 'duration_min', 'distance_km', 'kcal_burned', 'notes'],
    sorted.map((e) => [e.date, e.type, e.label ?? '', e.durationMin, e.distanceKm ?? '', e.kcal ?? '', e.notes ?? '']));
}

export function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
