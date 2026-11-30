-- ServiceDue — Row Level Security
-- Principle: deny by default. Every tenant table is readable by members of its organization;
-- writes are restricted by role. Billing tables are written only by the service role (Stripe webhook).

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.organization_settings enable row level security;
alter table public.subscriptions enable row level security;
alter table public.customers enable row level security;
alter table public.properties enable row level security;
alter table public.technicians enable row level security;
alter table public.systems enable row level security;
alter table public.generators enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.inspections enable row level security;
alter table public.appointments enable row level security;
alter table public.documents enable row level security;
alter table public.communication_templates enable row level security;
alter table public.communication_logs enable row level security;
alter table public.reminders enable row level security;
alter table public.consent_records enable row level security;
alter table public.import_mappings enable row level security;
alter table public.import_jobs enable row level security;
alter table public.import_errors enable row level security;
alter table public.audit_logs enable row level security;
alter table public.rate_limits enable row level security; -- no policies: service role / definer functions only

-- ─── Organizations ──────────────────────────────────────────────────────────
create policy org_select on public.organizations for select to authenticated
  using (public.is_org_member(id));
create policy org_update on public.organizations for update to authenticated
  using (public.is_org_admin(id)) with check (public.is_org_admin(id));
-- Inserts happen through create_organization(); deletes only by service role.

-- ─── Profiles ───────────────────────────────────────────────────────────────
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_org_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ─── Members & invitations ──────────────────────────────────────────────────
create policy members_select on public.organization_members for select to authenticated
  using (public.is_org_member(organization_id));
create policy members_update on public.organization_members for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));
create policy members_delete on public.organization_members for delete to authenticated
  using (public.is_org_admin(organization_id) or user_id = auth.uid());

create policy invitations_select on public.organization_invitations for select to authenticated
  using (public.is_org_admin(organization_id));
create policy invitations_insert on public.organization_invitations for insert to authenticated
  with check (public.is_org_admin(organization_id) and invited_by = auth.uid());
create policy invitations_delete on public.organization_invitations for delete to authenticated
  using (public.is_org_admin(organization_id));

-- ─── Settings & subscription ────────────────────────────────────────────────
create policy settings_select on public.organization_settings for select to authenticated
  using (public.is_org_member(organization_id));
create policy settings_update on public.organization_settings for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (public.is_org_member(organization_id));

-- ─── Standard tenant tables: members read, staff write, admins delete ───────
do $$
declare t text;
begin
  foreach t in array array['customers', 'properties', 'systems', 'generators', 'inspections',
                           'documents', 'consent_records', 'import_mappings', 'import_jobs', 'import_errors'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_org_staff(organization_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_org_staff(organization_id)) with check (public.is_org_staff(organization_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_org_admin(organization_id))', t || '_delete', t);
  end loop;
end $$;

-- Technicians may upload documents/photos for systems in their organization.
create policy documents_insert_technician on public.documents for insert to authenticated
  with check (public.has_org_role(organization_id, array['technician']::public.member_role[]) and uploaded_by = auth.uid());

-- Consent history is append-only: no updates or deletes except via customer erasure (service role / cascade).
drop policy consent_records_update on public.consent_records;
drop policy consent_records_delete on public.consent_records;

-- ─── Technicians ────────────────────────────────────────────────────────────
create policy technicians_select on public.technicians for select to authenticated
  using (public.is_org_member(organization_id));
create policy technicians_write on public.technicians for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy technicians_update on public.technicians for update to authenticated
  using (public.is_org_admin(organization_id) or user_id = auth.uid())
  with check (public.is_org_admin(organization_id) or user_id = auth.uid());
create policy technicians_delete on public.technicians for delete to authenticated
  using (public.is_org_admin(organization_id));

-- ─── Maintenance: staff full access; technicians update assigned records ────
create policy maintenance_select on public.maintenance_records for select to authenticated
  using (public.is_org_member(organization_id));
create policy maintenance_insert on public.maintenance_records for insert to authenticated
  with check (public.is_org_staff(organization_id));
create policy maintenance_update on public.maintenance_records for update to authenticated
  using (public.is_org_staff(organization_id) or technician_id = public.current_technician_id(organization_id))
  with check (public.is_org_staff(organization_id) or technician_id = public.current_technician_id(organization_id));
create policy maintenance_delete on public.maintenance_records for delete to authenticated
  using (public.is_org_admin(organization_id));

-- ─── Appointments ───────────────────────────────────────────────────────────
create policy appointments_select on public.appointments for select to authenticated
  using (
    public.is_org_staff(organization_id)
    or technician_id = public.current_technician_id(organization_id)
  );
create policy appointments_insert on public.appointments for insert to authenticated
  with check (public.is_org_staff(organization_id));
create policy appointments_update on public.appointments for update to authenticated
  using (public.is_org_staff(organization_id) or technician_id = public.current_technician_id(organization_id))
  with check (public.is_org_staff(organization_id) or technician_id = public.current_technician_id(organization_id));
create policy appointments_delete on public.appointments for delete to authenticated
  using (public.is_org_staff(organization_id));

-- ─── Communications ─────────────────────────────────────────────────────────
create policy templates_select on public.communication_templates for select to authenticated
  using (public.is_org_staff(organization_id));
create policy templates_insert on public.communication_templates for insert to authenticated
  with check (public.is_org_admin(organization_id));
create policy templates_update on public.communication_templates for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));
create policy templates_delete on public.communication_templates for delete to authenticated
  using (public.is_org_admin(organization_id));

-- Logs and reminders are written by the reminder worker (service role); staff can read.
create policy comm_logs_select on public.communication_logs for select to authenticated
  using (public.is_org_staff(organization_id));
create policy reminders_select on public.reminders for select to authenticated
  using (public.is_org_staff(organization_id));
create policy reminders_update on public.reminders for update to authenticated
  using (public.is_org_staff(organization_id)) with check (public.is_org_staff(organization_id));

-- ─── Audit logs: owners and admins read; nobody writes directly ─────────────
create policy audit_select on public.audit_logs for select to authenticated
  using (organization_id is not null and public.is_org_admin(organization_id));

-- ─── Function privileges ────────────────────────────────────────────────────
revoke execute on function public.check_rate_limit(text, int, int) from public, anon, authenticated;
revoke execute on function public.seed_default_templates(uuid) from public, anon, authenticated;
revoke execute on function public.create_organization(text, text) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.complete_maintenance(uuid, date, numeric, text, uuid, boolean) from public, anon;
grant execute on function public.create_organization(text, text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.complete_maintenance(uuid, date, numeric, text, uuid, boolean) to authenticated;

-- ─── Storage: private "documents" bucket, objects namespaced by organization id ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400,
        array['application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy documents_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_org_member(((storage.foldername(name))[1])::uuid));
create policy documents_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_org_member(((storage.foldername(name))[1])::uuid));
create policy documents_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.is_org_admin(((storage.foldername(name))[1])::uuid));
