-- Earning AI: workspace API integrations (Task 3).
--
-- Security model
--   * public.integrations holds the NON-secret settings of each connected API (provider,
--     category, name, base URL, default model, status, last test, "used by" apps).
--     Every approved account may read it (members see statuses); only approved admins may
--     insert / update / delete (RLS + column grants + guard trigger).
--   * public.integration_secrets holds the encrypted key (AES-256-GCM, encrypted and
--     decrypted only in the Next.js server with INTEGRATIONS_ENCRYPTION_KEY, which never
--     reaches the database) plus a masked hint (prefix…last4).
--       - anon: no privileges at all.
--       - authenticated (members AND admins): no SELECT privilege on key_ciphertext, so the
--         ciphertext can never be read through the Data API, not even by an admin's session
--         (guards against accidentally sending it to the browser). Admins may read the hint
--         and write (insert / update / delete) rows through RLS.
--       - service_role only: reads key_ciphertext (server-side test + getIntegrationKey()).
--   * Disconnecting deletes the integration row; the secret row goes with it (ON DELETE
--     CASCADE), so no ciphertext is left behind.

-- ---------------------------------------------------------------------------
-- Helper: approved account (users and admins). Private schema = not exposed as RPC.
-- ---------------------------------------------------------------------------
create or replace function private.is_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and status = 'approved'
  );
$$;
revoke all on function private.is_approved() from public, anon;
grant execute on function private.is_approved() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.integrations (
  id               uuid primary key default gen_random_uuid(),
  provider         text not null check (provider in (
                     'openrouter', 'openai', 'anthropic', 'gemini', 'exa', 'apollo',
                     'salesrobot', 'composio', 'resend', 'custom')),
  category         text not null check (category in (
                     'ai_models', 'lead_data', 'outreach', 'automation', 'email', 'custom')),
  name             text not null check (char_length(btrim(name)) between 1 and 60),
  base_url         text check (base_url is null or (base_url ~ '^https://' and char_length(base_url) <= 300)),
  default_model    text check (default_model is null or default_model ~ '^[A-Za-z0-9._:/@-]{1,100}$'),
  status           text not null default 'not_connected'
                     check (status in ('connected', 'error', 'not_connected')),
  last_tested_at   timestamptz,
  last_test_ms     integer check (last_test_ms is null or last_test_ms between 0 and 600000),
  last_error       text check (last_error is null or char_length(last_error) <= 300),
  last_error_code  text check (last_error_code is null or last_error_code in (
                     'unauthorized', 'forbidden', 'rate_limited', 'timeout', 'unreachable',
                     'blocked', 'bad_response', 'server_error')),
  used_by          text[] not null default '{}'
                     check (used_by <@ array['linkedin-os', 'prospect-os', 'seo-os',
                                             'youtube-automation', 'carousel-maker']::text[]),
  key_saved_at     timestamptz,
  key_saved_by     uuid references public.profiles (id) on delete set null,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint integrations_custom_category check ((provider = 'custom') or (category <> 'custom'))
);

comment on table public.integrations is
  'Workspace API integrations (non-secret settings). Keys live encrypted in integration_secrets.';

-- One row per built-in provider; custom APIs are unique by name.
create unique index integrations_builtin_provider_uidx on public.integrations (provider)
  where provider <> 'custom';
create unique index integrations_custom_name_uidx on public.integrations (lower(btrim(name)))
  where provider = 'custom';
create index integrations_key_saved_by_idx on public.integrations (key_saved_by);
create index integrations_created_by_idx on public.integrations (created_by);

create table public.integration_secrets (
  integration_id  uuid primary key references public.integrations (id) on delete cascade,
  key_ciphertext  text not null check (key_ciphertext ~ '^v1\.' and char_length(key_ciphertext) <= 4096),
  key_hint        text not null check (char_length(key_hint) <= 40),
  updated_at      timestamptz not null default now()
);

comment on table public.integration_secrets is
  'AES-256-GCM ciphertext of each integration key (server-side key). key_ciphertext is readable by service_role only.';

alter table public.integrations enable row level security;
alter table public.integration_secrets enable row level security;

-- ---------------------------------------------------------------------------
-- Privileges: deny by default, then grant the minimum.
-- ---------------------------------------------------------------------------
revoke all on table public.integrations from public, anon, authenticated;
grant select on table public.integrations to authenticated;
grant insert (id, provider, category, name, base_url, default_model, status, last_tested_at,
              last_test_ms, last_error, last_error_code, used_by, key_saved_at, key_saved_by,
              created_by)
  on table public.integrations to authenticated;
grant update (name, category, base_url, default_model, status, last_tested_at, last_test_ms,
              last_error, last_error_code, used_by, key_saved_at, key_saved_by)
  on table public.integrations to authenticated;
grant delete on table public.integrations to authenticated;
grant all on table public.integrations to service_role;

revoke all on table public.integration_secrets from public, anon, authenticated;
-- No SELECT on key_ciphertext for authenticated: the column is write-only through the API.
grant select (integration_id, key_hint, updated_at) on table public.integration_secrets to authenticated;
grant insert (integration_id, key_ciphertext, key_hint) on table public.integration_secrets to authenticated;
grant update (key_ciphertext, key_hint) on table public.integration_secrets to authenticated;
grant delete on table public.integration_secrets to authenticated;
grant all on table public.integration_secrets to service_role;

-- ---------------------------------------------------------------------------
-- RLS policies (one permissive policy per action)
-- ---------------------------------------------------------------------------
create policy "integrations: approved read"
  on public.integrations for select to authenticated
  using ((select private.is_approved()));

create policy "integrations: admins insert"
  on public.integrations for insert to authenticated
  with check ((select private.is_admin()));

create policy "integrations: admins update"
  on public.integrations for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "integrations: admins delete"
  on public.integrations for delete to authenticated
  using ((select private.is_admin()));

create policy "integration_secrets: admins read hint"
  on public.integration_secrets for select to authenticated
  using ((select private.is_admin()));

create policy "integration_secrets: admins insert"
  on public.integration_secrets for insert to authenticated
  with check ((select private.is_admin()));

create policy "integration_secrets: admins update"
  on public.integration_secrets for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "integration_secrets: admins delete"
  on public.integration_secrets for delete to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Guard triggers: server-stamped audit columns, immutable provider.
-- ---------------------------------------------------------------------------
create or replace function private.guard_integration_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if current_user in ('authenticated', 'anon') then
      new.created_by := (select auth.uid());
      if new.key_saved_at is not null then
        new.key_saved_at := now();
        new.key_saved_by := (select auth.uid());
      end if;
    end if;
  else
    if new.provider is distinct from old.provider
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at
       or new.created_by is distinct from old.created_by then
      raise exception 'permission denied: protected integration column' using errcode = '42501';
    end if;
    if current_user in ('authenticated', 'anon')
       and new.key_saved_at is distinct from old.key_saved_at then
      new.key_saved_at := now();
      new.key_saved_by := (select auth.uid());
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger integrations_guard_columns
  before insert or update on public.integrations
  for each row execute function private.guard_integration_columns();

create or replace function private.touch_integration_secret()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.integration_id is distinct from old.integration_id then
    raise exception 'permission denied: protected secret column' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger integration_secrets_touch
  before insert or update on public.integration_secrets
  for each row execute function private.touch_integration_secret();
