-- Earning AI: API Spend (budgets, caps, alerts, unit prices) + SQL aggregation of usage_events.
--
-- Security model
--   * Spend is admin-only. Every table below has RLS on; approved admins (private.is_admin())
--     read and write settings, caps and unit prices through the Data API. Members and anon have
--     no access at all (no policies match; anon has no privileges).
--   * public.spend_alerts (threshold crossings) is written only by the server with the service
--     role (gateway enforcement + after saving budgets), read by admins.
--   * Aggregation functions are SECURITY INVOKER: they run as the caller, so usage_events RLS
--     (admins only) applies. A member calling them gets empty results. The gateway calls
--     spend_period_totals() with the service role for cap enforcement.
--   * The gateway (service role) reads settings / caps / unit prices to enforce "Pause usage"
--     caps and to price estimated calls.

-- ---------------------------------------------------------------------------
-- Workspace budget + alert settings (single row)
-- ---------------------------------------------------------------------------
create table public.spend_settings (
  id              boolean primary key default true check (id),
  budget_usd      numeric(12, 2) check (budget_usd is null or (budget_usd > 0 and budget_usd <= 1000000)),
  reset_day       smallint not null default 1 check (reset_day between 1 and 28),
  default_action  text not null default 'warn' check (default_action in ('warn', 'pause')),
  thresholds      smallint[] not null default '{80,100}'
                    check (cardinality(thresholds) between 1 and 6
                           and 1 <= all (thresholds) and 200 >= all (thresholds)),
  email_alerts    boolean not null default true,
  inapp_alerts    boolean not null default true,
  -- Admins who switched off spend alerts ("Send alerts to"). New admins get alerts by default.
  muted_admins    uuid[] not null default '{}' check (cardinality(muted_admins) <= 200),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id) on delete set null
);

comment on table public.spend_settings is
  'Workspace spend budget (USD), reset day, default action at the limit and alert settings. One row. Admins only.';

insert into public.spend_settings (id) values (true);

-- ---------------------------------------------------------------------------
-- Caps per API, per tool, or per tool+API
-- ---------------------------------------------------------------------------
create table public.spend_caps (
  id              uuid primary key default gen_random_uuid(),
  integration_id  uuid references public.integrations (id) on delete cascade,
  app_slug        text check (app_slug is null or app_slug in ('linkedin-os', 'prospect-os', 'seo-os',
                                                               'youtube-automation', 'carousel-maker')),
  amount_usd      numeric(12, 2) not null check (amount_usd > 0 and amount_usd <= 1000000),
  action          text not null default 'warn' check (action in ('warn', 'pause')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id) on delete set null,
  constraint spend_caps_target check (integration_id is not null or app_slug is not null),
  constraint spend_caps_unique_target unique nulls not distinct (integration_id, app_slug)
);

comment on table public.spend_caps is
  'Monthly spend caps (USD). integration_id = per API, app_slug = per tool, both = that tool through that API. action pause blocks gateway calls at the cap.';

create index spend_caps_app_idx on public.spend_caps (app_slug);
create index spend_caps_updated_by_idx on public.spend_caps (updated_by);

-- ---------------------------------------------------------------------------
-- Unit prices for estimates (override src/lib/gateway/pricing.ts defaults)
-- ---------------------------------------------------------------------------
create table public.spend_unit_prices (
  price_key       text primary key
                    check (price_key ~ '^(exa|salesrobot|composio|apollo|resend|custom|custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'),
  integration_id  uuid references public.integrations (id) on delete cascade,
  usd             numeric(12, 6) not null check (usd >= 0 and usd <= 100),
  note            text check (note is null or char_length(note) <= 80),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id) on delete set null,
  constraint spend_unit_prices_custom_id check (
    (price_key like 'custom:%' and integration_id is not null and price_key = 'custom:' || integration_id::text)
    or (price_key not like 'custom:%' and integration_id is null))
);

comment on table public.spend_unit_prices is
  'Admin-edited USD unit prices for estimated costs (per provider, or custom:<integration id>). Missing rows = code defaults.';

create index spend_unit_prices_integration_idx on public.spend_unit_prices (integration_id);
create index spend_unit_prices_updated_by_idx on public.spend_unit_prices (updated_by);
create index spend_settings_updated_by_idx on public.spend_settings (updated_by);

