-- Security advisor: avoid a SECURITY DEFINER function callable by `authenticated`.
-- decide_access_request now runs as the caller (SECURITY INVOKER). Admin decisions are
-- enforced by the database itself:
--   * column grant: authenticated may update status / decided_at / decided_by (plus the
--     three self-service columns granted earlier) — never role, email, id, created_at;
--   * RLS: only approved admins match the "admins decide" policy, only on role = 'user'
--     rows that are not their own;
--   * guard trigger: status / decided_* may change only when the caller is an approved
--     admin, on someone else's row, stamping decided_by = caller and a final status.

grant update (status, decided_at, decided_by) on table public.profiles to authenticated;

create policy "profiles: admins decide on users"
  on public.profiles for update to authenticated
  using ((select private.is_admin()) and role = 'user' and id <> (select auth.uid()))
  with check ((select private.is_admin()) and role = 'user' and id <> (select auth.uid()));

create or replace function private.guard_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if current_user not in ('authenticated', 'anon') then
    return new; -- postgres / service_role / supabase_auth_admin (triggers, server jobs)
  end if;

  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.created_at is distinct from old.created_at then
    raise exception 'permission denied: protected profile column' using errcode = '42501';
  end if;

  if new.status is distinct from old.status
     or new.decided_at is distinct from old.decided_at
     or new.decided_by is distinct from old.decided_by then
    if not private.is_admin()
       or old.id = v_uid
       or old.role <> 'user'
       or new.status not in ('approved', 'rejected')
       or new.decided_by is distinct from v_uid then
      raise exception 'permission denied: protected profile column' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.decide_access_request(target uuid, decision text)
returns public.profiles
language plpgsql
security invoker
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

-- private.admin_emails is server-only: make the deny-all intent explicit.
create policy "admin_emails: no client access"
  on private.admin_emails as restrictive for all to anon, authenticated
  using (false) with check (false);
