-- ServiceDue — core schema
-- Multi-tenant: every business table carries organization_id and is protected by RLS (see 0002).

-- Supabase keeps extensions in the "extensions" schema; reference their objects explicitly.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- ─── Enums ──────────────────────────────────────────────────────────────────
create type public.member_role as enum ('owner', 'admin', 'office', 'technician');

create type public.system_category as enum (
  'caldaia_gas', 'caldaia_condensazione', 'pompa_di_calore', 'climatizzatore',
  'sistema_ibrido', 'caldaia_biomassa', 'solare_termico', 'altro'
);

-- Stored maintenance status. "in_scadenza" and "scaduta" are derived from due_date
-- in the maintenance_overview view so they can never be stale.
create type public.maintenance_status as enum ('programmata', 'da_contattare', 'completata', 'annullata');
create type public.inspection_status as enum ('programmato', 'completato', 'annullato');
create type public.appointment_status as enum ('richiesto', 'confermato', 'in_corso', 'completato', 'annullato');
create type public.comm_channel as enum ('email', 'whatsapp', 'sms');
create type public.comm_purpose as enum ('service', 'marketing');
create type public.comm_status as enum ('queued', 'sent', 'delivered', 'failed', 'skipped', 'bounced');
create type public.import_status as enum ('parsed', 'importing', 'completed', 'failed');
create type public.document_category as enum (
  'libretto_impianto', 'rapporto_manutenzione', 'rapporto_efficienza', 'dichiarazione_conformita',
  'manuale_installazione', 'foto', 'garanzia', 'altro'
);
create type public.plan_tier as enum ('starter', 'professional', 'business');
create type public.subscription_status as enum (
  'trialing', 'active', 'past_due', 'canceled', 'incomplete', 'incomplete_expired', 'unpaid', 'paused'
);

