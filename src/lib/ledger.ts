import type { AuditResult, DailyLedger, IntakeAnalysis, IntakeEntry, IntakeSource, Profile, Usual } from '../types/intake.ts';
import { supabase } from './supabase';

const ITEM_COLS =
  'id, position, name, quantity_description, calories, protein_g, fiber_g, saturated_fat_g, refined_added_sugar_g, natural_dairy_fruit_sugar_g, salt_g, water_ml, caffeine_drinks, plant_assets, is_packaged_product';

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

const num = <T,>(row: T): T => {
  // PostgREST returns numeric columns as strings for high precision types; coerce.
  const out: Record<string, unknown> = { ...(row as Record<string, unknown>) };
  for (const [k, v] of Object.entries(out)) if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && k !== 'local_date') out[k] = Number(v);
  return out as T;
};

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const res = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  const row = unwrap(res);
  return row ? num(row as Profile) : null;
}

export async function updateProfile(userId: string, patch: Partial<Profile>): Promise<Profile> {
  const res = await supabase.from('profiles').update(patch).eq('id', userId).select('*').single();
  return num(unwrap(res) as Profile);
}

export async function fetchDailyLedger(localDate: string): Promise<DailyLedger | null> {
  const res = await supabase.from('daily_ledger').select('*').eq('local_date', localDate).maybeSingle();
  const row = unwrap(res);
  return row ? num(row as DailyLedger) : null;
}

/** Daily totals for an inclusive date range (only days with at least one entry are returned). */
export async function fetchLedgerRange(from: string, to: string): Promise<DailyLedger[]> {
  const res = await supabase.from('daily_ledger').select('*').gte('local_date', from).lte('local_date', to).order('local_date');
  return (unwrap(res) as DailyLedger[]).map(num);
}

export async function fetchEntries(localDate: string): Promise<IntakeEntry[]> {
  const res = await supabase
    .from('intake_entries')
    .select(`*, intake_items(${ITEM_COLS})`)
    .eq('local_date', localDate)
    .order('logged_at', { ascending: false });
  return (unwrap(res) as IntakeEntry[]).map((e) => ({
    ...num(e),
    intake_items: [...(e.intake_items ?? [])].sort((a, b) => a.position - b.position).map(num),
  }));
}

export async function logIntake(args: {
  localDate: string;
  source: IntakeSource;
  rawInput: string | null;
  analysis: IntakeAnalysis;
  clarificationAnswer?: string | null;
}): Promise<string> {
  const res = await supabase.rpc('log_intake', {
    p_local_date: args.localDate,
    p_source: args.source,
    p_raw_input: args.rawInput,
    p_analysis: args.analysis,
    p_clarification_answer: args.clarificationAnswer ?? null,
  });
  return unwrap(res) as string;
}

export async function deleteEntry(id: string): Promise<void> {
  unwrap(await supabase.from('intake_entries').delete().eq('id', id));
}

export async function fetchUsuals(): Promise<Usual[]> {
  const res = await supabase.from('usuals').select('id, label, analysis, use_count').order('use_count', { ascending: false }).limit(30);
  return unwrap(res) as Usual[];
}

export async function saveUsual(label: string, analysis: IntakeAnalysis): Promise<void> {
  unwrap(await supabase.from('usuals').insert({ label: label.slice(0, 60), analysis }));
}

export async function markUsualUsed(usual: Usual): Promise<void> {
  await supabase.from('usuals').update({ use_count: usual.use_count + 1, last_used_at: new Date().toISOString() }).eq('id', usual.id);
}

export async function deleteUsual(id: string): Promise<void> {
  unwrap(await supabase.from('usuals').delete().eq('id', id));
}

export async function fetchLatestAudit(localDate: string): Promise<AuditResult | null> {
  const res = await supabase.from('audits').select('result').eq('local_date', localDate).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return (unwrap(res) as { result: AuditResult } | null)?.result ?? null;
}

export async function fetchServerEntitlement(): Promise<boolean> {
  const { data } = await supabase.from('entitlements').select('expires_at').maybeSingle();
  if (!data) return false;
  return data.expires_at === null || new Date(data.expires_at) > new Date();
}
