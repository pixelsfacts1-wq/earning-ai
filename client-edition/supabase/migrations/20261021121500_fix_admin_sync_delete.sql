-- Fix: Supabase enables safeupdate, which rejects DELETE without a WHERE clause.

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
