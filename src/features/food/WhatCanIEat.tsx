import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Sparkles, AlertTriangle, Heart } from 'lucide-react';
import { Sheet, useUI } from '../../ui/UIContext';
import { Empty, Notice, Spinner } from '../../ui/components';
import { db } from '../../db/db';
import * as repo from '../../db/repo';
import { recipeNutrition, round } from '../../lib/calc';
import { candidateFromFood, suggest, type Candidate, type Suggestion } from '../../lib/suggest';
import { useDay, useP, useTargets } from '../../hooks';
import { formatDayLabel } from '../../lib/dates';
import { MealChips, guessMeal } from './common';

/** Suggests combinations of saved foods/recipes that fit what's left of today's allowance. All local. */
export function WhatCanIEat({ date }: { date: string }) {
  const ui = useUI();
  const profile = useP();
  const targets = useTargets(date);
  const day = useDay(date);
  const [meal, setMeal] = useState(guessMeal(profile.meals));
  const [onlyFav, setOnlyFav] = useState(false);
  const [size, setSize] = useState<'auto' | 'snack' | 'meal' | 'all'>('auto');

  const candidates = useLiveQuery(async () => {
    const [foods, recipes, ings] = await Promise.all([db.foods.toArray(), db.recipes.toArray(), db.ingredients.toArray()]);
    const out: Candidate[] = foods.map(candidateFromFood).filter((c): c is Candidate => !!c);
    for (const r of recipes) {
      const { perPortion } = recipeNutrition(ings.filter((i) => i.recipeId === r.id).map((i) => i.nutrients), r.portions);
      if (perPortion.kcal == null) continue;
      out.push({
        key: `r:${r.id}`, name: r.name, kind: 'recipe', recipeId: r.id, favourite: !!r.favourite, useCount: (r.useCount ?? 0) + 2,
        snapshot: { kind: 'perPortion', perPortion, portionLabel: r.kind === 'meal' ? 'meal' : 'portion' },
      });
    }
    return out;
  }, [], null as Candidate[] | null);

  const remaining = targets ? {
    kcal: targets.kcal - day.totals.values.kcal,
    protein: targets.protein > 0 ? targets.protein - day.totals.values.protein : undefined,
    carbs: targets.carbs > 0 ? targets.carbs - day.totals.values.carbs : undefined,
    fat: targets.fat > 0 ? targets.fat - day.totals.values.fat : undefined,
  } : null;

  // How much of what's left this suggestion should use. Large allowances default to a meal-sized portion.
  const rk = remaining?.kcal ?? 0;
  const effSize = size === 'auto' ? (rk > 750 ? 'meal' : 'all') : size;
  const budget = effSize === 'snack' ? Math.min(rk, 250) : effSize === 'meal' ? Math.min(rk, 600) : rk;

  const results: Suggestion[] = useMemo(() => {
    if (!candidates || !remaining || day.loading) return [];
    const pool = onlyFav ? candidates.filter((c) => c.favourite) : candidates;
    return suggest(pool, remaining, 6, budget);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, remaining?.kcal, remaining?.protein, remaining?.carbs, remaining?.fat, onlyFav, day.loading, size]);

  const addAll = async (s: Suggestion) => {
    for (const it of s.items) {
      const c = it.candidate;
      await repo.addDiaryEntry({
        date, meal, name: c.name, brand: c.brand, foodId: c.foodId, recipeId: c.recipeId, quantity: it.quantity, unit: it.unit, snapshot: c.snapshot,
      });
    }
    ui.toast(`Added ${s.items.length} item${s.items.length > 1 ? 's' : ''} to diary`);
    ui.closeAll();
  };

  const r = remaining;
  const pos = (v?: number) => (v == null ? '—' : `${Math.max(0, Math.round(v))}`);

  return (
    <Sheet title="What can I eat?" full>
      <div className="stack">
        {!targets || !r ? <Notice kind="warn">Set your targets in Settings first.</Notice> : (
          <>
            <div className="card tight">
              <div className="label" style={{ marginBottom: 8 }}>Remaining for {formatDayLabel(date).toLowerCase()}</div>
              <div className="grid-3" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                <div><div className="bold num" style={{ color: 'var(--kcal)' }}>{pos(r.kcal)}</div><div className="tiny faint">kcal</div></div>
                <div><div className="bold num" style={{ color: 'var(--protein)' }}>{pos(r.protein)}g</div><div className="tiny faint">protein</div></div>
                <div><div className="bold num" style={{ color: 'var(--carbs)' }}>{pos(r.carbs)}g</div><div className="tiny faint">carbs</div></div>
                <div><div className="bold num" style={{ color: 'var(--fat)' }}>{pos(r.fat)}g</div><div className="tiny faint">fat</div></div>
              </div>
            </div>
            <div>
              <div className="label" style={{ marginBottom: 8 }}>Suggest</div>
              <div className="chips">
                {([['snack', 'A snack (~250 kcal)'], ['meal', 'A meal (~600 kcal)'], ['all', `All remaining (${Math.max(0, Math.round(rk))})`]] as const).map(([v, l]) => (
                  <button key={v} className={`chip ${effSize === v ? 'active' : ''}`} onClick={() => setSize(v)}>{l}</button>
                ))}
              </div>
            </div>
            <div className="row between wrap">
              <MealChips meals={profile.meals} value={meal} onChange={setMeal} />
              <button className={`chip ${onlyFav ? 'active' : ''}`} onClick={() => setOnlyFav(!onlyFav)}><Heart size={14} style={{ verticalAlign: -2 }} /> Favourites only</button>
            </div>
            {candidates === null || day.loading ? <div className="center"><Spinner /></div>
              : r.kcal <= 20 ? <Empty icon={<Sparkles />} title="You've reached your calorie allowance for today" text="There's nothing to suggest without going over your allowance." />
              : results.length === 0 ? <Empty icon={<Sparkles />} title="No suggestions found" text={onlyFav ? 'Try including all foods, or add more favourites.' : 'Add more foods or recipes to your database to get suggestions.'} />
              : results.map((s, i) => (
                <div key={i} className="suggest-card">
                  <div className="col" style={{ gap: 6 }}>
                    {s.items.map((it, j) => (
                      <div key={j} className="row between">
                        <div className="grow"><div className="title ellipsis" style={{ fontWeight: 650 }}>{it.candidate.name}</div><div className="tiny faint">{it.label}</div></div>
                        <div className="num small">{Math.round(it.nutrients.kcal ?? 0)} kcal</div>
                      </div>
                    ))}
                  </div>
                  <div className="divider" style={{ margin: '10px 0' }} />
                  <div className="row between wrap">
                    <div className="small num">
                      <b>{Math.round(s.totals.kcal)} kcal</b>
                      <span className="muted"> · P {round(s.totals.protein, 0)}g · C {round(s.totals.carbs, 0)}g · F {round(s.totals.fat, 0)}g</span>
                    </div>
                    <button className="btn primary sm" onClick={() => addAll(s)}><Plus size={16} /> Add</button>
                  </div>
                  {s.exceeds.length > 0 && (
                    <div className="notice warn" style={{ marginTop: 10 }}>
                      <AlertTriangle size={16} />
                      <div>This option goes over a limit: {s.exceeds.join('; ')}.</div>
                    </div>
                  )}
                </div>
              ))}
            <p className="tiny faint center">Suggestions are worked out on this device from your own foods and recipes. Values are estimates.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