-- ---------------------------------------------------------------------------
-- Threshold crossings: one row per period, budget/cap and threshold (alerts fire once)
-- ---------------------------------------------------------------------------
create table public.spend_alerts (
  id            uuid primary key default gen_random_uuid(),
  period_start  date not null,
  scope_key     text not null check (scope_key = 'workspace' or scope_key ~ '^[0-9a-f-]{36}$'),
  cap_id        uuid references public.spend_caps (id) on delete set null,
  label         text not null check (char_length(label) between 1 and 80),
  threshold     smallint not null check (threshold between 1 and 200),
  spend_usd     numeric(14, 2) not null check (spend_usd >= 0),
  limit_usd     numeric(14, 2) not null check (limit_usd > 0),
  action        text not null check (action in ('warn', 'pause')),
  emailed_at    timestamptz,
  created_at    timestamptz not null default now(),
  constraint spend_alerts_once unique (period_start, scope_key, threshold)
);

comment on table public.spend_alerts is
  'Spend threshold crossings (once per period per budget/cap/threshold). Written by the server (service role); admins read.';

create index spend_alerts_created_idx on public.spend_alerts (created_at desc);
create index spend_alerts_cap_idx on public.spend_alerts (cap_id);

-- ---------------------------------------------------------------------------
-- RLS + privileges
-- ---------------------------------------------------------------------------
alter table public.spend_settings enable row level security;
alter table public.spend_caps enable row level security;
alter table public.spend_unit_prices enable row level security;
alter table public.spend_alerts enable row level security;

revoke all on table public.spend_settings, public.spend_caps, public.spend_unit_prices, public.spend_alerts
  from public, anon, authenticated;

grant select on table public.spend_settings to authenticated;
grant update (budget_usd, reset_day, default_action, thresholds, email_alerts, inapp_alerts, muted_admins)
  on table public.spend_settings to authenticated;

grant select, delete on table public.spend_caps to authenticated;
grant insert (id, integration_id, app_slug, amount_usd, action) on table public.spend_caps to authenticated;
grant update (amount_usd, action) on table public.spend_caps to authenticated;

grant select, delete on table public.spend_unit_prices to authenticated;
grant insert (price_key, integration_id, usd, note) on table public.spend_unit_prices to authenticated;
grant update (usd, note) on table public.spend_unit_prices to authenticated;

grant select on table public.spend_alerts to authenticated;

grant all on table public.spend_settings, public.spend_caps, public.spend_unit_prices, public.spend_alerts
  to service_role;

create policy "spend_settings: admins read" on public.spend_settings
  for select to authenticated using ((select private.is_admin()));
create policy "spend_settings: admins update" on public.spend_settings
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "spend_caps: admins read" on public.spend_caps
  for select to authenticated using ((select private.is_admin()));
create policy "spend_caps: admins insert" on public.spend_caps
  for insert to authenticated with check ((select private.is_admin()));
create policy "spend_caps: admins update" on public.spend_caps
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "spend_caps: admins delete" on public.spend_caps
  for delete to authenticated using ((select private.is_admin()));

create policy "spend_unit_prices: admins read" on public.spend_unit_prices
  for select to authenticated using ((select private.is_admin()));
create policy "spend_unit_prices: admins insert" on public.spend_unit_prices
  for insert to authenticated with check ((select private.is_admin()));
create policy "spend_unit_prices: admins update" on public.spend_unit_prices
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "spend_unit_prices: admins delete" on public.spend_unit_prices
  for delete to authenticated using ((select private.is_admin()));

create policy "spend_alerts: admins read" on public.spend_alerts
  for select to authenticated using ((select private.is_admin()));

-- Server-stamped audit columns (updated_at / updated_by) on the admin-edited tables.
create or replace function private.stamp_spend_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if current_user in ('authenticated', 'anon') then
    new.updated_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger spend_settings_stamp before insert or update on public.spend_settings
  for each row execute function private.stamp_spend_row();
create trigger spend_caps_stamp before insert or update on public.spend_caps
  for each row execute function private.stamp_spend_row();
create trigger spend_unit_prices_stamp before insert or update on public.spend_unit_prices
  for each row execute function private.stamp_spend_row();

