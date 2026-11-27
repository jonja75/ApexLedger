// Client-side mirror of supabase/functions/_shared/gemini.ts types.
export const NUTRIENT_KEYS = [
  'calories',
  'protein_g',
  'fiber_g',
  'saturated_fat_g',
  'refined_added_sugar_g',
  'natural_dairy_fruit_sugar_g',
  'salt_g',
  'water_ml',
  'caffeine_drinks',
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number>;

export interface IntakeItem extends Nutrients {
  name: string;
  quantity_description: string;
  plant_assets: string[];
  is_packaged_product: boolean;
}

export interface IntakeAnalysis {
  items: IntakeItem[];
  totals: Nutrients;
  needs_clarification: boolean;
  clarification_question: string | null;
  coach_feedback: string;
}

export interface AuditResult {
  verdict: 'on_track' | 'at_risk' | 'off_track';
  headline: string;
  leaks: { item_name: string; calories: number; protein_g: number; protein_per_100kcal: number; reason: string; severity: 'low' | 'medium' | 'high' }[];
  swaps: { replace: string; with: string; calories_delta: number; protein_delta_g: number; rationale: string }[];
  runway_plan: { remaining_calories: number; remaining_protein_g: number; suggestion: string };
  guardrail_flags: string[];
}

export type LedgerMode = 'aggressive_cut' | 'recomp' | 'longevity';
export type IntakeSource = 'text' | 'label_photo' | 'meal_photo' | 'usual' | 'manual';
export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high' | 'athlete';

export interface Profile {
  id: string;
  display_name: string | null;
  mode: LedgerMode;
  sex: Sex | null;
  birth_year: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity: ActivityLevel;
  timezone: string;
  calorie_target: number;
  protein_target_g: number;
  fiber_target_g: number;
  sat_fat_cap_g: number;
  salt_cap_g: number;
  water_target_ml: number;
  caffeine_cap_drinks: number;
  plant_target: number;
  refined_sugar_cap_pct: number;
  onboarded_at: string | null;
}

export interface DailyLedger extends Nutrients {
  local_date: string;
  entry_count: number;
  plant_species: string[];
  plant_points: number;
}

export interface IntakeEntry extends Nutrients {
  id: string;
  local_date: string;
  logged_at: string;
  source: IntakeSource;
  raw_input: string | null;
  coach_feedback: string | null;
  intake_items: (IntakeItem & { id: string; position: number })[];
}

export interface Usual {
  id: string;
  label: string;
  analysis: IntakeAnalysis;
  use_count: number;
}
