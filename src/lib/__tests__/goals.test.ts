/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adviceFor, EMPTY_TOTALS, evaluateDay, isPerfect, score, summariseWeek, type DayTotals } from '../goals.ts';
import type { Targets } from '../targets.ts';

const targets: Targets = {
  calorie_target: 2000,
  protein_target_g: 160,
  fiber_target_g: 30,
  sat_fat_cap_g: 20,
  salt_cap_g: 6,
  water_target_ml: 2500,
  caffeine_cap_drinks: 3,
  plant_target: 5,
  refined_sugar_cap_pct: 9,
};

const perfect: DayTotals = {
  calories: 1900,
  protein_g: 165,
  fiber_g: 32,
  saturated_fat_g: 15,
  refined_added_sugar_g: 10,
  salt_g: 4,
  water_ml: 2600,
  caffeine_drinks: 2,
  plant_points: 6,
};

test('a day inside every target is perfect', () => {
  const g = evaluateDay(perfect, targets);
  assert.equal(g.length, 9);
  assert.ok(isPerfect(g));
  assert.deepEqual(score(g), { hit: 9, total: 9 });
});

test('energy needs to land between 75% and 100% of target', () => {
  const low = evaluateDay({ ...perfect, calories: 1400 }, targets).find((g) => g.key === 'energy')!;
  assert.equal(low.hit, false);
  assert.equal(low.detail, '100 kcal until in range');
  const over = evaluateDay({ ...perfect, calories: 2150 }, targets).find((g) => g.key === 'energy')!;
  assert.equal(over.hit, false);
  assert.equal(over.status, 'over');
  assert.equal(over.detail, '150 kcal over');
});

test('caps fail when exceeded, floors fail when short', () => {
  const g = evaluateDay({ ...perfect, salt_g: 7, protein_g: 100 }, targets);
  assert.equal(g.find((x) => x.key === 'salt')!.hit, false);
  assert.equal(g.find((x) => x.key === 'protein')!.detail, '60g to go');
  assert.deepEqual(score(g), { hit: 7, total: 9 });
});

test('week summary counts perfect days and a streak that ignores an unfinished today', () => {
  const days = [
    { date: '2026-11-23', totals: null },
    { date: '2026-11-24', totals: perfect },
    { date: '2026-11-25', totals: { ...perfect, salt_g: 9 } },
    { date: '2026-11-26', totals: perfect },
    { date: '2026-11-27', totals: perfect },
    { date: '2026-11-28', totals: perfect },
    { date: '2026-11-29', totals: { ...EMPTY_TOTALS, calories: 300 } },
  ];
  const w = summariseWeek(days, targets);
  assert.equal(w.perfectDays, 4);
  assert.equal(w.streak, 3);
  assert.equal(w.days[0]!.logged, false);
  const salt = w.hitRate.find((h) => h.key === 'salt')!;
  assert.deepEqual([salt.hit, salt.logged], [5, 6]);
});

test('advice puts a tight protein runway first', () => {
  const tips = adviceFor({ ...perfect, calories: 1700, protein_g: 80 }, targets, 3);
  assert.match(tips[0]!, /^Protein is the priority: 80g to go with only 300 kcal left/);
  assert.ok(tips.length <= 3);
});

test('advice for an empty day and a perfect day', () => {
  assert.match(adviceFor(EMPTY_TOTALS, targets, 0)[0]!, /Nothing logged yet/);
  assert.match(adviceFor(perfect, targets, 4)[0]!, /Every target hit/);
});
