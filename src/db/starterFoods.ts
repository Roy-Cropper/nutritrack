import type { Basis, Food, Nutrients } from '../types';

// A small starter set of generic (unbranded) foods with TYPICAL example values per 100 g / 100 ml.
// They are approximate averages for convenience only: always prefer the label on the actual product.
// Carbohydrate figures follow UK/EU labelling (fibre listed separately). null = not known.

type Row = [
  name: string, basis: Basis,
  kcal: number, protein: number, carbs: number, fat: number,
  satFat: number | null, fibre: number | null, sugar: number | null, salt: number | null,
  serving?: [size: number, label: string],
];

const ROWS: Row[] = [
  ['Chicken breast, raw, skinless', 'g', 106, 24, 0, 1.1, 0.3, 0, 0, 0.15],
  ['Chicken breast, cooked, skinless', 'g', 165, 31, 0, 3.6, 1.0, 0, 0, 0.19],
  ['Salmon fillet, raw', 'g', 208, 20, 0, 13.4, 3.1, 0, 0, 0.15, [120, '1 fillet (120 g)']],
  ['Tuna, canned in spring water, drained', 'g', 109, 25, 0, 1.0, 0.3, 0, 0, 0.8],
  ['Prawns, cooked', 'g', 99, 24, 0.2, 0.3, 0.1, 0, 0, 0.9],
  ['Beef mince, 5% fat, raw', 'g', 125, 21, 0, 5.0, 2.2, 0, 0, 0.18],
  ['Back bacon rasher, grilled', 'g', 287, 23, 0.1, 21.6, 8.0, 0, 0.1, 4.0, [25, '1 rasher (25 g)']],
  ['Ham, sliced', 'g', 107, 18, 1.4, 3.3, 1.1, 0, 1.0, 2.2, [15, '1 slice (15 g)']],
  ['Egg, whole', 'g', 143, 12.6, 0.7, 9.5, 3.1, 0, 0.4, 0.36, [50, '1 large egg (50 g)']],
  ['Tofu, firm', 'g', 144, 17.3, 2.8, 8.7, 1.3, 2.3, 0.6, 0],
  ['Milk, semi-skimmed', 'ml', 47, 3.5, 4.8, 1.7, 1.1, 0, 4.8, 0.1, [200, '1 glass (200 ml)']],
  ['Milk, skimmed', 'ml', 35, 3.5, 5.0, 0.1, 0.1, 0, 5.0, 0.1, [200, '1 glass (200 ml)']],
  ['Greek-style yogurt, 0% fat', 'g', 57, 10, 3.6, 0.2, 0.1, 0, 3.6, 0.1, [150, '1 pot (150 g)']],
  ['Cottage cheese', 'g', 98, 11, 3.4, 4.3, 1.7, 0, 2.7, 0.9],
  ['Cheddar cheese', 'g', 416, 25, 0.1, 34.9, 21.7, 0, 0.1, 1.8, [30, '1 portion (30 g)']],
  ['Mozzarella', 'g', 254, 18.5, 1.0, 20, 13.2, 0, 1.0, 0.5],
  ['Butter', 'g', 717, 0.9, 0.1, 81, 51, 0, 0.1, 1.6, [10, '1 portion (10 g)']],
  ['Olive oil', 'g', 884, 0, 0, 100, 14, 0, 0, 0, [14, '1 tbsp (14 g)']],
  ['Porridge oats', 'g', 375, 11, 60, 8.0, 1.5, 9.0, 1.0, 0, [40, '1 bowl (40 g dry)']],
  ['Cornflakes', 'g', 378, 7.0, 84, 0.9, 0.2, 3.0, 8.0, 1.1, [30, '1 bowl (30 g)']],
  ['White bread', 'g', 240, 8.5, 46, 1.9, 0.4, 2.5, 3.5, 1.0, [40, '1 medium slice (40 g)']],
  ['Wholemeal bread', 'g', 230, 10, 40, 2.5, 0.5, 6.5, 3.0, 0.9, [40, '1 medium slice (40 g)']],
  ['White rice, cooked', 'g', 130, 2.7, 28, 0.3, 0.1, 0.4, 0.1, 0],
  ['Brown rice, cooked', 'g', 123, 2.7, 25.6, 1.0, 0.2, 1.6, 0.2, 0],
  ['Pasta, dried (uncooked)', 'g', 360, 12.5, 72, 1.5, 0.3, 3.0, 3.5, 0, [75, '1 portion (75 g dry)']],
  ['Pasta, cooked', 'g', 158, 5.8, 31, 0.9, 0.2, 1.8, 0.6, 0],
  ['Quinoa, cooked', 'g', 120, 4.4, 18.6, 1.9, 0.2, 2.8, 0.9, 0],
  ['Potatoes, boiled', 'g', 86, 1.7, 20, 0.1, 0, 1.8, 0.9, 0],
  ['Sweet potato, baked', 'g', 90, 2.0, 20.7, 0.2, 0.1, 3.3, 6.5, 0.1],
  ['Baked beans in tomato sauce', 'g', 80, 4.8, 12.5, 0.4, 0.1, 3.8, 4.7, 0.6, [200, '½ can (200 g)']],
  ['Lentils, boiled', 'g', 116, 9.0, 12, 0.4, 0.1, 7.9, 1.8, 0],
  ['Chickpeas, canned, drained', 'g', 120, 7.0, 14, 2.5, 0.3, 5.0, 0.5, 0.5],
  ['Hummus', 'g', 166, 7.9, 14.3, 9.6, 1.4, 6.0, 0.3, 0.9, [30, '1 tbsp heaped (30 g)']],
  ['Banana', 'g', 89, 1.1, 22.8, 0.3, 0.1, 2.6, 12.2, 0, [118, '1 medium, peeled (118 g)']],
  ['Apple', 'g', 52, 0.3, 13.8, 0.2, 0, 2.4, 10.4, 0, [182, '1 medium (182 g)']],
  ['Orange', 'g', 47, 0.9, 11.8, 0.1, 0, 2.4, 9.4, 0, [130, '1 medium (130 g)']],
  ['Strawberries', 'g', 32, 0.7, 7.7, 0.3, 0, 2.0, 4.9, 0, [80, '1 portion (80 g)']],
  ['Blueberries', 'g', 57, 0.7, 14.5, 0.3, 0, 2.4, 10, 0, [80, '1 portion (80 g)']],
  ['Broccoli', 'g', 34, 2.8, 4.0, 0.4, 0.1, 2.6, 1.7, 0, [80, '1 portion (80 g)']],
  ['Carrots', 'g', 41, 0.9, 7.0, 0.2, 0, 2.8, 4.7, 0.2, [80, '1 portion (80 g)']],
  ['Peas, frozen', 'g', 81, 5.4, 9.0, 0.4, 0.1, 5.1, 5.7, 0, [80, '1 portion (80 g)']],
  ['Spinach', 'g', 23, 2.9, 1.4, 0.4, 0.1, 2.2, 0.4, 0.2],
  ['Tomato', 'g', 18, 0.9, 3.0, 0.2, 0, 1.2, 2.6, 0, [85, '1 medium (85 g)']],
  ['Mixed salad leaves', 'g', 15, 1.2, 1.7, 0.3, 0, 1.5, 1.5, 0, [40, '1 bowl (40 g)']],
  ['Avocado', 'g', 160, 2.0, 1.9, 14.7, 2.1, 6.7, 0.7, 0, [70, '½ avocado (70 g)']],
  ['Almonds', 'g', 579, 21, 9.9, 50, 3.8, 12.5, 4.4, 0, [30, '1 handful (30 g)']],
  ['Peanut butter, smooth', 'g', 588, 25, 20, 50, 10, 6.0, 9.0, 0.9, [15, '1 tbsp (15 g)']],
  ['Dark chocolate, 70%', 'g', 600, 7.8, 36, 43, 24, 11, 24, 0, [20, '2 squares (20 g)']],
  ['Orange juice', 'ml', 45, 0.7, 10.4, 0.2, 0, 0.2, 8.4, 0, [150, '1 glass (150 ml)']],
  ['Cola, regular', 'ml', 42, 0, 10.6, 0, 0, 0, 10.6, 0, [330, '1 can (330 ml)']],
  ['Cola, diet / zero', 'ml', 1, 0, 0, 0, 0, 0, 0, 0.02, [330, '1 can (330 ml)']],
  ['Lager, standard strength', 'ml', 43, 0.5, 3.6, 0, 0, 0, null, null, [568, '1 pint (568 ml)']],
  ['Red wine', 'ml', 85, 0.1, 2.6, 0, 0, 0, 0.6, 0, [175, '1 medium glass (175 ml)']],
];

export const STARTER_FOODS: Omit<Food, 'createdAt' | 'updatedAt'>[] = ROWS.map((r, i) => {
  const [name, basis, kcal, protein, carbs, fat, satFat, fibre, sugar, salt, serving] = r;
  const per100: Nutrients = { kcal, protein, carbs, fat, satFat, fibre, sugar, salt };
  return {
    id: `starter-${String(i + 1).padStart(3, '0')}`,
    name,
    basis,
    per100,
    servingSize: serving?.[0],
    servingLabel: serving?.[1],
    source: 'starter',
    edited: false,
    notes: 'Typical example values. Check the product packaging for exact figures.',
    favourite: 0,
    useCount: 0,
  };
});
