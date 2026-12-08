-- KPI Tracker (Figma "All-in-one-ai" > "KPI Traker" page: v1 548:19617 + v2 additions 615:21241).
--
-- One shared CRM for the whole Earning AI team. Security model
--   * Every table has RLS. Only approved accounts (profiles.status = 'approved') can read or write.
--   * Leads, notes, follow-ups, appointments and templates are shared by the team.
--   * Payments (earnings): admins see all; members see payments they own, created, or whose lead
--     they own.
--   * Deleting leads and changing settings is admin only.
--   * Notifications are private to their recipient. @mention notifications are created by a
--     trigger (security definer) so a member cannot write into someone else's inbox directly.
--   * public.kpi_team() exposes only id / name / email / role of approved teammates (profiles
--     RLS lets members read only their own row), for owner pickers and @mentions.

-- ---------------------------------------------------------------------------
-- Helpers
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

create or replace function private.kpi_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.kpi_touch_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.kpi_leads (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(btrim(name)) between 1 and 120),
  company           text check (company is null or char_length(company) <= 160),
  title             text check (title is null or char_length(title) <= 160),
  phone             text check (phone is null or char_length(phone) <= 40),
  email             text check (email is null or char_length(email) <= 254),
  website           text check (website is null or char_length(website) <= 300),
  location          text check (location is null or char_length(location) <= 160),
  source            text not null default 'manual'
                    check (source in ('website', 'indiamart', 'linkedin', 'meta', 'youtube', 'referral', 'manual')),
  source_detail     text check (source_detail is null or char_length(source_detail) <= 300),
  stage             text not null default 'new'
                    check (stage in ('new', 'contacted', 'appointment', 'visited', 'quote', 'won', 'lost')),
  service           text check (service is null or char_length(service) <= 120),
  expected_value    numeric(14, 2) check (expected_value is null or expected_value >= 0),
  tags              text[] not null default '{}' check (cardinality(tags) <= 20),
  lost_reason       text check (lost_reason is null or char_length(lost_reason) <= 300),
  form_answers      jsonb,
  owner_id          uuid references public.profiles (id) on delete set null,
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  last_activity_at  timestamptz not null default now(),
  first_reply_at    timestamptz
);
create index kpi_leads_created_at_idx on public.kpi_leads (created_at desc);
create index kpi_leads_stage_idx on public.kpi_leads (stage);
create index kpi_leads_owner_idx on public.kpi_leads (owner_id);
create index kpi_leads_created_by_idx on public.kpi_leads (created_by);
create index kpi_leads_phone_idx on public.kpi_leads (phone);

