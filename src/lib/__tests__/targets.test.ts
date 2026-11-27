/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capStatus, computeTargets, floorStatus, refinedSugarCapG } from '../targets.ts';

const stats = { sex: 'male' as const, birthYear: 1990, heightCm: 180, weightKg: 85, activity: 'moderate' as const };
const now = new Date('2026-11-27');

test('aggressive cut programmes a 25% deficit and 2.4 g/kg protein', () => {
  const t = computeTargets(stats, 'aggressive_cut', now);
  // BMR = 850 + 1125 - 180 + 5 = 1800; TDEE = 2790; ×0.75 = 2092.5 → 2090
  assert.equal(t.calorie_target, 2090);
  assert.equal(t.protein_target_g, 204);
  assert.equal(t.plant_target, 5);
});

test('longevity is maintenance with tighter caps', () => {
  const t = computeTargets(stats, 'longevity', now);
  assert.equal(t.calorie_target, 2790);
  assert.equal(t.salt_cap_g, 5);
  assert.ok(t.sat_fat_cap_g < computeTargets(stats, 'recomp', now).sat_fat_cap_g + 10);
});

test('calorie floor is enforced', () => {
  const t = computeTargets({ sex: 'female', birthYear: 1950, heightCm: 150, weightKg: 45, activity: 'sedentary' }, 'aggressive_cut', now);
  assert.equal(t.calorie_target, 1200);
});

test('refined sugar cap is 9% of calories at 4 kcal/g', () => {
  assert.equal(refinedSugarCapG(2000), 45);
});

test('status thresholds', () => {
  assert.equal(capStatus(10, 45), 'good');
  assert.equal(capStatus(40, 45), 'warn');
  assert.equal(capStatus(46, 45), 'over');
  assert.equal(floorStatus(4, 5), 'warn');
  assert.equal(floorStatus(5, 5), 'good');
});
