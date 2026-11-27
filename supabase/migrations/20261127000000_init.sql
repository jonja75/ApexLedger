-- ApexLedger core schema
-- Every user-owned table is protected by Row Level Security. The mobile client only ever
-- holds the anon/publishable key + the user's JWT; privileged writes (entitlements, quotas)
-- happen exclusively from Edge Functions using the service role.

create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────────────────────
-- Enums
-- ─────────────────────────────────────────────────────────────────────────────
create type public.ledger_mode as enum ('aggressive_cut', 'recomp', 'longevity');
create type public.intake_source as enum ('text', 'label_photo', 'meal_photo', 'usual', 'manual');
create type public.biological_sex as enum ('male', 'female');
create type public.activity_level as enum ('sedentary', 'light', 'moderate', 'high', 'athlete');

-- ─────────────────────────────────────────────────────────────────────────────
-- Profiles & targets
-- ─────────────────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  mode public.ledger_mode not null default 'recomp',
  sex public.biological_sex,
  birth_year int check (birth_year between 1900 and 2100),
  height_cm numeric(5,1) check (height_cm between 100 and 250),
  weight_kg numeric(5,1) check (weight_kg between 30 and 350),
  activity public.activity_level not null default 'moderate',
  timezone text not null default 'Europe/London',
  -- Resolved daily targets (computed client-side from src/lib/targets.ts, user-overridable)
  calorie_target int not null default 2000 check (calorie_target between 1000 and 6000),
  protein_target_g int not null default 160 check (protein_target_g between 30 and 400),
  fiber_target_g int not null default 30 check (fiber_target_g between 10 and 100),
  sat_fat_cap_g int not null default 20 check (sat_fat_cap_g between 5 and 100),
  salt_cap_g numeric(4,1) not null default 6.0 check (salt_cap_g between 1 and 20),
  water_target_ml int not null default 2500 check (water_target_ml between 500 and 8000),
  caffeine_cap_drinks numeric(3,1) not null default 3 check (caffeine_cap_drinks between 0 and 10),
  plant_target numeric(3,1) not null default 5.0 check (plant_target between 1 and 30),
  refined_sugar_cap_pct numeric(4,1) not null default 9.0 check (refined_sugar_cap_pct between 1 and 25),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Entitlements (written ONLY by the RevenueCat webhook via service role)
-- ─────────────────────────────────────────────────────────────────────────────
create table public.entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  entitlement_id text not null default 'pro',
  product_id text,
  store text,
  period_type text,                 -- TRIAL | INTRO | NORMAL
  expires_at timestamptz,           -- null = non-expiring (lifetime)
  will_renew boolean,
  last_event_type text,
  last_event_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Ledger
-- ─────────────────────────────────────────────────────────────────────────────
create table public.intake_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date date not null,
  logged_at timestamptz not null default now(),
  source public.intake_source not null,
  raw_input text check (char_length(raw_input) <= 2000),
  clarification_question text,
  clarification_answer text,
  coach_feedback text,
  calories numeric(7,1) not null default 0 check (calories >= 0),
  protein_g numeric(6,1) not null default 0 check (protein_g >= 0),
  fiber_g numeric(6,1) not null default 0 check (fiber_g >= 0),
  saturated_fat_g numeric(6,1) not null default 0 check (saturated_fat_g >= 0),
  refined_added_sugar_g numeric(6,1) not null default 0 check (refined_added_sugar_g >= 0),
  natural_dairy_fruit_sugar_g numeric(6,1) not null default 0 check (natural_dairy_fruit_sugar_g >= 0),
  salt_g numeric(6,2) not null default 0 check (salt_g >= 0),
  water_ml numeric(7,0) not null default 0 check (water_ml >= 0),
  caffeine_drinks numeric(4,1) not null default 0 check (caffeine_drinks >= 0),
  created_at timestamptz not null default now()
);
create index intake_entries_user_date_idx on public.intake_entries (user_id, local_date desc, logged_at desc);

