// Open Food Facts client (API v3, read-only product lookup).
// Docs: https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/
// Only the barcode is sent. No personal data leaves the device.

import type { Basis, Nutrients } from '../types';
import type { FoodDraft } from '../db/repo';

export const OFF_BASE = 'https://world.openfoodfacts.org';
const APP_NAME = 'NutriTrack';
const APP_VERSION = '1.0';

export const OFF_FIELDS = [
  'code', 'product_name', 'product_name_en', 'generic_name', 'brands', 'image_front_small_url', 'image_front_url', 'image_url',
  'quantity', 'product_quantity', 'product_quantity_unit', 'serving_size', 'serving_quantity',
  'serving_quantity_unit', 'nutrition_data_per', 'nutriments',
].join(',');

export type LookupResult =
  | { status: 'found'; draft: FoodDraft; warnings: string[] }
  | { status: 'not_found' }
  | { status: 'offline' }
  | { status: 'error'; message: string };

/** Strip non-digits and check length is a plausible retail code. */
export function normaliseBarcode(raw: string): string {
  return raw.replace(/\D/g, '');
}

/** GS1 check digit validation for EAN-8, UPC-A (12), EAN-13 and GTIN-14. */
export function isValidGtin(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** UPC-E (8 digits starting 0/1) can be expanded to UPC-A for lookup. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0], d = code.slice(1, 7), check = code[7];
  const last = d[5];
  let body: string;
  if ('012'.includes(last)) body = d.slice(0, 2) + last + '0000' + d.slice(2, 5);
  else if (last === '3') body = d.slice(0, 3) + '00000' + d.slice(3, 5);
  else if (last === '4') body = d.slice(0, 4) + '00000' + d[4];
  else body = d.slice(0, 5) + '0000' + last;
  const upca = ns + body + check;
  return isValidGtin(upca) ? upca : null;
}

const num = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  image_front_small_url?: string;
  image_front_url?: string;
  image_url?: string;
  quantity?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutrition_data_per?: string;
  nutriments?: Record<string, unknown>;
}

/** Convert an OFF product into a NutriTrack food draft. Missing values stay null, never zero. */
export function parseOffProduct(p: OffProduct, barcode: string): { draft: FoodDraft; warnings: string[] } {
  const n = p.nutriments ?? {};
  const warnings: string[] = [];

  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null) {
    const kj = num(n['energy-kj_100g']) ?? (n['energy_unit'] === 'kJ' ? num(n['energy_100g']) : null);
    if (kj != null) {
      kcal = kj / 4.184;
      warnings.push('Calories were converted from the kJ value on the label.');
    }
  }

  const per100: Nutrients = {
    kcal,
    protein: num(n['proteins_100g']),
    carbs: num(n['carbohydrates_100g']),
    fat: num(n['fat_100g']),
    satFat: num(n['saturated-fat_100g']),
    fibre: num(n['fiber_100g']),
    sugar: num(n['sugars_100g']),
    salt: num(n['salt_100g']),
  };
  const sodium = num(n['sodium_100g']);
  if (per100.salt == null && sodium != null) {
    per100.salt = sodium * 2.5;
    warnings.push('Salt was calculated from the sodium value (sodium × 2.5).');
  }

  const missing = (Object.keys(per100) as (keyof Nutrients)[]).filter((k) => per100[k] == null);
  if (missing.length) warnings.push('Some nutrition values are missing from Open Food Facts.');

  const qtyUnit = (p.product_quantity_unit || '').toLowerCase();
  const qtyText = (p.quantity || '').toLowerCase();
  const servUnit = (p.serving_quantity_unit || '').toLowerCase();
  const basis: Basis = qtyUnit === 'ml' || servUnit === 'ml' || /\d\s*(ml|cl|l)\b/.test(qtyText) ? 'ml' : 'g';

  const servingSize = num(p.serving_quantity);
  const name = (p.product_name || p.product_name_en || p.generic_name || '').trim();

  return {
    warnings,
    draft: {
      name: name || `Product ${barcode}`,
      brand: p.brands?.split(',')[0]?.trim() || undefined,
      barcode: p.code || barcode,
      basis,
      per100,
      servingSize: servingSize && servingSize > 0 ? servingSize : undefined,
      servingLabel: p.serving_size || undefined,
      packQuantity: p.quantity || undefined,
      imageUrl: p.image_front_small_url || p.image_front_url || p.image_url || undefined,
      source: 'off',
      edited: false,
      sourceValues: { ...per100 },
      retrievedAt: Date.now(),
      notes: warnings.join(' ') || undefined,
    },
  };
}

// Simple client-side rate limiter: OFF allows ~100 product reads/minute; stay well under.
const recent: number[] = [];
const LIMIT = 30;

export async function lookupBarcode(barcode: string, signal?: AbortSignal): Promise<LookupResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { status: 'offline' };
  const now = Date.now();
  while (recent.length && now - recent[0] > 60_000) recent.shift();
  if (recent.length >= LIMIT) return { status: 'error', message: 'Too many lookups in the last minute. Please wait a moment.' };
  recent.push(now);

  // Browsers do not allow setting User-Agent, so we identify the app via app_name/app_version parameters.
  const url = `${OFF_BASE}/api/v3/product/${encodeURIComponent(barcode)}?fields=${OFF_FIELDS}` +
    `&app_name=${APP_NAME}&app_version=${APP_VERSION}`;
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return navigator.onLine === false ? { status: 'offline' } : { status: 'error', message: 'Could not reach Open Food Facts. Check your connection.' };
  }
  if (res.status === 404) return { status: 'not_found' };
  if (res.status === 429) return { status: 'error', message: 'Open Food Facts is rate limiting requests. Try again shortly.' };
  if (!res.ok) return { status: 'error', message: `Open Food Facts returned an error (${res.status}).` };
  let body: { status?: string; product?: OffProduct; result?: { id?: string } };
  try { body = await res.json(); } catch { return { status: 'error', message: 'Unexpected response from Open Food Facts.' }; }
  if (!body.product || body.status === 'failure' || body.result?.id === 'product_not_found') return { status: 'not_found' };
  return { status: 'found', ...parseOffProduct(body.product, barcode) };
}

export const offProductUrl = (barcode: string) => `${OFF_BASE}/product/${barcode}`;