create table public.kpi_activities (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.kpi_leads (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  kind        text not null check (kind in (
                'note', 'comment', 'call', 'whatsapp', 'email', 'meeting', 'quote', 'stage',
                'payment', 'follow_up', 'appointment', 'visit', 'created')),
  body        text check (body is null or char_length(body) <= 4000),
  mentions    uuid[] not null default '{}' check (cardinality(mentions) <= 20),
  meta        jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index kpi_activities_lead_idx on public.kpi_activities (lead_id, created_at desc);
create index kpi_activities_author_idx on public.kpi_activities (author_id);

create table public.kpi_follow_ups (
  id             uuid primary key default gen_random_uuid(),
  lead_id        uuid not null references public.kpi_leads (id) on delete cascade,
  owner_id       uuid references public.profiles (id) on delete set null,
  type           text not null default 'call' check (type in ('call', 'whatsapp', 'email', 'payment', 'meeting', 'other')),
  title          text not null check (char_length(btrim(title)) between 1 and 300),
  due_at         timestamptz not null,
  status         text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  snoozed_until  timestamptz,
  snooze_count   integer not null default 0 check (snooze_count >= 0),
  outcome        text check (outcome is null or char_length(outcome) <= 80),
  comment        text check (comment is null or char_length(comment) <= 4000),
  completed_at   timestamptz,
  completed_by   uuid references public.profiles (id) on delete set null,
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now()
);
create index kpi_follow_ups_open_idx on public.kpi_follow_ups (status, due_at);
create index kpi_follow_ups_owner_idx on public.kpi_follow_ups (owner_id, status);
create index kpi_follow_ups_lead_idx on public.kpi_follow_ups (lead_id);
create index kpi_follow_ups_completed_by_idx on public.kpi_follow_ups (completed_by);
create index kpi_follow_ups_created_by_idx on public.kpi_follow_ups (created_by);

create table public.kpi_payments (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.kpi_leads (id) on delete cascade,
  owner_id     uuid references public.profiles (id) on delete set null,
  service      text check (service is null or char_length(service) <= 120),
  amount       numeric(14, 2) not null check (amount > 0),
  due_date     date,
  status       text not null default 'pending' check (status in ('pending', 'received')),
  received_at  date,
  method       text check (method is null or char_length(method) <= 40),
  reference    text check (reference is null or char_length(reference) <= 120),
  note         text check (note is null or char_length(note) <= 2000),
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  check (status = 'pending' or received_at is not null)
);
create index kpi_payments_lead_idx on public.kpi_payments (lead_id);
create index kpi_payments_owner_idx on public.kpi_payments (owner_id);
create index kpi_payments_created_by_idx on public.kpi_payments (created_by);
create index kpi_payments_status_idx on public.kpi_payments (status, due_date);

create table public.kpi_appointments (
  id              uuid primary key default gen_random_uuid(),
  lead_id         uuid not null references public.kpi_leads (id) on delete cascade,
  kind            text not null default 'factory_visit' check (kind in ('factory_visit', 'video_call', 'phone_call', 'meeting')),
  starts_at       timestamptz not null,
  duration_min    integer not null default 60 check (duration_min between 5 and 600),
  location        text check (location is null or char_length(location) <= 200),
  host_id         uuid references public.profiles (id) on delete set null,
  visitors        integer check (visitors is null or visitors between 0 and 100),
  samples         text check (samples is null or char_length(samples) <= 200),
  outcome         text check (outcome is null or outcome in ('won', 'lost', 'follow_up', 'no_show')),
  outcome_note    text check (outcome_note is null or char_length(outcome_note) <= 4000),
  expected_value  numeric(14, 2) check (expected_value is null or expected_value >= 0),
  lost_reason     text check (lost_reason is null or char_length(lost_reason) <= 120),
  next_step       text check (next_step is null or char_length(next_step) <= 200),
  next_step_date  date,
  remind_lead     boolean not null default true,
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now()
);
create index kpi_appointments_starts_idx on public.kpi_appointments (starts_at);
create index kpi_appointments_lead_idx on public.kpi_appointments (lead_id);
create index kpi_appointments_host_idx on public.kpi_appointments (host_id);
create index kpi_appointments_created_by_idx on public.kpi_appointments (created_by);

create table public.kpi_settings (
  id                     integer primary key default 1 check (id = 1),
  reminder_interval_min  integer not null default 5 check (reminder_interval_min in (2, 5, 10, 15)),
  remind_offset_min      integer not null default 0 check (remind_offset_min in (-10, 0, 5)),
  quiet_start            time not null default '21:00',
  quiet_end              time not null default '09:00',
  sound                  boolean not null default true,
  browser_notify         boolean not null default true,
  whatsapp_owner         boolean not null default true,
  notify_admin           boolean not null default false,
  pay_remind_owner       boolean not null default true,
  pay_email_client       boolean not null default false,
  require_visit_notes    boolean not null default true,
  require_close_reason   boolean not null default true,
  remind_missing_outcome boolean not null default true,
  round_robin            boolean not null default false,
  merge_duplicates       boolean not null default true,
  whatsapp_autoreply     boolean not null default false,
  track_opens            boolean not null default true,
  auto_follow_up_days    integer not null default 2 check (auto_follow_up_days between 0 and 30),
  signature              text check (signature is null or char_length(signature) <= 500),
  monthly_targets        jsonb not null default '{}',
  updated_at             timestamptz not null default now(),
  updated_by             uuid references public.profiles (id) on delete set null
);
insert into public.kpi_settings (id) values (1) on conflict do nothing;
create index kpi_settings_updated_by_idx on public.kpi_settings (updated_by);

create table public.kpi_email_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  subject     text not null check (char_length(subject) between 1 and 200),
  body        text not null check (char_length(body) between 1 and 5000),
  used_for    text not null default 'follow_up' check (used_for in ('payment', 'follow_up', 'appointment', 'new_lead', 'other')),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index kpi_email_templates_created_by_idx on public.kpi_email_templates (created_by);

create table public.kpi_notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('mention', 'follow_up', 'payment', 'lead', 'system')),
  title       text not null check (char_length(title) <= 200),
  body        text check (body is null or char_length(body) <= 500),
  lead_id     uuid references public.kpi_leads (id) on delete cascade,
  actor_id    uuid references public.profiles (id) on delete set null,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index kpi_notifications_user_idx on public.kpi_notifications (user_id, created_at desc);
create index kpi_notifications_lead_idx on public.kpi_notifications (lead_id);
create index kpi_notifications_actor_idx on public.kpi_notifications (actor_id);

-- Starter templates (Figma 27 "Settings · Email & templates").
insert into public.kpi_email_templates (name, subject, body, used_for, created_by) values
  ('Payment reminder', '{{first_name}}, quick reminder for {{due_date}}',
   E'Hi {{first_name}},\n\nThanks again for choosing our {{service}}. As we discussed, the payment of {{amount}} is due on {{due_date}}.\n\nThanks,\n{{my_name}}', 'payment', null),
  ('Proposal follow-up', 'Any questions on the proposal, {{first_name}}?',
   E'Hi {{first_name}},\n\nJust checking in on the proposal I sent for {{service}}. Happy to walk you through it on a quick call.\n\nThanks,\n{{my_name}}', 'follow_up', null),
  ('Meeting confirmation', 'See you soon, {{first_name}}',
   E'Hi {{first_name}},\n\nConfirming our meeting. Reply here if the time no longer works.\n\nThanks,\n{{my_name}}', 'appointment', null),
  ('Thank you after payment', 'Received, thank you {{first_name}}!',
   E'Hi {{first_name}},\n\nWe have received your payment of {{amount}}. Thank you! We will start on {{service}} right away.\n\nThanks,\n{{my_name}}', 'payment', null),
  ('New lead first touch', 'Thanks for reaching out, {{first_name}}',
   E'Hi {{first_name}},\n\nThanks for your interest. When is a good time for a short call this week?\n\nThanks,\n{{my_name}}', 'new_lead', null);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger kpi_leads_touch before update on public.kpi_leads
  for each row execute function private.kpi_touch_updated_at();
create trigger kpi_templates_touch before update on public.kpi_email_templates
  for each row execute function private.kpi_touch_updated_at();

-- New activity: bump the lead's last activity, record the first reply, notify @mentions.
create or replace function private.kpi_after_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead_name text;
  v_actor_name text;
begin
  update public.kpi_leads
     set last_activity_at = new.created_at,
         first_reply_at = case
           when first_reply_at is null and new.kind in ('call', 'whatsapp', 'email', 'meeting', 'note', 'follow_up')
           then new.created_at else first_reply_at end
   where id = new.lead_id;

  if cardinality(new.mentions) > 0 then
    select name into v_lead_name from public.kpi_leads where id = new.lead_id;
    select coalesce(nullif(btrim(full_name), ''), email) into v_actor_name from public.profiles where id = new.author_id;
    insert into public.kpi_notifications (user_id, kind, title, body, lead_id, actor_id)
    select p.id, 'mention', coalesce(v_actor_name, 'A teammate') || ' mentioned you',
           left(coalesce(new.body, ''), 300) || ' · ' || coalesce(v_lead_name, ''), new.lead_id, new.author_id
      from public.profiles p
     where p.id = any (new.mentions) and p.status = 'approved' and p.id <> new.author_id;
  end if;
  return new;
end;
$$;
revoke all on function private.kpi_after_activity() from public, anon, authenticated;
create trigger kpi_activities_after_insert after insert on public.kpi_activities
  for each row execute function private.kpi_after_activity();

-- Authors are always the caller (no posting as someone else).
create or replace function private.kpi_stamp_author()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.author_id := (select auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function private.kpi_stamp_author() from public, anon, authenticated;
create trigger kpi_activities_stamp before insert on public.kpi_activities
  for each row execute function private.kpi_stamp_author();

-- ---------------------------------------------------------------------------
-- Team list for owner pickers and @mentions
-- ---------------------------------------------------------------------------
create or replace function public.kpi_team()
returns table (id uuid, full_name text, email text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.email, p.role
    from public.profiles p
   where p.status = 'approved' and (select private.is_approved())
   order by p.full_name;
$$;
revoke all on function public.kpi_team() from public, anon;
grant execute on function public.kpi_team() to authenticated;

-- ---------------------------------------------------------------------------
-- Privileges + RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['kpi_leads', 'kpi_activities', 'kpi_follow_ups', 'kpi_payments',
                           'kpi_appointments', 'kpi_settings', 'kpi_email_templates', 'kpi_notifications']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

grant select, insert, update, delete on public.kpi_leads, public.kpi_activities, public.kpi_follow_ups,
  public.kpi_payments, public.kpi_appointments, public.kpi_email_templates to authenticated;
grant select, update on public.kpi_settings to authenticated;
grant select, update (read_at), delete on public.kpi_notifications to authenticated;

-- Leads
create policy kpi_leads_select on public.kpi_leads for select to authenticated using ((select private.is_approved()));
create policy kpi_leads_insert on public.kpi_leads for insert to authenticated with check ((select private.is_approved()));
create policy kpi_leads_update on public.kpi_leads for update to authenticated
  using ((select private.is_approved())) with check ((select private.is_approved()));
create policy kpi_leads_delete on public.kpi_leads for delete to authenticated using ((select private.is_admin()));

-- Activities: team-readable; edit/delete your own (admins any).
create policy kpi_activities_select on public.kpi_activities for select to authenticated using ((select private.is_approved()));
create policy kpi_activities_insert on public.kpi_activities for insert to authenticated with check ((select private.is_approved()));
create policy kpi_activities_update on public.kpi_activities for update to authenticated
  using ((select private.is_approved()) and (author_id = (select auth.uid()) or (select private.is_admin())))
  with check ((select private.is_approved()) and (author_id = (select auth.uid()) or (select private.is_admin())));
create policy kpi_activities_delete on public.kpi_activities for delete to authenticated
  using ((select private.is_approved()) and (author_id = (select auth.uid()) or (select private.is_admin())));

-- Follow-ups and appointments: shared by the team.
create policy kpi_follow_ups_select on public.kpi_follow_ups for select to authenticated using ((select private.is_approved()));
create policy kpi_follow_ups_insert on public.kpi_follow_ups for insert to authenticated with check ((select private.is_approved()));
create policy kpi_follow_ups_update on public.kpi_follow_ups for update to authenticated
  using ((select private.is_approved())) with check ((select private.is_approved()));
create policy kpi_follow_ups_delete on public.kpi_follow_ups for delete to authenticated using ((select private.is_admin()));

create policy kpi_appointments_select on public.kpi_appointments for select to authenticated using ((select private.is_approved()));
create policy kpi_appointments_insert on public.kpi_appointments for insert to authenticated with check ((select private.is_approved()));
create policy kpi_appointments_update on public.kpi_appointments for update to authenticated
  using ((select private.is_approved())) with check ((select private.is_approved()));
create policy kpi_appointments_delete on public.kpi_appointments for delete to authenticated using ((select private.is_admin()));

-- Payments: admins everything; members their own (owner, creator, or lead owner).
create or replace function private.kpi_can_see_payment(p_owner uuid, p_created_by uuid, p_lead uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.is_approved()) and (
    (select private.is_admin())
    or p_owner = (select auth.uid())
    or p_created_by = (select auth.uid())
    or exists (select 1 from public.kpi_leads l where l.id = p_lead and l.owner_id = (select auth.uid()))
  );
$$;
revoke all on function private.kpi_can_see_payment(uuid, uuid, uuid) from public, anon;
grant execute on function private.kpi_can_see_payment(uuid, uuid, uuid) to authenticated, service_role;

create policy kpi_payments_select on public.kpi_payments for select to authenticated
  using (private.kpi_can_see_payment(owner_id, created_by, lead_id));
create policy kpi_payments_insert on public.kpi_payments for insert to authenticated with check ((select private.is_approved()));
create policy kpi_payments_update on public.kpi_payments for update to authenticated
  using (private.kpi_can_see_payment(owner_id, created_by, lead_id))
  with check (private.kpi_can_see_payment(owner_id, created_by, lead_id));
create policy kpi_payments_delete on public.kpi_payments for delete to authenticated using ((select private.is_admin()));

-- Settings: team-readable, admin-writable.
create policy kpi_settings_select on public.kpi_settings for select to authenticated using ((select private.is_approved()));
create policy kpi_settings_update on public.kpi_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Templates: team-readable; anyone approved can add; edit/delete own (admins any).
create policy kpi_templates_select on public.kpi_email_templates for select to authenticated using ((select private.is_approved()));
create policy kpi_templates_insert on public.kpi_email_templates for insert to authenticated with check ((select private.is_approved()));
create policy kpi_templates_update on public.kpi_email_templates for update to authenticated
  using ((select private.is_approved()) and (created_by = (select auth.uid()) or (select private.is_admin())))
  with check ((select private.is_approved()) and (created_by = (select auth.uid()) or (select private.is_admin())));
create policy kpi_templates_delete on public.kpi_email_templates for delete to authenticated
  using ((select private.is_approved()) and (created_by = (select auth.uid()) or (select private.is_admin())));

-- Notifications: only your own. Rows are created by the activity trigger.
create policy kpi_notifications_select on public.kpi_notifications for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_approved()));
create policy kpi_notifications_update on public.kpi_notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy kpi_notifications_delete on public.kpi_notifications for delete to authenticated
  using (user_id = (select auth.uid()));