create table public.intake_items (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.intake_entries (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position int not null default 0,
  name text not null check (char_length(name) <= 200),
  quantity_description text check (char_length(quantity_description) <= 200),
  calories numeric(7,1) not null default 0 check (calories >= 0),
  protein_g numeric(6,1) not null default 0 check (protein_g >= 0),
  fiber_g numeric(6,1) not null default 0 check (fiber_g >= 0),
  saturated_fat_g numeric(6,1) not null default 0 check (saturated_fat_g >= 0),
  refined_added_sugar_g numeric(6,1) not null default 0 check (refined_added_sugar_g >= 0),
  natural_dairy_fruit_sugar_g numeric(6,1) not null default 0 check (natural_dairy_fruit_sugar_g >= 0),
  salt_g numeric(6,2) not null default 0 check (salt_g >= 0),
  water_ml numeric(7,0) not null default 0 check (water_ml >= 0),
  caffeine_drinks numeric(4,1) not null default 0 check (caffeine_drinks >= 0),
  plant_assets text[] not null default '{}',
  is_packaged_product boolean not null default false
);
create index intake_items_entry_idx on public.intake_items (entry_id);
create index intake_items_user_idx on public.intake_items (user_id);

-- Saved "Usuals" shortcuts (Pro)
create table public.usuals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 60),
  analysis jsonb not null,            -- an AnalyzeIntakeResult snapshot
  use_count int not null default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index usuals_user_idx on public.usuals (user_id, use_count desc);

-- AI Cut Auditor results (Pro)
create table public.audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  mode public.ledger_mode not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);
create index audits_user_date_idx on public.audits (user_id, local_date desc);

-- AI usage metering for free-tier quotas & abuse protection (service role only)
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  kind text not null check (kind in ('text', 'photo', 'audit')),
  count int not null default 0,
  primary key (user_id, local_date, kind)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.entitlements enable row level security;
alter table public.intake_entries enable row level security;
alter table public.intake_items enable row level security;
alter table public.usuals enable row level security;
alter table public.audits enable row level security;
alter table public.ai_usage enable row level security;

create policy "profiles: own row" on public.profiles
  for all using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Read-only for clients; writes only via service role (bypasses RLS).
create policy "entitlements: read own" on public.entitlements
  for select using (user_id = (select auth.uid()));

create policy "entries: own rows" on public.intake_entries
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "items: own rows" on public.intake_items
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "audits: read own" on public.audits
  for select using (user_id = (select auth.uid()));
create policy "audits: delete own" on public.audits
  for delete using (user_id = (select auth.uid()));

create policy "usage: read own" on public.ai_usage
  for select using (user_id = (select auth.uid()));

-- ─────────────────────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.is_pro(uid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = uid and (e.expires_at is null or e.expires_at > now())
  );
$$;
revoke all on function public.is_pro(uuid) from public, anon;
grant execute on function public.is_pro(uuid) to authenticated, service_role;

-- Usuals are a Pro feature: enforce in the database, not just the UI.
create policy "usuals: read own" on public.usuals
  for select using (user_id = (select auth.uid()));
create policy "usuals: pro insert" on public.usuals
  for insert with check (user_id = (select auth.uid()) and public.is_pro((select auth.uid())));
create policy "usuals: pro update" on public.usuals
  for update using (user_id = (select auth.uid()) and public.is_pro((select auth.uid())));
create policy "usuals: delete own" on public.usuals
  for delete using (user_id = (select auth.uid()));

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Auto-create a profile row on sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'))
  on conflict (id) do nothing;
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Atomic usage counter (called from Edge Functions with service role).
create or replace function public.bump_ai_usage(uid uuid, d date, k text, max_allowed int)
returns int language plpgsql security definer set search_path = '' as $$
declare new_count int;
begin
  insert into public.ai_usage as u (user_id, local_date, kind, count)
  values (uid, d, k, 1)
  on conflict (user_id, local_date, kind) do update set count = u.count + 1
  returning count into new_count;
  if max_allowed is not null and new_count > max_allowed then
    raise exception 'quota_exceeded' using errcode = 'P0001';
  end if;
  return new_count;
end; $$;
revoke all on function public.bump_ai_usage(uuid, date, text, int) from public, anon, authenticated;
grant execute on function public.bump_ai_usage(uuid, date, text, int) to service_role;

