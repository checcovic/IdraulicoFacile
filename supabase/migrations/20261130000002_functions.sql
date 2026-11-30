-- ServiceDue — helper functions, business logic and guards

-- ─── Membership helpers (SECURITY DEFINER to avoid RLS recursion) ───────────
create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_org_role(p_org uuid, p_roles public.member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = auth.uid() and m.role = any (p_roles)
  );
$$;

create or replace function public.is_org_staff(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_org_role(p_org, array['owner', 'admin', 'office']::public.member_role[]);
$$;

create or replace function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_org_role(p_org, array['owner', 'admin']::public.member_role[]);
$$;

create or replace function public.current_technician_id(p_org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select t.id from public.technicians t where t.organization_id = p_org and t.user_id = auth.uid() limit 1;
$$;

create or replace function public.shares_org_with(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members a
    join public.organization_members b on a.organization_id = b.organization_id
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

create or replace function public.rome_today() returns date
language sql stable as $$ select (now() at time zone 'Europe/Rome')::date $$;

-- ─── Plans ──────────────────────────────────────────────────────────────────
create or replace function public.plan_limits(p_plan public.plan_tier)
returns table (max_systems int, max_users int)
language sql immutable as $$
  select case p_plan when 'starter' then 250 when 'professional' then 1500 else 5000 end,
         case p_plan when 'starter' then 1 when 'professional' then 5 else 15 end;
$$;

-- Returns the effective plan if the subscription allows writes, otherwise null.
create or replace function public.org_active_plan(p_org uuid) returns public.plan_tier
language sql stable security definer set search_path = public as $$
  select s.plan from public.subscriptions s
  where s.organization_id = p_org
    and (
      s.status in ('active', 'past_due')
      or (s.status = 'trialing' and coalesce(s.trial_ends_at, now()) > now())
    );
$$;

create or replace function public.enforce_system_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_plan public.plan_tier;
  v_max int;
  v_count int;
begin
  v_plan := public.org_active_plan(new.organization_id);
  if v_plan is null then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001',
      hint = 'Abbonamento non attivo: impossibile aggiungere impianti.';
  end if;
  select max_systems into v_max from public.plan_limits(v_plan);
  select count(*) into v_count from public.systems
    where organization_id = new.organization_id and archived_at is null;
  if v_count >= v_max then
    raise exception 'PLAN_LIMIT_SYSTEMS' using errcode = 'P0001',
      hint = format('Il piano %s consente al massimo %s impianti.', v_plan, v_max);
  end if;
  return new;
end $$;
create trigger systems_plan_limit before insert on public.systems
  for each row execute function public.enforce_system_limit();

create or replace function public.enforce_member_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_plan public.plan_tier;
  v_max int;
  v_count int;
begin
  -- The first member (the owner creating the organization) is always allowed.
  select count(*) into v_count from public.organization_members where organization_id = new.organization_id;
  if v_count = 0 then return new; end if;
  v_plan := public.org_active_plan(new.organization_id);
  if v_plan is null then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  select max_users into v_max from public.plan_limits(v_plan);
  if v_count >= v_max then
    raise exception 'PLAN_LIMIT_USERS' using errcode = 'P0001',
      hint = format('Il piano %s consente al massimo %s utenti.', v_plan, v_max);
  end if;
  return new;
end $$;
create trigger members_plan_limit before insert on public.organization_members
  for each row execute function public.enforce_member_limit();

-- Never leave an organization without an owner.
create or replace function public.protect_last_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if not exists (
      select 1 from public.organization_members
      where organization_id = old.organization_id and role = 'owner' and id <> old.id
    ) then
      -- Allow cascades when the whole organization is being deleted.
      if exists (select 1 from public.organizations where id = old.organization_id) then
        raise exception 'LAST_OWNER' using errcode = 'P0001', hint = 'L''organizzazione deve avere almeno un titolare.';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger members_protect_owner before update or delete on public.organization_members
  for each row execute function public.protect_last_owner();

-- Only owners may grant or revoke the owner role.
create or replace function public.guard_owner_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- service role / migrations
  if (new.role = 'owner' or old.role = 'owner')
     and not public.has_org_role(new.organization_id, array['owner']::public.member_role[]) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger members_guard_owner before update on public.organization_members
  for each row execute function public.guard_owner_role();

-- ─── Tenant consistency: child rows must belong to the same organization ────
create or replace function public.check_same_org() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_ok boolean := true;
  v_tech uuid;
begin
  if tg_table_name = 'properties' then
    v_ok := exists (select 1 from customers where id = new.customer_id and organization_id = new.organization_id);
  elsif tg_table_name = 'systems' then
    v_ok := exists (select 1 from customers where id = new.customer_id and organization_id = new.organization_id)
      and (new.property_id is null or exists (
        select 1 from properties where id = new.property_id and organization_id = new.organization_id and customer_id = new.customer_id));
  elsif tg_table_name in ('generators', 'maintenance_records', 'inspections') then
    v_ok := exists (select 1 from systems where id = new.system_id and organization_id = new.organization_id);
  elsif tg_table_name = 'appointments' then
    v_ok := (new.customer_id is null or exists (select 1 from customers where id = new.customer_id and organization_id = new.organization_id))
      and (new.system_id is null or exists (select 1 from systems where id = new.system_id and organization_id = new.organization_id))
      and (new.maintenance_record_id is null or exists (select 1 from maintenance_records where id = new.maintenance_record_id and organization_id = new.organization_id));
  elsif tg_table_name = 'documents' then
    v_ok := (new.customer_id is null or exists (select 1 from customers where id = new.customer_id and organization_id = new.organization_id))
      and (new.system_id is null or exists (select 1 from systems where id = new.system_id and organization_id = new.organization_id))
      and (new.property_id is null or exists (select 1 from properties where id = new.property_id and organization_id = new.organization_id))
      and split_part(new.storage_path, '/', 1) = new.organization_id::text;
  elsif tg_table_name = 'consent_records' then
    v_ok := exists (select 1 from customers where id = new.customer_id and organization_id = new.organization_id);
  end if;

  if tg_table_name in ('maintenance_records', 'inspections', 'appointments') then
    v_tech := (to_jsonb(new) ->> 'technician_id')::uuid;
    if v_tech is not null then
      v_ok := v_ok and exists (select 1 from technicians where id = v_tech and organization_id = new.organization_id);
    end if;
  end if;

  if not v_ok then
    raise exception 'CROSS_TENANT_REFERENCE' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['properties', 'systems', 'generators', 'maintenance_records', 'inspections',
                           'appointments', 'documents', 'consent_records'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.check_same_org()',
                   t || '_same_org', t);
  end loop;
end $$;

-- organization_id is immutable on every tenant table.
create or replace function public.freeze_org_id() returns trigger
language plpgsql as $$
begin
  if new.organization_id <> old.organization_id then
    raise exception 'ORGANIZATION_IMMUTABLE' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['customers', 'properties', 'technicians', 'systems', 'generators', 'maintenance_records',
                           'inspections', 'appointments', 'documents', 'communication_templates', 'communication_logs',
                           'reminders', 'consent_records', 'import_jobs', 'import_errors', 'import_mappings',
                           'organization_members', 'organization_invitations'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.freeze_org_id()',
                   t || '_freeze_org', t);
  end loop;
end $$;

-- ─── Audit trail ────────────────────────────────────────────────────────────
create or replace function public.write_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb;
  v_old jsonb;
  v_changes jsonb;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    select coalesce(jsonb_object_agg(key, jsonb_build_object('from', v_old -> key, 'to', value)), '{}'::jsonb)
      into v_changes
      from jsonb_each(v_row)
      where key not in ('updated_at') and v_old -> key is distinct from value;
    if v_changes = '{}'::jsonb then return new; end if;
  elsif tg_op = 'DELETE' then
    v_changes := jsonb_build_object('deleted', true);
  else
    v_changes := null;
  end if;

  insert into public.audit_logs (organization_id, actor_id, action, table_name, record_id, changes)
  values (
    (v_row ->> 'organization_id')::uuid,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    (v_row ->> 'id')::uuid,
    v_changes
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['customers', 'properties', 'systems', 'maintenance_records', 'inspections', 'appointments',
                           'documents', 'technicians', 'organization_members', 'communication_templates',
                           'consent_records', 'organization_settings', 'subscriptions'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.write_audit()',
                   t || '_audit', t);
  end loop;
end $$;

-- ─── New auth user → profile ────────────────────────────────────────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Default communication templates ────────────────────────────────────────
create or replace function public.seed_default_templates(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.communication_templates (organization_id, key, channel, purpose, name, subject, body) values
  (p_org, 'reminder_30', 'email', 'service', 'Promemoria 30 giorni prima',
   'Manutenzione del suo impianto: prenoti un appuntamento',
   'Gentile [NOME], le ricordiamo che la manutenzione del suo impianto [IMPIANTO] è prevista per il [DATA]. Per prenotare un appuntamento può contattarci al [TELEFONO] oppure utilizzare il seguente link: [LINK].' || E'\n\n' || 'Cordiali saluti,' || E'\n' || '[AZIENDA]'),
  (p_org, 'reminder_7', 'email', 'service', 'Promemoria 7 giorni prima',
   'La manutenzione del suo impianto è prevista tra una settimana',
   'Gentile [NOME], la manutenzione del suo impianto [IMPIANTO] è prevista per il [DATA]. Se non ha ancora fissato un appuntamento, ci contatti al [TELEFONO] o prenoti qui: [LINK].' || E'\n\n' || '[AZIENDA]'),
  (p_org, 'reminder_0', 'email', 'service', 'Promemoria il giorno della scadenza',
   'Oggi scade la manutenzione del suo impianto',
   'Gentile [NOME], oggi [DATA] scade la manutenzione programmata del suo impianto [IMPIANTO]. Ci contatti al [TELEFONO] o prenoti qui: [LINK].' || E'\n\n' || '[AZIENDA]'),
  (p_org, 'reminder_after_15', 'email', 'service', 'Sollecito 15 giorni dopo la scadenza',
   'Manutenzione del suo impianto non ancora eseguita',
   'Gentile [NOME], risulta che la manutenzione del suo impianto [IMPIANTO], prevista per il [DATA], non sia ancora stata eseguita. Per fissare un appuntamento ci contatti al [TELEFONO] oppure utilizzi il link: [LINK].' || E'\n\n' || '[AZIENDA]')
  on conflict (organization_id, key, channel) do nothing;
end $$;

-- ─── Onboarding: create an organization for the current user ───────────────
create or replace function public.create_organization(p_name text, p_slug text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;
  if (select count(*) from public.organization_members where user_id = v_uid and role = 'owner') >= 3 then
    raise exception 'TOO_MANY_ORGANIZATIONS' using errcode = 'P0001';
  end if;

  insert into public.organizations (name, slug) values (trim(p_name), lower(p_slug)) returning id into v_org;
  insert into public.organization_members (organization_id, user_id, role) values (v_org, v_uid, 'owner');
  insert into public.organization_settings (organization_id) values (v_org);
  insert into public.subscriptions (organization_id, plan, status, trial_ends_at)
    values (v_org, 'professional', 'trialing', now() + interval '14 days');
  perform public.seed_default_templates(v_org);
  return v_org;
end $$;

-- ─── Invitations ────────────────────────────────────────────────────────────
create or replace function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.organization_invitations%rowtype;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select email into v_email from auth.users where id = v_uid;

  select * into v_inv from public.organization_invitations
    where token = p_token and accepted_at is null and expires_at > now()
    for update;
  if not found then raise exception 'INVITATION_INVALID' using errcode = 'P0001'; end if;
  if lower(v_inv.email) <> lower(v_email) then
    raise exception 'INVITATION_EMAIL_MISMATCH' using errcode = 'P0001';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
    values (v_inv.organization_id, v_uid, v_inv.role)
    on conflict (organization_id, user_id) do nothing;

  if v_inv.role = 'technician' or v_inv.create_technician then
    insert into public.technicians (organization_id, user_id, full_name, email)
    values (
      v_inv.organization_id, v_uid,
      coalesce((select full_name from public.profiles where id = v_uid), split_part(v_email, '@', 1)),
      v_email
    )
    on conflict (organization_id, user_id) do nothing;
  end if;

  update public.organization_invitations set accepted_at = now() where id = v_inv.id;
  return v_inv.organization_id;
end $$;

-- ─── Maintenance completion (atomic) ────────────────────────────────────────
-- Marks a deadline as done, updates the system and (if recurring) creates the next deadline
-- using the system interval → category interval → organization default.
create or replace function public.complete_maintenance(
  p_record uuid,
  p_completed_on date,
  p_price numeric default null,
  p_notes text default null,
  p_technician uuid default null,
  p_create_next boolean default true
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_rec public.maintenance_records%rowtype;
  v_sys public.systems%rowtype;
  v_settings public.organization_settings%rowtype;
  v_interval int;
  v_next date;
  v_next_id uuid;
begin
  select * into v_rec from public.maintenance_records where id = p_record for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;

  if not (
    public.is_org_staff(v_rec.organization_id)
    or (public.has_org_role(v_rec.organization_id, array['technician']::public.member_role[])
        and v_rec.technician_id = public.current_technician_id(v_rec.organization_id))
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_rec.status in ('completata', 'annullata') then
    raise exception 'ALREADY_CLOSED' using errcode = 'P0001';
  end if;
  if p_completed_on is null or p_completed_on > public.rome_today() + 1 then
    raise exception 'INVALID_DATE' using errcode = 'P0001';
  end if;
  if p_price is not null and p_price < 0 then
    raise exception 'INVALID_PRICE' using errcode = 'P0001';
  end if;

  update public.maintenance_records set
    status = 'completata',
    completed_on = p_completed_on,
    price = coalesce(p_price, price),
    notes = coalesce(nullif(p_notes, ''), notes),
    technician_id = coalesce(p_technician, technician_id)
  where id = p_record;

  -- Close linked appointments
  update public.appointments set status = 'completato'
    where maintenance_record_id = p_record and status in ('confermato', 'in_corso');

  select * into v_sys from public.systems where id = v_rec.system_id;
  select * into v_settings from public.organization_settings where organization_id = v_rec.organization_id;

  v_interval := coalesce(
    v_sys.maintenance_interval_months,
    nullif(v_settings.interval_by_category ->> v_sys.category::text, '')::int,
    v_settings.default_maintenance_interval_months,
    12
  );

  if p_create_next and v_rec.is_recurring and v_sys.archived_at is null then
    v_next := (p_completed_on + make_interval(months => v_interval))::date;
    insert into public.maintenance_records (organization_id, system_id, due_date, status, technician_id, is_recurring, source)
      values (v_rec.organization_id, v_rec.system_id, v_next, 'programmata', v_rec.technician_id, true, 'auto')
      returning id into v_next_id;
  end if;

  update public.systems set
    last_maintenance_date = greatest(coalesce(last_maintenance_date, p_completed_on), p_completed_on),
    next_maintenance_date = v_next
  where id = v_rec.system_id;

  return v_next_id;
end $$;

-- ─── Rate limiting (fixed window, shared across serverless instances) ──────
create or replace function public.check_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  insert into public.rate_limits as r (key, count, window_start)
  values (p_key, 1, now())
  on conflict (key) do update set
    count = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning count into v_count;
  return v_count <= p_max;
end $$;

-- ─── Reporting ──────────────────────────────────────────────────────────────
-- All views use security_invoker so RLS of the querying user applies.
create or replace view public.maintenance_overview with (security_invoker = true) as
select
  m.id,
  m.organization_id,
  m.system_id,
  s.customer_id,
  m.due_date,
  m.status,
  case
    when m.status in ('completata', 'annullata') then m.status::text
    when m.due_date < public.rome_today() then 'scaduta'
    when m.status = 'da_contattare' then 'da_contattare'
    when m.due_date <= public.rome_today() + coalesce(os.due_soon_days, 30) then 'in_scadenza'
    else 'programmata'
  end as effective_status,
  m.technician_id,
  m.completed_on,
  m.price,
  m.notes,
  m.is_recurring,
  m.source,
  m.created_at,
  s.category,
  s.manufacturer,
  s.model,
  s.circe_code,
  coalesce(c.company_name, trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, ''))) as customer_name,
  c.email as customer_email,
  coalesce(c.mobile, c.phone) as customer_phone,
  coalesce(p.address, c.address) as address,
  coalesce(p.postal_code, c.postal_code) as postal_code,
  coalesce(p.municipality, c.municipality) as municipality,
  coalesce(p.province, c.province) as province,
  p.area,
  t.full_name as technician_name,
  (select a.starts_at from public.appointments a
     where a.maintenance_record_id = m.id and a.status in ('confermato', 'in_corso')
     order by a.starts_at limit 1) as appointment_at
from public.maintenance_records m
join public.systems s on s.id = m.system_id
join public.customers c on c.id = s.customer_id
left join public.properties p on p.id = s.property_id
left join public.technicians t on t.id = m.technician_id
left join public.organization_settings os on os.organization_id = m.organization_id;

create or replace function public.dashboard_stats(p_org uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_today date := public.rome_today();
  v_month_start date := date_trunc('month', v_today)::date;
  v_month_end date := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;
  v_result jsonb;
  v_prev_customers int;
  v_retained int;
  v_due_past int;
  v_done_past int;
begin
  if not public.is_org_member(p_org) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;

  -- Retention: customers served in the previous 12-month window who were served again in the last 12 months.
  select count(distinct s.customer_id) into v_prev_customers
    from maintenance_records m join systems s on s.id = m.system_id
    where m.organization_id = p_org and m.status = 'completata'
      and m.completed_on >= v_today - interval '24 months' and m.completed_on < v_today - interval '12 months';
  select count(distinct s.customer_id) into v_retained
    from maintenance_records m join systems s on s.id = m.system_id
    where m.organization_id = p_org and m.status = 'completata'
      and m.completed_on >= v_today - interval '12 months'
      and s.customer_id in (
        select s2.customer_id from maintenance_records m2 join systems s2 on s2.id = m2.system_id
        where m2.organization_id = p_org and m2.status = 'completata'
          and m2.completed_on >= v_today - interval '24 months' and m2.completed_on < v_today - interval '12 months');

  -- Completion: deadlines that fell due in the last 12 months.
  select count(*) filter (where status <> 'annullata'),
         count(*) filter (where status = 'completata')
    into v_due_past, v_done_past
    from maintenance_records
    where organization_id = p_org and due_date between v_today - interval '12 months' and v_today;

  select jsonb_build_object(
    'customers', (select count(*) from customers where organization_id = p_org and archived_at is null),
    'systems', (select count(*) from systems where organization_id = p_org and archived_at is null),
    'due_this_month', (select count(*) from maintenance_records where organization_id = p_org
                        and status in ('programmata', 'da_contattare') and due_date between greatest(v_month_start, v_today) and v_month_end),
    'overdue', (select count(*) from maintenance_records where organization_id = p_org
                  and status in ('programmata', 'da_contattare') and due_date < v_today),
    'upcoming_appointments', (select count(*) from appointments where organization_id = p_org
                  and status in ('confermato', 'richiesto') and starts_at >= now() and starts_at < now() + interval '14 days'),
    'completed_this_year', (select count(*) from maintenance_records where organization_id = p_org
                  and status = 'completata' and completed_on >= date_trunc('year', v_today)::date),
    'revenue_this_year', (select coalesce(sum(price), 0) from maintenance_records where organization_id = p_org
                  and status = 'completata' and completed_on >= date_trunc('year', v_today)::date),
    'estimated_revenue_12m', (
      select coalesce(sum(coalesce(
        (select m2.price from maintenance_records m2 where m2.system_id = m.system_id and m2.status = 'completata'
           and m2.price is not null order by m2.completed_on desc limit 1),
        nullif(os.default_prices ->> s.category::text, '')::numeric,
        0)), 0)
      from maintenance_records m
      join systems s on s.id = m.system_id
      left join organization_settings os on os.organization_id = m.organization_id
      where m.organization_id = p_org and m.status in ('programmata', 'da_contattare')
        and m.due_date <= v_today + interval '12 months'),
    'retention_rate', case when v_prev_customers > 0 then round(v_retained::numeric * 100 / v_prev_customers, 1) end,
    'completion_rate', case when v_due_past > 0 then round(v_done_past::numeric * 100 / v_due_past, 1) end
  ) into v_result;
  return v_result;
end $$;

create or replace function public.monthly_activity(p_org uuid, p_months int default 12) returns table (
  month date, completed int, revenue numeric, overdue int, due int
)
language sql stable security invoker set search_path = public as $$
  with months as (
    select (date_trunc('month', public.rome_today()) - make_interval(months => g))::date as month
    from generate_series(0, greatest(1, least(p_months, 36)) - 1) g
  )
  select
    mo.month,
    (select count(*)::int from maintenance_records m where m.organization_id = p_org and m.status = 'completata'
       and date_trunc('month', m.completed_on) = mo.month),
    (select coalesce(sum(m.price), 0) from maintenance_records m where m.organization_id = p_org and m.status = 'completata'
       and date_trunc('month', m.completed_on) = mo.month),
    (select count(*)::int from maintenance_records m where m.organization_id = p_org
       and date_trunc('month', m.due_date) = mo.month
       and ((m.status in ('programmata', 'da_contattare') and m.due_date < public.rome_today())
            or (m.status = 'completata' and m.completed_on > m.due_date))),
    (select count(*)::int from maintenance_records m where m.organization_id = p_org and m.status <> 'annullata'
       and date_trunc('month', m.due_date) = mo.month)
  from months mo
  where public.is_org_member(p_org)
  order by mo.month;
$$;
