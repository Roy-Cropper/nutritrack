import { describe, it, expect } from 'vitest';
import { parseOffProduct, isValidGtin, expandUpcE, normaliseBarcode } from '../lib/off';

describe('barcodes', () => {
  it('validates check digits', () => {
    expect(isValidGtin('3017620422003')).toBe(true); // EAN-13
    expect(isValidGtin('3017620422004')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true); // EAN-8
    expect(isValidGtin('036000291452')).toBe(true); // UPC-A
    expect(isValidGtin('123')).toBe(false);
  });
  it('expands UPC-E', () => expect(expandUpcE('04252614')).toBe('042100005264'));
  it('normalises input', () => expect(normaliseBarcode(' 3017-6204 22003 ')).toBe('3017620422003'));
});

describe('Open Food Facts parsing', () => {
  it('maps fields and keeps missing values null', () => {
    const { draft, warnings } = parseOffProduct({
      code: '3017620422003', product_name: 'Nutella', brands: 'Ferrero, Nutella', quantity: '400 g',
      serving_size: '15 g', serving_quantity: 15, image_front_small_url: 'https://images.openfoodfacts.org/x.jpg',
      nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9, 'saturated-fat_100g': 10.6, sugars_100g: 56.3, salt_100g: 0.107 },
    }, '3017620422003');
    expect(draft.name).toBe('Nutella');
    expect(draft.brand).toBe('Ferrero');
    expect(draft.basis).toBe('g');
    expect(draft.servingSize).toBe(15);
    expect(draft.per100.kcal).toBe(539);
    expect(draft.per100.fibre).toBeNull();
    expect(draft.source).toBe('off');
    expect(draft.edited).toBe(false);
    expect(warnings.some((w) => /missing/.test(w))).toBe(true);
  });
  it('converts kJ when kcal missing and says so', () => {
    const { draft, warnings } = parseOffProduct({ nutriments: { 'energy-kj_100g': 418.4 } }, '123');
    expect(draft.per100.kcal).toBeCloseTo(100);
    expect(warnings.join(' ')).toMatch(/kJ/);
  });
  it('detects liquids', () => {
    expect(parseOffProduct({ quantity: '1.5 l', nutriments: {} }, '1').draft.basis).toBe('ml');
    expect(parseOffProduct({ product_quantity_unit: 'ml', nutriments: {} }, '1').draft.basis).toBe('ml');
  });
});
