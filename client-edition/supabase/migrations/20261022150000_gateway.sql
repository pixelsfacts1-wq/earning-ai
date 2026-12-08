-- Earning AI: API gateway for the other apps (Task 5).
--
-- Security model
--   * public.app_clients: one credential per app (LinkedIn OS, Prospect OS, SEO OS,
--     YouTube Automation, Carousel Maker). Only the SHA-256 hash of the random app token is
--     stored. anon has no privileges; authenticated has SELECT on the metadata columns only
--     (never token_hash) and RLS limits that to approved admins. Only service_role (the
--     gateway's app authentication and scripts/app-token.mjs) reads hashes or writes rows.
--   * public.usage_events: one row per gateway call (feeds the Spend view). No request or
--     response bodies, no keys, no prompts: only provider, app, endpoint, model, feature,
--     units, cost, status and latency. Approved admins read through RLS; nobody else.
--     Inserts come only from the gateway's usage logger with the service role (callers are
--     other servers, so there is no user session whose RLS could apply).
--   * integration_id is ON DELETE SET NULL so spend history survives a disconnect.

-- ---------------------------------------------------------------------------
-- App credentials
-- ---------------------------------------------------------------------------
create table public.app_clients (
  id            uuid primary key default gen_random_uuid(),
  app_slug      text not null unique
                  check (app_slug in ('linkedin-os', 'prospect-os', 'seo-os',
                                      'youtube-automation', 'carousel-maker')),
  token_hash    text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  token_hint    text not null check (char_length(token_hint) <= 60),
  created_at    timestamptz not null default now(),
  rotated_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz
);

comment on table public.app_clients is
  'Per-app gateway credentials. token_hash = sha256(token), readable by service_role only.';

alter table public.app_clients enable row level security;

revoke all on table public.app_clients from public, anon, authenticated;
grant select (id, app_slug, token_hint, created_at, rotated_at, last_used_at, revoked_at)
  on table public.app_clients to authenticated;
grant all on table public.app_clients to service_role;

create policy "app_clients: admins read"
  on public.app_clients for select to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Usage events
-- ---------------------------------------------------------------------------
create table public.usage_events (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  integration_id  uuid references public.integrations (id) on delete set null,
  provider        text not null check (provider in (
                    'openrouter', 'openai', 'anthropic', 'gemini', 'exa', 'apollo',
                    'salesrobot', 'composio', 'resend', 'custom')),
  app_slug        text not null check (app_slug in ('linkedin-os', 'prospect-os', 'seo-os',
                                                    'youtube-automation', 'carousel-maker')),
  endpoint        text not null check (char_length(endpoint) between 1 and 200),
  model           text check (model is null or char_length(model) <= 100),
  feature         text check (feature is null or feature ~ '^[a-z0-9][a-z0-9._:-]{0,59}$'),
  unit            text not null check (unit in ('token', 'search', 'action', 'call', 'credit', 'email')),
  units           numeric(14, 4) not null default 0 check (units >= 0),
  tokens_in       integer check (tokens_in is null or tokens_in >= 0),
  tokens_out      integer check (tokens_out is null or tokens_out >= 0),
  cost_usd        numeric(14, 6) not null default 0 check (cost_usd >= 0),
  cost_source     text not null check (cost_source in ('reported', 'estimated', 'unknown')),
  status          text not null check (status in ('ok', 'error')),
  http_status     smallint check (http_status is null or http_status between 100 and 599),
  latency_ms      integer check (latency_ms is null or latency_ms between 0 and 3600000),
  error_code      text check (error_code is null or error_code ~ '^[a-z_]{1,40}$')
);

comment on table public.usage_events is
  'One row per API gateway call (no bodies, no keys). Inserted by the gateway (service role); admins read.';

create index usage_events_created_at_idx on public.usage_events (created_at desc);
create index usage_events_app_created_idx on public.usage_events (app_slug, created_at desc);
create index usage_events_integration_created_idx on public.usage_events (integration_id, created_at desc);
create index usage_events_provider_created_idx on public.usage_events (provider, created_at desc);

alter table public.usage_events enable row level security;

revoke all on table public.usage_events from public, anon, authenticated;
grant select on table public.usage_events to authenticated;
grant all on table public.usage_events to service_role;

create policy "usage_events: admins read"
  on public.usage_events for select to authenticated
  using ((select private.is_admin()));
