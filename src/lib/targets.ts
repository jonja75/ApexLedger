// Pure target & status maths. No React / RN imports so it can be unit-tested with plain Node.
import type { ActivityLevel, LedgerMode, Sex } from '../types/intake.ts';

export interface BodyStats {
  sex: Sex;
  birthYear: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
}

export interface Targets {
  calorie_target: number;
  protein_target_g: number;
  fiber_target_g: number;
  sat_fat_cap_g: number;
  salt_cap_g: number;
  water_target_ml: number;
  caffeine_cap_drinks: number;
  plant_target: number;
  refined_sugar_cap_pct: number;
}

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  athlete: 1.9,
};

/** Per-mode programming. Deficit is applied to TDEE; protein is g per kg bodyweight. */
export const MODE_PROGRAM: Record<LedgerMode, { label: string; blurb: string; deficit: number; proteinPerKg: number; satFatPct: number; fiber: number }> = {
  aggressive_cut: {
    label: 'Aggressive Cut',
    blurb: '25% deficit · 2.4 g/kg protein to defend lean mass',
    deficit: 0.25,
    proteinPerKg: 2.4,
    satFatPct: 0.1,
    fiber: 35,
  },
  recomp: {
    label: 'Recomp',
    blurb: '10% deficit · 2.2 g/kg protein · build while leaning out',
    deficit: 0.1,
    proteinPerKg: 2.2,
    satFatPct: 0.1,
    fiber: 32,
  },
  longevity: {
    label: 'Longevity',
    blurb: 'Maintenance · 1.6 g/kg protein · tighter cardiovascular caps',
    deficit: 0,
    proteinPerKg: 1.6,
    satFatPct: 0.07,
    fiber: 38,
  },
};

/** Mifflin–St Jeor resting energy expenditure (kcal/day). */
export function bmr({ sex, birthYear, heightCm, weightKg }: BodyStats, now = new Date()): number {
  const age = Math.max(16, Math.min(100, now.getFullYear() - birthYear));
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function computeTargets(stats: BodyStats, mode: LedgerMode, now = new Date()): Targets {
  const program = MODE_PROGRAM[mode];
  const tdee = bmr(stats, now) * ACTIVITY_FACTOR[stats.activity];
  const floor = stats.sex === 'male' ? 1500 : 1200; // never programme below safe minimums
  const calories = Math.max(floor, Math.round((tdee * (1 - program.deficit)) / 10) * 10);
  return {
    calorie_target: calories,
    protein_target_g: Math.round(stats.weightKg * program.proteinPerKg),
    fiber_target_g: program.fiber,
    sat_fat_cap_g: Math.round((calories * program.satFatPct) / 9),
    salt_cap_g: mode === 'longevity' ? 5 : 6,
    water_target_ml: Math.round((stats.weightKg * 35) / 50) * 50,
    caffeine_cap_drinks: mode === 'longevity' ? 2 : 3,
    plant_target: 5,
    refined_sugar_cap_pct: 9,
  };
}

/** Refined/added sugar cap in grams: X% of daily calories at 4 kcal/g. */
export function refinedSugarCapG(calorieTarget: number, pct = 9): number {
  return Math.round(((calorieTarget * pct) / 100 / 4) * 10) / 10;
}

export type Status = 'good' | 'warn' | 'over' | 'neutral';

/** For ceilings (sugar, sat fat, salt, caffeine, calories): amber from 85%, rose above 100%. */
export function capStatus(value: number, cap: number): Status {
  if (cap <= 0) return 'neutral';
  const r = value / cap;
  if (r > 1) return 'over';
  if (r >= 0.85) return 'warn';
  return 'good';
}

/** For floors (protein, fiber, water, plants): emerald once hit, amber while building. */
export function floorStatus(value: number, target: number): Status {
  if (target <= 0) return 'neutral';
  return value >= target ? 'good' : 'warn';
}

export const pct = (value: number, target: number) => (target > 0 ? Math.max(0, value / target) : 0);
