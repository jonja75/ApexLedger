-- Server-side error log for Edge Functions (service role only; no user content or secrets).
create table if not exists public.function_errors (
  id bigint generated always as identity primary key,
  function_name text not null,
  code text not null,
  detail text,
  created_at timestamptz not null default now()
);
alter table public.function_errors enable row level security; -- no policies: clients have no access
revoke all on public.function_errors from anon, authenticated;
create index if not exists function_errors_created_idx on public.function_errors (created_at desc);
