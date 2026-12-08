-- Single login (SSO) for Earning AI tools (LinkedIn OS today; SEO OS, Prospect OS, Carousel Maker,
-- YouTube Automation later). Authorization-code style, server-to-server code exchange:
--
--   * public.app_clients.redirect_uris: the exact callback URLs an app may receive codes on
--     (no wildcards; compared byte for byte in src/lib/sso/*). Written by service_role only
--     (scripts/app-token.mjs redirects <app> <uri...>).
--   * public.sso_codes: one-time codes. purpose 'login' = authorization code (≤ 60 s, bound to
--     app + user + redirect URI), 'logout' = one-time sign-out ticket for /sso/logout (≤ 60 s,
--     bound to app + user). Only the SHA-256 hash of the random code is stored; a code is
--     consumed with a single conditional UPDATE (used_at is null and not expired), so it works once.
--   * public.sso_user_state: signed_out_at per user. Logging out anywhere stamps it; an app session
--     that started before it is no longer active (checked by /api/sso/me).
--
-- Callers are other servers (app token) or Earning AI's own server code, never the browser, so all
-- three are service_role only: anon/authenticated have no privileges, and an explicit restrictive
-- deny-all policy documents that (same pattern as private.admin_emails).

alter table public.app_clients
  add column redirect_uris text[] not null default '{}'
    check (cardinality(redirect_uris) <= 10);

comment on column public.app_clients.redirect_uris is
  'SSO callback URLs this app may receive one-time codes on. Exact match, no wildcards.';

-- ---------------------------------------------------------------------------
-- One-time codes
-- ---------------------------------------------------------------------------
create table public.sso_codes (
  code_hash     text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  purpose       text not null check (purpose in ('login', 'logout')),
  app_slug      text not null check (app_slug in ('linkedin-os', 'prospect-os', 'seo-os',
                                                  'youtube-automation', 'carousel-maker')),
  user_id       uuid not null references auth.users (id) on delete cascade,
  redirect_uri  text check (redirect_uri is null or char_length(redirect_uri) <= 500),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  used_at       timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '2 minutes'),
  check ((purpose = 'login') = (redirect_uri is not null))
);

comment on table public.sso_codes is
  'SSO one-time codes (login) and sign-out tickets (logout). code_hash = sha256(code). service_role only.';

create index sso_codes_user_id_idx on public.sso_codes (user_id);
create index sso_codes_expires_at_idx on public.sso_codes (expires_at);

alter table public.sso_codes enable row level security;
revoke all on table public.sso_codes from public, anon, authenticated;
grant all on table public.sso_codes to service_role;

create policy "sso_codes: no client access"
  on public.sso_codes as restrictive for all to anon, authenticated
  using (false) with check (false);

-- ---------------------------------------------------------------------------
-- Per-user sign-out stamp (ends app sessions that started earlier)
-- ---------------------------------------------------------------------------
create table public.sso_user_state (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  signed_out_at  timestamptz not null default now()
);

comment on table public.sso_user_state is
  'SSO: last sign-out per user. App sessions started before signed_out_at are inactive. service_role only.';

alter table public.sso_user_state enable row level security;
revoke all on table public.sso_user_state from public, anon, authenticated;
grant all on table public.sso_user_state to service_role;

create policy "sso_user_state: no client access"
  on public.sso_user_state as restrictive for all to anon, authenticated
  using (false) with check (false);

-- ---------------------------------------------------------------------------
-- Registered callbacks for LinkedIn OS (production + local backend for development).
-- http://localhost URIs are only honoured while Earning AI itself runs on localhost
-- (src/lib/sso/clients.ts), so production never sends codes to a localhost callback.
-- ---------------------------------------------------------------------------
update public.app_clients
   set redirect_uris = array[
     'https://linkedin-os-app-bhupeesh-p.vercel.app/api/sso/callback',
     'http://localhost:8787/api/sso/callback'
   ]
 where app_slug = 'linkedin-os';
