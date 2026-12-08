-- Earning AI: profiles, admin email list, RLS, and access-decision RPC.
--
-- Security model
--   * public.profiles is 1:1 with auth.users and is created only by a trigger.
--   * Signed-in users can read their own profile and update only full_name,
--     company and intended_use. role / status / decided_* / email can never be
--     changed through the API by a normal user (column grants + guard trigger).
--   * Admins (role = 'admin' and status = 'approved') can read every profile and
--     approve / reject through public.decide_access_request().
--   * Admin emails live in private.admin_emails (schema not exposed by the API,
--     RLS on, no policies). The Next.js server syncs ADMIN_EMAILS into it with the
--     service role via public.sync_admin_emails().
--   * A listed email becomes admin only once its email is confirmed. At that
--     moment the password chosen at sign-up is replaced with a random one, so a
--     person who pre-registered the admin's address cannot keep a working
--     password: the admin sets their password through the reset-password email.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null,
  full_name     text not null check (char_length(full_name) between 1 and 80),
  company       text check (company is null or char_length(company) <= 120),
  intended_use  text not null check (char_length(intended_use) <= 500),
  role          text not null default 'user' check (role in ('user', 'admin')),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid references public.profiles (id) on delete set null
);

comment on table public.profiles is 'One row per auth user. role/status are server-controlled.';

create index profiles_status_created_at_idx on public.profiles (status, created_at desc);
create index profiles_decided_by_idx on public.profiles (decided_by);

create table private.admin_emails (
  email      text primary key check (email = lower(email)),
  synced_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table private.admin_emails enable row level security;

-- ---------------------------------------------------------------------------
-- Privileges: deny by default, then grant the minimum.
-- ---------------------------------------------------------------------------
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, company, intended_use) on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

revoke all on table private.admin_emails from public, anon, authenticated;
grant all on table private.admin_emails to service_role;

-- ---------------------------------------------------------------------------
-- Helpers (private schema: callable from policies, not exposed as RPC)
-- ---------------------------------------------------------------------------
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and status = 'approved'
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated, service_role;

create or replace function private.is_admin_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.admin_emails where email = lower(p_email));
$$;
revoke all on function private.is_admin_email(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS policies
-- ---------------------------------------------------------------------------
create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: admins read all"
  on public.profiles for select to authenticated
  using ((select private.is_admin()));

create policy "profiles: update own details"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No insert / delete policies: rows are created by trigger and removed by cascade.

-- ---------------------------------------------------------------------------
-- Guard: protected columns can only change through privileged roles
-- (postgres / service_role, i.e. the SECURITY DEFINER functions below).
-- Defense in depth on top of the column grants.
-- ---------------------------------------------------------------------------
create or replace function private.guard_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.id is distinct from old.id
    or new.email is distinct from old.email
    or new.role is distinct from old.role
    or new.status is distinct from old.status
    or new.created_at is distinct from old.created_at
    or new.decided_at is distinct from old.decided_at
    or new.decided_by is distinct from old.decided_by
  ) then
    raise exception 'permission denied: protected profile column'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_columns
  before update on public.profiles
  for each row execute function private.guard_profile_columns();

-- ---------------------------------------------------------------------------
-- Admin role sync (set-based, idempotent)
-- ---------------------------------------------------------------------------
create or replace function private.apply_admin_roles()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Promote confirmed accounts whose email is listed.
  update public.profiles p
     set role = 'admin',
         status = 'approved',
         decided_at = coalesce(p.decided_at, now())
    from auth.users u
   where u.id = p.id
     and u.email_confirmed_at is not null
     and private.is_admin_email(u.email)
     and (p.role <> 'admin' or p.status <> 'approved');

  -- Demote admins whose email is no longer listed (or no longer confirmed).
  -- They keep their current status; an admin can reject them separately.
  update public.profiles p
     set role = 'user'
    from auth.users u
   where u.id = p.id
     and p.role = 'admin'
     and (u.email_confirmed_at is null or not private.is_admin_email(u.email));
