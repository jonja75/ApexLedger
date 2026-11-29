// Daily + weekly goal maths and plain-language advice. Pure: no React / RN imports, unit-tested with Node.
import { capStatus, floorStatus, refinedSugarCapG, type Status, type Targets } from './targets.ts';

export type DayTotals = {
  calories: number;
  protein_g: number;
  fiber_g: number;
  saturated_fat_g: number;
  refined_added_sugar_g: number;
  salt_g: number;
  water_ml: number;
  caffeine_drinks: number;
  plant_points: number;
};

export type GoalKey = 'energy' | 'protein' | 'fiber' | 'plants' | 'water' | 'sugar' | 'sat_fat' | 'salt' | 'caffeine';

export interface GoalResult {
  key: GoalKey;
  label: string;
  value: number;
  target: number;
  unit: string;
  kind: 'floor' | 'cap' | 'band';
  hit: boolean;
  status: Status;
  /** Short human summary, e.g. "62g to go" or "1.2g under cap". */
  detail: string;
}

/** Energy counts as hit when the day lands between this share of the target and the target itself. */
export const ENERGY_FLOOR_SHARE = 0.75;
/** The weekly goal: this many days out of the last 7 with every daily target hit. */
export const WEEKLY_PERFECT_DAYS = 5;

export const EMPTY_TOTALS: DayTotals = {
  calories: 0,
  protein_g: 0,
  fiber_g: 0,
  saturated_fat_g: 0,
  refined_added_sugar_g: 0,
  salt_g: 0,
  water_ml: 0,
  caffeine_drinks: 0,
  plant_points: 0,
};

const r = (n: number, d = 0) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

function floor(key: GoalKey, label: string, value: number, target: number, unit: string, d = 0): GoalResult {
  const hit = target > 0 && value >= target;
  return { key, label, value, target, unit, kind: 'floor', hit, status: floorStatus(value, target), detail: hit ? 'Hit' : `${r(target - value, d)}${unit} to go` };
}

function cap(key: GoalKey, label: string, value: number, target: number, unit: string, d = 1): GoalResult {
  const hit = value <= target;
  return {
    key,
    label,
    value,
    target,
    unit,
    kind: 'cap',
    hit,
    status: capStatus(value, target),
    detail: hit ? `${r(target - value, d)}${unit} under cap` : `${r(value - target, d)}${unit} over cap`,
  };
}

export function evaluateDay(t: DayTotals, targets: Targets): GoalResult[] {
  const kcalFloor = Math.round(targets.calorie_target * ENERGY_FLOOR_SHARE);
  const energyHit = t.calories >= kcalFloor && t.calories <= targets.calorie_target;
  const energy: GoalResult = {
    key: 'energy',
    label: 'Energy',
    value: t.calories,
    target: targets.calorie_target,
    unit: ' kcal',
    kind: 'band',
    hit: energyHit,
    status: t.calories > targets.calorie_target ? 'over' : energyHit ? 'good' : 'warn',
    detail:
      t.calories > targets.calorie_target
        ? `${r(t.calories - targets.calorie_target)} kcal over`
        : energyHit
          ? `${r(targets.calorie_target - t.calories)} kcal left`
          : `${r(kcalFloor - t.calories)} kcal until in range`,
  };
  return [
    energy,
    floor('protein', 'Protein', t.protein_g, targets.protein_target_g, 'g'),
    floor('fiber', 'Fibre', t.fiber_g, targets.fiber_target_g, 'g'),
    floor('plants', 'Plants', t.plant_points, targets.plant_target, '', 1),
    floor('water', 'Water', t.water_ml, targets.water_target_ml, 'ml'),
    cap('sugar', 'Refined sugar', t.refined_added_sugar_g, refinedSugarCapG(targets.calorie_target, targets.refined_sugar_cap_pct), 'g'),
    cap('sat_fat', 'Saturated fat', t.saturated_fat_g, targets.sat_fat_cap_g, 'g'),
    cap('salt', 'Salt', t.salt_g, targets.salt_cap_g, 'g'),
    cap('caffeine', 'Caffeine', t.caffeine_drinks, targets.caffeine_cap_drinks, ' drinks'),
  ];
}

export const score = (goals: GoalResult[]) => ({ hit: goals.filter((g) => g.hit).length, total: goals.length });
export const isPerfect = (goals: GoalResult[]) => goals.length > 0 && goals.every((g) => g.hit);

export interface WeekDay {
  date: string;
  logged: boolean;
  hit: number;
  total: number;
  perfect: boolean;
}