-- ─── Generic updated_at trigger ─────────────────────────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ─── Organizations & membership ─────────────────────────────────────────────
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  vat_number text,
  tax_code text,
  address text,
  postal_code text,
  municipality text,
  province text,
  phone text,
  email text,
  pec text,
  logo_path text,
  brand_color text check (brand_color is null or brand_color ~ '^#[0-9a-fA-F]{6}$'),
  booking_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  locale text not null default 'it' check (locale in ('it', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'office',
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id);

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.member_role not null default 'office' check (role <> 'owner'),
  -- 244 bits of randomness from two v4 UUIDs (gen_random_uuid is built into Postgres, no extension needed)
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  invited_by uuid references auth.users (id) on delete set null,
  create_technician boolean not null default false,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index organization_invitations_org_idx on public.organization_invitations (organization_id);

create table public.organization_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  timezone text not null default 'Europe/Rome',
  locale text not null default 'it' check (locale in ('it', 'en')),
  working_hours jsonb not null default '{"mon":["08:00","17:00"],"tue":["08:00","17:00"],"wed":["08:00","17:00"],"thu":["08:00","17:00"],"fri":["08:00","17:00"],"sat":null,"sun":null}',
  -- Interval used when a system has no explicit interval. NOT a legal default:
  -- the right interval depends on manufacturer instructions and regional rules.
  default_maintenance_interval_months int not null default 12 check (default_maintenance_interval_months between 1 and 120),
  interval_by_category jsonb not null default '{}',
  default_prices jsonb not null default '{}',
  due_soon_days int not null default 30 check (due_soon_days between 1 and 180),
  default_appointment_minutes int not null default 60 check (default_appointment_minutes between 15 and 600),
  reminders_enabled boolean not null default false,
  reminder_offsets int[] not null default '{30,7,0,-15}',
  email_enabled boolean not null default true,
  whatsapp_enabled boolean not null default false,
  sms_enabled boolean not null default false,
  notification_prefs jsonb not null default '{"overdue":true,"booking_requests":true,"failed_messages":true,"imports":true}',
  retention_months_communications int not null default 24 check (retention_months_communications between 1 and 120),
  retention_months_audit int not null default 24 check (retention_months_audit between 1 and 120),
  booking_message text,
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  plan public.plan_tier not null default 'professional',
  status public.subscription_status not null default 'trialing',
  billing_interval text check (billing_interval in ('month', 'year')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  stripe_price_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Customers & properties ─────────────────────────────────────────────────
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  first_name text,
  last_name text,
  company_name text,
  tax_code text,
  vat_number text,
  phone text,
  mobile text,
  email text,
  pec text,
  address text,
  postal_code text,
  municipality text,
  province text check (province is null or province ~ '^[A-Z]{2}$'),
  notes text,
  internal_notes text,
  pref_email boolean not null default true,
  pref_sms boolean not null default false,
  pref_whatsapp boolean not null default false,
  pref_phone boolean not null default true,
  -- Service communications (maintenance reminders) are sent unless the customer opts out.
  service_comms_opt_out boolean not null default false,
  -- Marketing requires explicit opt-in; see consent_records for the full history.
  marketing_consent boolean not null default false,
  privacy_ack_at timestamptz,
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_has_name check (coalesce(nullif(trim(last_name), ''), nullif(trim(company_name), '')) is not null)
);
create index customers_org_idx on public.customers (organization_id) where archived_at is null;
create index customers_tax_code_idx on public.customers (organization_id, upper(tax_code)) where tax_code is not null;
create index customers_vat_idx on public.customers (organization_id, vat_number) where vat_number is not null;
create index customers_email_idx on public.customers (organization_id, lower(email)) where email is not null;
create index customers_search_idx on public.customers using gin (
  (coalesce(first_name, '') || ' ' || coalesce(last_name, '') || ' ' || coalesce(company_name, '') || ' ' ||
   coalesce(municipality, '') || ' ' || coalesce(tax_code, '')) extensions.gin_trgm_ops
);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text,
  address text not null,
  postal_code text,
  municipality text,
  province text check (province is null or province ~ '^[A-Z]{2}$'),
  area text,
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index properties_customer_idx on public.properties (customer_id);
create index properties_geo_idx on public.properties (organization_id, municipality, postal_code);

-- ─── Technicians ────────────────────────────────────────────────────────────
create table public.technicians (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text,
  email text,
  color text not null default '#2563eb' check (color ~ '^#[0-9a-fA-F]{6}$'),
  working_hours jsonb,
  availability_notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

-- ─── Systems (impianti) & generators ────────────────────────────────────────
create table public.systems (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  property_id uuid references public.properties (id) on delete set null,
  category public.system_category not null default 'altro',
  manufacturer text,
  model text,
  serial_number text,
  installation_date date,
  thermal_power_kw numeric(9, 2) check (thermal_power_kw is null or thermal_power_kw >= 0),
  fuel_type text,
  refrigerant_type text,
  refrigerant_kg numeric(9, 3) check (refrigerant_kg is null or refrigerant_kg >= 0),
  regional_code text,
  circe_code text,
  last_maintenance_date date,
  next_maintenance_date date,
  maintenance_interval_months int check (maintenance_interval_months is null or maintenance_interval_months between 1 and 120),
  interval_basis text,
  last_efficiency_check date,
  next_efficiency_check date,
  efficiency_interval_months int check (efficiency_interval_months is null or efficiency_interval_months between 1 and 120),
  warranty_expires_on date,
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index systems_org_idx on public.systems (organization_id) where archived_at is null;
create index systems_customer_idx on public.systems (customer_id);
create index systems_next_due_idx on public.systems (organization_id, next_maintenance_date);
create unique index systems_circe_code_uniq on public.systems (organization_id, upper(circe_code)) where circe_code is not null;
create index systems_regional_code_idx on public.systems (organization_id, upper(regional_code)) where regional_code is not null;
create index systems_serial_idx on public.systems (organization_id, upper(serial_number)) where serial_number is not null;

create table public.generators (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  system_id uuid not null references public.systems (id) on delete cascade,
  position int not null default 1,
  category text,
  manufacturer text,
  model text,
  serial_number text,
  installation_date date,
  thermal_power_kw numeric(9, 2),
  fuel_type text,
  raw jsonb,
  created_at timestamptz not null default now()
);
create index generators_system_idx on public.generators (system_id);

-- ─── Maintenance & inspections (kept separate on purpose) ───────────────────
create table public.maintenance_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  system_id uuid not null references public.systems (id) on delete cascade,
  due_date date not null,
  status public.maintenance_status not null default 'programmata',
  technician_id uuid references public.technicians (id) on delete set null,
  completed_on date,
  price numeric(10, 2) check (price is null or price >= 0),
  notes text,
  photo_paths text[] not null default '{}',
  is_recurring boolean not null default true,
  source text not null default 'manual' check (source in ('manual', 'auto', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint maintenance_completed_has_date check (status <> 'completata' or completed_on is not null)
);
create index maintenance_org_due_idx on public.maintenance_records (organization_id, due_date);
create index maintenance_org_status_idx on public.maintenance_records (organization_id, status);
create index maintenance_system_idx on public.maintenance_records (system_id);
create index maintenance_technician_idx on public.maintenance_records (technician_id);
-- Only one open deadline per system at a time (prevents duplicate auto-generated records).
create unique index maintenance_one_open_per_system on public.maintenance_records (system_id)
  where status in ('programmata', 'da_contattare');

create table public.inspections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  system_id uuid not null references public.systems (id) on delete cascade,
  kind text not null default 'efficienza_energetica',
  due_date date,
  performed_on date,
  status public.inspection_status not null default 'programmato',
  result text,
  report_code text,
  section text,
  data jsonb,
  technician_id uuid references public.technicians (id) on delete set null,
  notes text,
  source text not null default 'manual' check (source in ('manual', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index inspections_system_idx on public.inspections (system_id);
create index inspections_org_due_idx on public.inspections (organization_id, due_date);

-- ─── Appointments ───────────────────────────────────────────────────────────
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete cascade,
  system_id uuid references public.systems (id) on delete set null,
  maintenance_record_id uuid references public.maintenance_records (id) on delete set null,
  technician_id uuid references public.technicians (id) on delete set null,
  title text not null default 'Manutenzione',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'confermato',
  address text,
  notes text,
  -- Public booking requests
  is_booking_request boolean not null default false,
  requester_name text,
  requester_phone text,
  requester_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_valid_range check (ends_at > starts_at and ends_at - starts_at <= interval '12 hours'),
  -- A technician can never be double-booked (requests and cancelled appointments excluded).
  constraint appointments_no_technician_overlap exclude using gist (
    technician_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (technician_id is not null and status in ('confermato', 'in_corso', 'completato'))
);
create index appointments_org_start_idx on public.appointments (organization_id, starts_at);
create index appointments_technician_idx on public.appointments (technician_id, starts_at);
create index appointments_customer_idx on public.appointments (customer_id);
create index appointments_maintenance_idx on public.appointments (maintenance_record_id);

-- ─── Documents ──────────────────────────────────────────────────────────────
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete cascade,
  property_id uuid references public.properties (id) on delete set null,
  system_id uuid references public.systems (id) on delete set null,
  maintenance_record_id uuid references public.maintenance_records (id) on delete set null,
  category public.document_category not null default 'altro',
  file_name text not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in (
    'application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'
  )),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index documents_org_idx on public.documents (organization_id, created_at desc);
create index documents_customer_idx on public.documents (customer_id);
create index documents_system_idx on public.documents (system_id);

-- ─── Communications ─────────────────────────────────────────────────────────
create table public.communication_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  channel public.comm_channel not null default 'email',
  purpose public.comm_purpose not null default 'service',
  name text not null,
  subject text,
  body text not null check (char_length(body) <= 5000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, key, channel)
);

create table public.communication_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  maintenance_record_id uuid references public.maintenance_records (id) on delete set null,
  channel public.comm_channel not null,
  purpose public.comm_purpose not null default 'service',
  recipient text not null,
  subject text,
  body text,
  status public.comm_status not null,
  provider_message_id text,
  error text,
  -- Messaging costs are tracked separately and never bundled as "unlimited".
  cost_cents int not null default 0 check (cost_cents >= 0),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index communication_logs_org_idx on public.communication_logs (organization_id, created_at desc);
create index communication_logs_customer_idx on public.communication_logs (customer_id);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  maintenance_record_id uuid not null references public.maintenance_records (id) on delete cascade,
  offset_days int not null,
  channel public.comm_channel not null default 'email',
  scheduled_for date not null,
  status public.comm_status not null default 'queued',
  attempts int not null default 0,
  next_attempt_at timestamptz,
  last_error text,
  sent_at timestamptz,
  communication_log_id uuid references public.communication_logs (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Duplicate prevention: one reminder per deadline, offset and channel.
  unique (maintenance_record_id, offset_days, channel)
);
create index reminders_pending_idx on public.reminders (status, next_attempt_at);

create table public.consent_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  consent_type text not null check (consent_type in ('privacy_notice', 'service_communications', 'marketing')),
  granted boolean not null,
  channel text check (channel in ('email', 'sms', 'whatsapp', 'phone', 'paper', 'web', 'import')),
  source text,
  notes text,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now()
);
create index consent_records_customer_idx on public.consent_records (customer_id, recorded_at desc);

-- ─── Imports ────────────────────────────────────────────────────────────────
create table public.import_mappings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  source text not null default 'circe',
  mapping jsonb not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  source text not null default 'circe',
  file_names text[] not null default '{}',
  status public.import_status not null default 'parsed',
  total_records int not null default 0,
  created_count int not null default 0,
  updated_count int not null default 0,
  skipped_count int not null default 0,
  error_count int not null default 0,
  mapping jsonb,
  summary jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index import_jobs_org_idx on public.import_jobs (organization_id, created_at desc);

create table public.import_errors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  import_job_id uuid not null references public.import_jobs (id) on delete cascade,
  file_name text,
  record_ref text,
  severity text not null default 'error' check (severity in ('error', 'warning')),
  message text not null,
  created_at timestamptz not null default now()
);
create index import_errors_job_idx on public.import_errors (import_job_id);

-- ─── Audit & rate limiting ─────────────────────────────────────────────────
create table public.audit_logs (
  id bigint generated always as identity primary key,
  -- Not a foreign key on purpose: audit rows must survive (and be insertable during) cascading deletes.
  -- Purged by the retention job.
  organization_id uuid,
  actor_id uuid,
  action text not null,
  table_name text,
  record_id uuid,
  changes jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, created_at desc);

create table public.rate_limits (
  key text primary key,
  count int not null,
  window_start timestamptz not null
);

-- ─── updated_at triggers ────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'organizations', 'profiles', 'organization_settings', 'subscriptions', 'customers', 'properties',
    'technicians', 'systems', 'maintenance_records', 'inspections', 'appointments',
    'communication_templates', 'import_mappings'
  ] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
                   t || '_touch', t);
  end loop;
end $$;
