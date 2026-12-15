# NutriTrack

Private, offline-first nutrition, food diary and fitness tracker. It's a React + TypeScript PWA with all data stored locally in IndexedDB.

NutriTrack supports an existing weight-loss programme. **It never calculates or changes your targets**, and exercise calories are **never** added back to your food allowance.

## Open / install

**Live app: https://roy-cropper.github.io/nutritrack/**. Open it on your phone and tap **Install app** (or **Add to Home screen**). It then works offline.

Or scan with your phone's camera:

<img src="docs/NutriTrack-QR.png" alt="QR code linking to the NutriTrack app" width="280">

## Running

```bash
npm install
npm run dev          # http://localhost:5173 (development)
npm run build        # type-check + production build into dist/
npm run preview      # serve dist/ at http://localhost:4173 (service worker active)
npm test             # unit + database tests (vitest, fake-indexeddb)
```

### Testing on a phone

The camera and service worker need a **secure context** (HTTPS or `localhost`).

- **Quick LAN test:** `npm run build && npm run preview:lan`, then open `https://<laptop-ip>:4173` on the phone and accept the self-signed certificate warning. The camera works this way. Installing as an app may not, because Chrome only installs PWAs from trusted HTTPS.
- **Proper install (recommended):** host the `dist/` folder on any static HTTPS host, such as GitHub Pages, Netlify or Cloudflare Pages. The build uses relative paths, so a sub-folder works too. Open the site in Chrome on Android and choose **Install app** / **Add to Home screen**. After the first load it works fully offline.

Data lives in the browser's storage for that site address, so each URL (LAN vs hosted) has its own separate data. Use **Settings → Export / Restore** to move data between them.

## Features

- **Dashboard:** calorie ring (allowance / consumed / remaining / %), protein, carbs, fat, fibre, sugar (plus optional sat-fat and salt limits), water, exercise, meals logged, food-group counters, date navigation and quick actions. Updates live, and exceeded targets are clearly flagged without negative values.
- **Food diary:** configurable meal categories, add/search/scan, edit quantity and unit (g / ml / servings), duplicate, delete with undo, copy a meal from another day, save a meal for reuse, meal subtotals, and a full daily nutrition summary.
- **Barcode scanning:** zxing (EAN-13, EAN-8, UPC-A, UPC-E) using the rear camera. It checks the local cache first, then Open Food Facts API v3. Unknown products lead to: scan again, type a barcode, or add the product from the packaging. Manual barcode entry is always available. The camera is requested only when the scanner opens and is released when it closes.
- **Food database:** ~50 generic starter foods (clearly marked as typical example values), custom foods, favourites, cached scanned products (available offline), and refresh from Open Food Facts that **asks before overwriting your manual corrections**.
- **Recipes & saved meals:** ingredients from the database, portions, per-portion nutrition, favourites, duplicate, and add to the diary in two taps.
- **Exercise:** walking, running, cycling, swimming, weights, gym and other, with duration, distance, calories burned and notes. Daily and weekly summaries. Kept separate from food.
- **Progress:** weight in kg or lb with a smoothed trend line, 7/30/90/all ranges, start/current/goal/change/to-go, and body measurements (waist, hips, chest, arms, thighs) with charts.
- **Weekly report:** averages, days within allowance, exercise, water consistency, weight change, and neutral observations. Previous weeks can be viewed.
- **What can I eat?** Suggests combinations from your foods and recipes that fit what's left (snack, meal-sized or all remaining). Anything that would exceed a limit is explained. It's all calculated locally.
- **Settings:** profile and units, targets (with history), water, meal categories, theme, food database, recipes, favourites, JSON backup/restore (validated, merge or replace), CSV export (diary, weight, exercise), and clear all data.

## Data rules

- Unknown nutrient values are stored as `null`, shown as **Not available**, and excluded from totals (which are marked as incomplete). They are never treated as zero.
- Diary entries store a **snapshot** of the nutrition used, so editing or deleting a food never changes history.
- Targets are stored with an `effectiveFrom` date, so past days are judged against the targets in force at the time.
- Supplied calorie values are kept even when they differ from calories calculated from macros. A warning is shown instead.
- Calculations use full-precision floats and round only for display.
- Database schema changes go through Dexie versioned migrations (`src/db/db.ts`). Never edit an existing version.

## Privacy

- All personal data stays in IndexedDB on the device. There are no accounts, server, analytics, tracking or third-party scripts.
- The **only** network requests are barcode lookups (the barcode number alone) to `world.openfoodfacts.org`, and loading product photos from `images.openfoodfacts.org`.
- The camera feed is processed on the device and never transmitted.
- You can export everything at any time, and *Clear all data* deletes it all.

Product data comes from [Open Food Facts](https://world.openfoodfacts.org) (ODbL; images CC BY-SA). It is community-maintained, so check it against the packaging.

## Project layout

```
src/
  types.ts              domain types
  db/                   Dexie schema, starter foods, repository functions
  lib/                  calc engine, dates, Open Food Facts client, reports, suggestions, backup/CSV
  ui/                   design-system components, sheet stack, toasts, confirm dialogs
  features/             Dashboard, Diary, Exercise, Progress, Settings, onboarding, food/scanner/recipes
  test/                 vitest suites
scripts/make-icons.mjs  regenerates PWA icons from scripts/icon.svg (ImageMagick)
```