export interface WeekSummary {
  days: WeekDay[];
  perfectDays: number;
  goal: number;
  /** Consecutive perfect days ending at the most recent finished day (today counts only if already perfect). */
  streak: number;
  /** Per-goal: on how many logged days it was hit. */
  hitRate: { key: GoalKey; label: string; hit: number; logged: number }[];
}

/** `days` must be oldest → newest; a null total means nothing was logged that day. */
export function summariseWeek(days: { date: string; totals: DayTotals | null }[], targets: Targets): WeekSummary {
  const evaluated = days.map((d) => ({ date: d.date, goals: d.totals ? evaluateDay(d.totals, targets) : null }));
  const out: WeekDay[] = evaluated.map(({ date, goals }) => {
    const s = goals ? score(goals) : { hit: 0, total: 9 };
    return { date, logged: !!goals, hit: s.hit, total: s.total, perfect: !!goals && isPerfect(goals) };
  });

  let streak = 0;
  for (let i = out.length - 1; i >= 0; i--) {
    const d = out[i]!;
    if (d.perfect) streak++;
    else if (i === out.length - 1) continue; // today still in progress doesn't break the streak
    else break;
  }

  const template = evaluateDay(EMPTY_TOTALS, targets);
  const logged = evaluated.filter((e) => e.goals);
  const hitRate = template.map((g) => ({
    key: g.key,
    label: g.label,
    hit: logged.filter((e) => e.goals!.find((x) => x.key === g.key)?.hit).length,
    logged: logged.length,
  }));

  return { days: out, perfectDays: out.filter((d) => d.perfect).length, goal: WEEKLY_PERFECT_DAYS, streak, hitRate };
}

/**
 * Up to `max` short, practical tips for the rest of the day, most important first.
 * General wellness guidance only — never medical advice.
 */
export function adviceFor(t: DayTotals, targets: Targets, entryCount: number, max = 3): string[] {
  if (entryCount === 0) {
    return ['Nothing logged yet. Open with a protein-led meal — eggs, Greek yoghurt or lean meat — and a glass of water.'];
  }
  const goals = evaluateDay(t, targets);
  const by = (k: GoalKey) => goals.find((g) => g.key === k)!;
  const tips: string[] = [];
  const kcalLeft = targets.calorie_target - t.calories;
  const proteinGap = targets.protein_target_g - t.protein_g;

  if (kcalLeft < 0) {
    tips.push(`You're ${r(-kcalLeft)} kcal over. No need to compensate hard — keep anything else today light and protein-led, and reset tomorrow.`);
  }
  if (proteinGap > 0) {
    if (kcalLeft > 0 && (proteinGap * 4) / kcalLeft > 0.5) {
      tips.push(
        `Protein is the priority: ${r(proteinGap)}g to go with only ${r(kcalLeft)} kcal left. Lean picks: chicken breast, white fish, prawns, 0% Greek yoghurt, egg whites or a whey shake.`,
      );
    } else if (kcalLeft > 0) {
      tips.push(`${r(proteinGap)}g protein to go and ${r(kcalLeft)} kcal of room — build your next meal around a palm-sized protein portion.`);
    } else {
      tips.push(`Still ${r(proteinGap)}g short on protein. If you eat again, make it almost pure protein (whey, egg whites, skyr).`);
    }
  }
  for (const k of ['sugar', 'sat_fat', 'salt', 'caffeine'] as const) {
    const g = by(k);
    if (g.status === 'over') tips.push(`${g.label} is over today's cap — avoid more of it for the rest of the day.`);
    else if (g.status === 'warn') tips.push(`${g.label} is close to the cap (${g.detail}) — go easy for the rest of today.`);
  }
  const fiber = by('fiber');
  if (!fiber.hit && fiber.target - fiber.value >= 5) tips.push(`Fibre: ${fiber.detail}. Beans, lentils, oats, berries, pears and veg are the easy wins.`);
  const plants = by('plants');
  if (!plants.hit) {
    const n = Math.ceil(plants.target - plants.value);
    tips.push(`${n} more different plant${n === 1 ? '' : 's'} for gut diversity — herbs, seeds, nuts and spices all count.`);
  }
  const water = by('water');
  if (!water.hit && water.target - water.value >= 300) tips.push(`Drink about ${Math.round((water.target - water.value) / 50) * 50} ml more water today.`);

  if (!tips.length) tips.push(isPerfect(goals) ? 'Every target hit today. Great day — keep it there.' : 'On track. Keep meals protein-led and stay inside the energy range.');
  return tips.slice(0, max);
}
