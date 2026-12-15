import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext } from 'react';
import { db } from './db/db';
import { targetsForDate } from './db/repo';
import { sumNutrients, sumWater } from './lib/calc';
import type { UserProfile, NutritionTargets } from './types';

export function useProfile() {
  return useLiveQuery(async () => (await db.profile.get('profile')) ?? null, [], undefined as UserProfile | undefined | null);
}

export function useAllTargets() {
  return useLiveQuery(() => db.targets.toArray(), [], [] as NutritionTargets[]);
}

export function useTargets(date: string) {
  const all = useAllTargets();
  return targetsForDate(all, date);
}

/** Everything the dashboard/diary need for one day. Live: updates on any change. */
export function useDay(date: string) {
  const data = useLiveQuery(async () => {
    const [entries, water, exercise, groupLogs] = await Promise.all([
      db.diary.where('date').equals(date).sortBy('createdAt'),
      db.water.where('date').equals(date).sortBy('createdAt'),
      db.exercise.where('date').equals(date).toArray(),
      db.groupLogs.where('date').equals(date).toArray(),
    ]);
    return { entries, water, exercise, groupLogs };
  }, [date]);
  const entries = data?.entries ?? [];
  return {
    loading: !data,
    entries,
    water: data?.water ?? [],
    exercise: data?.exercise ?? [],
    groupLogs: data?.groupLogs ?? [],
    totals: sumNutrients(entries.map((e) => e.nutrients)),
    waterMl: sumWater(data?.water ?? []),
  };
}

// Selected date shared by dashboard and diary.
export const DateCtx = createContext<{ date: string; setDate: (d: string) => void }>({ date: '', setDate: () => {} });
export const useSelectedDate = () => useContext(DateCtx);

export const ProfileCtx = createContext<UserProfile | null>(null);
export function useP(): UserProfile {
  const p = useContext(ProfileCtx);
  if (!p) throw new Error('Profile missing');
  return p;
}

export type Tab = 'dashboard' | 'diary' | 'exercise' | 'progress' | 'settings';
export const NavCtx = createContext<(t: Tab) => void>(() => {});
export const useNav = () => useContext(NavCtx);
