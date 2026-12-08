-- Earning AI client edition: 6-digit PIN login, one owner per deployment.
--
-- The owner is a normal Supabase Auth user created by the server (src/lib/auth/pin.ts). The
-- server makes its profile role = 'admin', status = 'approved' with the service role. Admins are
-- no longer driven by an ADMIN_EMAILS list, so the email-based sync must not demote the owner:
-- apply_admin_roles() becomes a no-op. Everything else (RLS, is_admin(), guards) is unchanged.

create or replace function private.apply_admin_roles()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- PIN edition: roles are set by the server for the owner account only.
  return;
end;
$$;
revoke all on function private.apply_admin_roles() from public, anon, authenticated;