-- Atomically write an entry + its items from an analysis payload. Runs as the caller (RLS applies).
create or replace function public.log_intake(
  p_local_date date,
  p_source public.intake_source,
  p_raw_input text,
  p_analysis jsonb,
  p_clarification_answer text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_entry_id uuid;
  v_item jsonb;
  v_pos int := 0;
  t jsonb := p_analysis -> 'totals';
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if jsonb_typeof(p_analysis -> 'items') <> 'array' or jsonb_array_length(p_analysis -> 'items') = 0 then
    raise exception 'analysis_has_no_items';
  end if;
  if jsonb_array_length(p_analysis -> 'items') > 40 then raise exception 'too_many_items'; end if;

  insert into public.intake_entries (
    local_date, source, raw_input, clarification_question, clarification_answer, coach_feedback,
    calories, protein_g, fiber_g, saturated_fat_g, refined_added_sugar_g, natural_dairy_fruit_sugar_g,
    salt_g, water_ml, caffeine_drinks
  ) values (
    p_local_date, p_source, left(p_raw_input, 2000),
    p_analysis ->> 'clarification_question', left(p_clarification_answer, 500), left(p_analysis ->> 'coach_feedback', 600),
    greatest(coalesce((t ->> 'calories')::numeric, 0), 0),
    greatest(coalesce((t ->> 'protein_g')::numeric, 0), 0),
    greatest(coalesce((t ->> 'fiber_g')::numeric, 0), 0),
    greatest(coalesce((t ->> 'saturated_fat_g')::numeric, 0), 0),
    greatest(coalesce((t ->> 'refined_added_sugar_g')::numeric, 0), 0),
    greatest(coalesce((t ->> 'natural_dairy_fruit_sugar_g')::numeric, 0), 0),
    greatest(coalesce((t ->> 'salt_g')::numeric, 0), 0),
    greatest(coalesce((t ->> 'water_ml')::numeric, 0), 0),
    greatest(coalesce((t ->> 'caffeine_drinks')::numeric, 0), 0)
  ) returning id into v_entry_id;

  for v_item in select * from jsonb_array_elements(p_analysis -> 'items') loop
    insert into public.intake_items (
      entry_id, position, name, quantity_description, calories, protein_g, fiber_g, saturated_fat_g,
      refined_added_sugar_g, natural_dairy_fruit_sugar_g, salt_g, water_ml, caffeine_drinks,
      plant_assets, is_packaged_product
    ) values (
      v_entry_id, v_pos, left(coalesce(v_item ->> 'name', 'Item'), 200), left(v_item ->> 'quantity_description', 200),
      greatest(coalesce((v_item ->> 'calories')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'protein_g')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'fiber_g')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'saturated_fat_g')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'refined_added_sugar_g')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'natural_dairy_fruit_sugar_g')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'salt_g')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'water_ml')::numeric, 0), 0),
      greatest(coalesce((v_item ->> 'caffeine_drinks')::numeric, 0), 0),
      coalesce((select array_agg(left(x, 80)) from jsonb_array_elements_text(coalesce(v_item -> 'plant_assets', '[]'::jsonb)) x), '{}'),
      coalesce((v_item ->> 'is_packaged_product')::boolean, false)
    );
    v_pos := v_pos + 1;
  end loop;

  return v_entry_id;
end; $$;
grant execute on function public.log_intake(date, public.intake_source, text, jsonb, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Daily ledger view: totals + gut-diversity score (distinct plant species, 1.0 each)
-- security_invoker => RLS of underlying tables applies to the caller.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace view public.daily_ledger with (security_invoker = true) as
with totals as (
  select user_id, local_date,
    count(*)::int as entry_count,
    sum(calories) as calories, sum(protein_g) as protein_g, sum(fiber_g) as fiber_g,
    sum(saturated_fat_g) as saturated_fat_g, sum(refined_added_sugar_g) as refined_added_sugar_g,
    sum(natural_dairy_fruit_sugar_g) as natural_dairy_fruit_sugar_g, sum(salt_g) as salt_g,
    sum(water_ml) as water_ml, sum(caffeine_drinks) as caffeine_drinks
  from public.intake_entries
  group by user_id, local_date
), plants as (
  select e.user_id, e.local_date,
    array_agg(distinct initcap(lower(trim(p)))) filter (where trim(p) <> '') as plant_species
  from public.intake_entries e
  join public.intake_items i on i.entry_id = e.id
  cross join lateral unnest(i.plant_assets) as p
  group by e.user_id, e.local_date
)
select t.*,
  coalesce(p.plant_species, '{}') as plant_species,
  coalesce(cardinality(p.plant_species), 0)::numeric(4,1) as plant_points
from totals t
left join plants p using (user_id, local_date);