end;
$$;
revoke all on function private.apply_admin_roles() from public, anon, authenticated;

-- Called by the Next.js server (service role) with the parsed ADMIN_EMAILS list.
create or replace function public.sync_admin_emails(emails text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_new uuid[];
begin
  -- Accounts that will gain admin through this sync (confirmed, not yet admin).
  select coalesce(array_agg(u.id), '{}') into v_new
    from auth.users u
    join public.profiles p on p.id = u.id
   where u.email_confirmed_at is not null
     and lower(u.email) = any (select lower(trim(e)) from unnest(emails) e)
     and p.role <> 'admin';

  delete from private.admin_emails where true;
  insert into private.admin_emails (email)
  select distinct lower(trim(e)) from unnest(emails) e
   where trim(e) <> '' and position('@' in e) > 1;
  get diagnostics v_count = row_count;

  -- An account promoted after the fact may hold a password or sessions created by
  -- whoever registered the address. Reset both; the admin uses "Forgot password".
  if array_length(v_new, 1) > 0 then
    update auth.users
       set encrypted_password = extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf'))
     where id = any (v_new);
    delete from auth.sessions where user_id = any (v_new);
  end if;

  perform private.apply_admin_roles();
  return v_count;
end;
$$;
revoke all on function public.sync_admin_emails(text[]) from public, anon, authenticated;
grant execute on function public.sync_admin_emails(text[]) to service_role;

-- ---------------------------------------------------------------------------
-- auth.users triggers
-- ---------------------------------------------------------------------------
-- Create the profile from sign-up metadata. Never reads role/status from metadata.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := left(btrim(coalesce(meta ->> 'full_name', '')), 80);
  v_company text := nullif(left(btrim(coalesce(meta ->> 'company', '')), 120), '');
  v_use text := left(btrim(coalesce(meta ->> 'intended_use', '')), 500);
begin
  if v_name = '' then
    v_name := split_part(coalesce(new.email, 'user'), '@', 1);
  end if;
  insert into public.profiles (id, email, full_name, company, intended_use)
  values (new.id, lower(coalesce(new.email, '')), v_name, v_company, v_use);
  perform private.apply_admin_roles();
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- When a listed email is confirmed, discard the sign-up password (see header).
create or replace function private.scrub_admin_password_on_confirm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email_confirmed_at is not null
     and (old.email_confirmed_at is null or new.email is distinct from old.email)
     and private.is_admin_email(new.email)
     and not exists (select 1 from public.profiles where id = new.id and role = 'admin') then
    new.encrypted_password := extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf'));
  end if;
  return new;
end;
$$;
revoke all on function private.scrub_admin_password_on_confirm() from public, anon, authenticated;

create trigger on_auth_user_confirm_scrub
  before update of email_confirmed_at, email on auth.users
  for each row execute function private.scrub_admin_password_on_confirm();

-- Keep profile email in sync and re-evaluate admin role on confirm / email change.
create or replace function private.handle_user_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = lower(coalesce(new.email, '')) where id = new.id;
  end if;
  perform private.apply_admin_roles();
  return new;
end;
$$;
revoke all on function private.handle_user_updated() from public, anon, authenticated;

create trigger on_auth_user_updated
  after update of email_confirmed_at, email on auth.users
  for each row execute function private.handle_user_updated();

-- ---------------------------------------------------------------------------
-- Admin decision RPC (used by Agent 3 through src/lib/admin.ts)
-- ---------------------------------------------------------------------------
create or replace function public.decide_access_request(target uuid, decision text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles;
begin
  if not private.is_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if decision not in ('approved', 'rejected') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  if target = (select auth.uid()) then
    raise exception 'cannot decide on your own account' using errcode = '42501';
  end if;

  update public.profiles
     set status = decision,
         decided_at = now(),
         decided_by = (select auth.uid())
   where id = target
     and role = 'user'
  returning * into v_row;

  if v_row.id is null then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;
revoke all on function public.decide_access_request(uuid, text) from public, anon;
grant execute on function public.decide_access_request(uuid, text) to authenticated;
