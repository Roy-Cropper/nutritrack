// Weekly report calculations (pure).
import { sumNutrients, average, round } from './calc';
import { weekDates, formatShort } from './dates';
import { targetsForDate } from '../db/repo';
import type { DiaryEntry, ExerciseEntry, NutritionTargets, WaterEntry, WeightEntry } from '../types';

export interface DayReport {
  date: string;
  logged: boolean;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  kcalTarget: number | null;
  withinKcal: boolean | null;
  waterMl: number;
  waterTarget: number | null;
  waterMet: boolean;
  exerciseMin: number;
  exerciseSessions: number;
}

export interface WeekReport {
  start: string;
  end: string;
  days: DayReport[];
  loggedDays: number;
  avg: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null };
  targets: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null };
  daysWithinKcal: number;
  exerciseSessions: number;
  exerciseMinutes: number;
  exerciseDays: number;
  exerciseKcal: number;
  waterDaysMet: number;
  waterDaysLogged: number;
  weightStart: number | null;
  weightEnd: number | null;
  weightChangeKg: number | null;
  observations: string[];
}

export interface WeekInput {
  start: string;
  diary: DiaryEntry[];
  exercise: ExerciseEntry[];
  water: WaterEntry[];
  /** All weights, any order. */
  weights: WeightEntry[];
  targets: NutritionTargets[];
  weightUnit?: 'kg' | 'lb';
}

export function buildWeekReport(input: WeekInput): WeekReport {
  const dates = weekDates(input.start);
  const end = dates[6];

  const days: DayReport[] = dates.map((date) => {
    const entries = input.diary.filter((e) => e.date === date);
    const tot = sumNutrients(entries.map((e) => e.nutrients)).values;
    const t = targetsForDate(input.targets, date);
    const kcalTarget = t?.kcal && t.kcal > 0 ? t.kcal : null;
    const waterMl = input.water.filter((w) => w.date === date).reduce((s, w) => s + w.ml, 0);
    const waterTarget = t?.waterMl && t.waterMl > 0 ? t.waterMl : null;
    const ex = input.exercise.filter((x) => x.date === date);
    const logged = entries.length > 0;
    return {
      date, logged, kcal: tot.kcal, protein: tot.protein, carbs: tot.carbs, fat: tot.fat,
      kcalTarget, withinKcal: logged && kcalTarget != null ? tot.kcal <= kcalTarget : null,
      waterMl, waterTarget, waterMet: waterTarget != null && waterMl >= waterTarget,
      exerciseMin: ex.reduce((s, x) => s + (x.durationMin || 0), 0), exerciseSessions: ex.length,
    };
  });

  const logged = days.filter((d) => d.logged);
  const avg = {
    kcal: average(logged.map((d) => d.kcal)),
    protein: average(logged.map((d) => d.protein)),
    carbs: average(logged.map((d) => d.carbs)),
    fat: average(logged.map((d) => d.fat)),
  };
  const tEnd = targetsForDate(input.targets, end);
  const targets = {
    kcal: tEnd?.kcal || null, protein: tEnd?.protein || null, carbs: tEnd?.carbs || null, fat: tEnd?.fat || null,
  };

  const weekEx = input.exercise.filter((x) => x.date >= input.start && x.date <= end);
  const sortedW = [...input.weights].sort((a, b) => a.date.localeCompare(b.date));
  const before = sortedW.filter((w) => w.date < input.start).pop();
  const inWeek = sortedW.filter((w) => w.date >= input.start && w.date <= end);
  const startW = before ?? inWeek[0];
  const endW = inWeek[inWeek.length - 1];
  const weightChangeKg = startW && endW && startW !== endW ? endW.weightKg - startW.weightKg : null;

  const report: WeekReport = {
    start: input.start, end, days, loggedDays: logged.length, avg, targets,
    daysWithinKcal: days.filter((d) => d.withinKcal === true).length,
    exerciseSessions: weekEx.length,
    exerciseMinutes: weekEx.reduce((s, x) => s + (x.durationMin || 0), 0),
    exerciseDays: new Set(weekEx.map((x) => x.date)).size,
    exerciseKcal: weekEx.reduce((s, x) => s + (x.kcal || 0), 0),
    waterDaysMet: days.filter((d) => d.waterMet).length,
    waterDaysLogged: days.filter((d) => d.waterMl > 0).length,
    weightStart: startW?.weightKg ?? null,
    weightEnd: endW?.weightKg ?? null,
    weightChangeKg,
    observations: [],
  };
  report.observations = observations(report, input.weightUnit ?? 'kg');
  return report;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Neutral, factual observations. No judgement and no advice to restrict further. */
export function observations(r: WeekReport, unit: 'kg' | 'lb'): string[] {
  const out: string[] = [];
  if (r.loggedDays === 0) {
    out.push(`No food was logged between ${formatShort(r.start)} and ${formatShort(r.end)}.`);
  } else {
    out.push(`You logged food on ${plural(r.loggedDays, 'day')} this week.`);
    if (r.avg.kcal != null && r.targets.kcal)
      out.push(`You averaged ${Math.round(r.avg.kcal)} kcal a day against your ${Math.round(r.targets.kcal)} kcal allowance.`);
    if (r.avg.protein != null && r.targets.protein)
      out.push(`You averaged ${Math.round(r.avg.protein)}g of protein this week against your ${Math.round(r.targets.protein)}g target.`);
    if (r.targets.kcal)
      out.push(`${plural(r.daysWithinKcal, 'logged day')} ${r.daysWithinKcal === 1 ? 'was' : 'were'} within your calorie allowance.`);
  }
  if (r.exerciseDays > 0)
    out.push(`You logged exercise on ${plural(r.exerciseDays, 'day')} this week (${plural(r.exerciseSessions, 'session')}, ${r.exerciseMinutes} minutes in total).`);
  else out.push('No exercise was logged this week.');
  if (r.waterDaysLogged > 0)
    out.push(`You reached your water target on ${plural(r.waterDaysMet, 'day')} out of 7.`);
  if (r.weightChangeKg != null) {
    const v = unit === 'kg' ? r.weightChangeKg : r.weightChangeKg / 0.45359237;
    const abs = round(Math.abs(v), 1);
    out.push(abs < 0.05
      ? 'Your recorded weight was steady this week.'
      : `Your recorded weight ${v < 0 ? 'went down' : 'went up'} by ${abs} ${unit} this week. Day-to-day changes are normal, and the longer-term trend matters most.`);
  }
  return out;
}
