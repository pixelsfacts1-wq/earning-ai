-- KPI Tracker · Goals & plans (Figma "KPI Traker" > "Design v3 · Goals & plans": 28 screen, 29 New plan, 30 Dashboard card).
--
-- A plan is a goal for a date range (month, quarter, year or custom): sales amount, appointments
-- and deals won, plus what was spent to get there (ads spend + other spends) so the app can show
-- gross profit = sales received − ads spend − other spends.
--
-- Security
--   * RLS on. Approved accounts can read plans (progress is worked out from what RLS lets each
--     person see, so members only count payments they can already see).
--   * Only admins create, edit or delete plans, like Settings → Targets.

create table public.kpi_plans (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(btrim(name)) between 1 and 120),
  period             text not null default 'month' check (period in ('month', 'quarter', 'year', 'custom')),
  starts_on          date not null,
  ends_on            date not null,
  sales_goal         numeric(14, 2) not null default 0 check (sales_goal >= 0 and sales_goal <= 1e12),
  appointments_goal  integer not null default 0 check (appointments_goal between 0 and 1000000),
  deals_goal         integer not null default 0 check (deals_goal between 0 and 1000000),
  ads_spend          numeric(14, 2) not null default 0 check (ads_spend >= 0 and ads_spend <= 1e12),
  -- [{ "label": "Trade show stall", "amount": 20000 }, …]
  other_spends       jsonb not null default '[]'
                     check (jsonb_typeof(other_spends) = 'array' and jsonb_array_length(other_spends) <= 20),
  owner_id           uuid references public.profiles (id) on delete set null,  -- null = whole team
  note               text check (note is null or char_length(note) <= 1000),
  created_by         uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 731)
);
create index kpi_plans_dates_idx on public.kpi_plans (starts_on, ends_on);
create index kpi_plans_owner_idx on public.kpi_plans (owner_id);
create index kpi_plans_created_by_idx on public.kpi_plans (created_by);

create trigger kpi_plans_touch before update on public.kpi_plans
  for each row execute function private.kpi_touch_updated_at();

alter table public.kpi_plans enable row level security;
revoke all on table public.kpi_plans from public, anon, authenticated;
grant all on table public.kpi_plans to service_role;
grant select, insert, update, delete on public.kpi_plans to authenticated;

create policy kpi_plans_select on public.kpi_plans for select to authenticated
  using ((select private.is_approved()));
create policy kpi_plans_insert on public.kpi_plans for insert to authenticated
  with check ((select private.is_admin()));
create policy kpi_plans_update on public.kpi_plans for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy kpi_plans_delete on public.kpi_plans for delete to authenticated
  using ((select private.is_admin()));
