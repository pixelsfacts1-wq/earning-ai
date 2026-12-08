-- Performance: one permissive policy per action (avoids the multiple_permissive_policies lint).
drop policy "profiles: read own" on public.profiles;
drop policy "profiles: admins read all" on public.profiles;
drop policy "profiles: update own details" on public.profiles;
drop policy "profiles: admins decide on users" on public.profiles;

-- Read: your own row; approved admins read every row.
create policy "profiles: select own or admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

-- Update: your own row (column grants + guard trigger limit you to full_name, company,
-- intended_use), or, for approved admins, other users' rows (status / decided_* only).
create policy "profiles: update own or admin decides"
  on public.profiles for update to authenticated
  using (
    id = (select auth.uid())
    or ((select private.is_admin()) and role = 'user')
  )
  with check (
    id = (select auth.uid())
    or ((select private.is_admin()) and role = 'user')
  );