-- ---------------------------------------------------------------------------
-- Aggregation (SECURITY INVOKER: usage_events RLS applies to the caller)
-- ---------------------------------------------------------------------------

-- Period rollup by API, app, feature and model/endpoint. Custom API endpoints are collapsed to
-- their first path segment so ids in paths cannot explode the grouping.
create or replace function public.spend_rollup(p_from timestamptz, p_to timestamptz)
returns table (
  provider          text,
  integration_id    uuid,
  app_slug          text,
  feature           text,
  target            text,
  is_model          boolean,
  cost              numeric,
  reported_cost     numeric,
  estimated_cost    numeric,
  calls             bigint,
  errors            bigint,
  unknown_calls     bigint,
  tokens_in         bigint,
  tokens_out        bigint,
  units             numeric,
  last_at           timestamptz,
  last_reported_at  timestamptz,
  last_estimated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    e.provider,
    e.integration_id,
    e.app_slug,
    e.feature,
    coalesce(e.model, case when e.provider = 'custom'
                           then '/' || split_part(ltrim(e.endpoint, '/'), '/', 1)
                           else e.endpoint end) as target,
    e.model is not null as is_model,
    sum(e.cost_usd) as cost,
    sum(e.cost_usd) filter (where e.cost_source = 'reported') as reported_cost,
    sum(e.cost_usd) filter (where e.cost_source <> 'reported') as estimated_cost,
    count(*) as calls,
    count(*) filter (where e.status = 'error') as errors,
    count(*) filter (where e.cost_source = 'unknown' and e.status = 'ok') as unknown_calls,
    coalesce(sum(e.tokens_in), 0)::bigint as tokens_in,
    coalesce(sum(e.tokens_out), 0)::bigint as tokens_out,
    sum(e.units) as units,
    max(e.created_at) as last_at,
    max(e.created_at) filter (where e.cost_source = 'reported') as last_reported_at,
    max(e.created_at) filter (where e.cost_source = 'estimated' and e.status = 'ok' and e.cost_usd > 0) as last_estimated_at
  from public.usage_events e
  where e.created_at >= p_from and e.created_at < p_to
  group by 1, 2, 3, 4, 5, 6
  limit 20000;
$$;

-- Daily spend by API and app (UTC days): chart, CSV export.
create or replace function public.spend_daily(p_from timestamptz, p_to timestamptz)
returns table (
  day             date,
  provider        text,
  integration_id  uuid,
  app_slug        text,
  cost            numeric,
  reported_cost   numeric,
  estimated_cost  numeric,
  calls           bigint,
  errors          bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (e.created_at at time zone 'UTC')::date as day,
    e.provider,
    e.integration_id,
    e.app_slug,
    sum(e.cost_usd) as cost,
    coalesce(sum(e.cost_usd) filter (where e.cost_source = 'reported'), 0) as reported_cost,
    coalesce(sum(e.cost_usd) filter (where e.cost_source <> 'reported'), 0) as estimated_cost,
    count(*) as calls,
    count(*) filter (where e.status = 'error') as errors
  from public.usage_events e
  where e.created_at >= p_from and e.created_at < p_to
  group by 1, 2, 3, 4
  order by 1, 2, 4
  limit 50000;
$$;

-- Spend since the start of the budget period per (integration, app): cap enforcement.
create or replace function public.spend_period_totals(p_from timestamptz)
returns table (integration_id uuid, provider text, app_slug text, cost numeric, calls bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.integration_id, e.provider, e.app_slug, sum(e.cost_usd), count(*)
  from public.usage_events e
  where e.created_at >= p_from
  group by 1, 2, 3;
$$;

revoke all on function public.spend_rollup(timestamptz, timestamptz) from public, anon;
revoke all on function public.spend_daily(timestamptz, timestamptz) from public, anon;
revoke all on function public.spend_period_totals(timestamptz) from public, anon;
grant execute on function public.spend_rollup(timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.spend_daily(timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.spend_period_totals(timestamptz) to authenticated, service_role;

-- Recent-calls filters: per feature within an app, newest first.
create index usage_events_feature_created_idx on public.usage_events (feature, created_at desc)
  where feature is not null;
