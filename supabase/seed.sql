-- ServiceDue — FICTIONAL demo data for local development only.
-- All people, companies, tax codes and contacts below are invented.
-- Demo login (local Supabase only):  demo@servicedue.test  /  Demo-ServiceDue-2026!

do $$
declare
  v_user uuid := '11111111-1111-4111-8111-111111111111';
  v_org uuid := '22222222-2222-4222-8222-222222222222';
  v_first text[] := array['Marco','Giulia','Luca','Francesca','Matteo','Chiara','Andrea','Elena','Paolo','Sara',
                          'Davide','Martina','Stefano','Laura','Alberto','Silvia','Giorgio','Anna','Roberto','Valentina'];
  v_last text[] := array['Bortolin','Zanetti','Furlan','Carraro','Benetton','Pavan','Toffolo','Marcon','Zanin','Bellotto',
                         'Scarpa','De Rossi','Tonon','Gasparini','Visentin','Callegaro','Vianello','Boscolo','Trevisan','Fabris'];
  v_places text[][] := array[
    array['Treviso','31100','TV','Treviso Centro'], array['Mogliano Veneto','31021','TV','Treviso Sud'],
    array['Preganziol','31022','TV','Treviso Sud'], array['Castelfranco Veneto','31033','TV','Castellana'],
    array['Mestre','30174','VE','Venezia Terraferma'], array['Spinea','30038','VE','Venezia Terraferma'],
    array['Mirano','30035','VE','Miranese'], array['Noale','30033','VE','Miranese'],
    array['Padova','35121','PD','Padova Centro'], array['Vigonza','35010','PD','Padova Est']];
  v_streets text[] := array['Via Roma','Via Garibaldi','Via Mazzini','Viale della Repubblica','Via dei Mille',
                            'Via San Marco','Via Cavour','Via Verdi','Via Matteotti','Via Dante'];
  v_brands text[] := array['Termoalfa','Caldotec','Idrovento','Clima Nord','Ecoterm','Vapor Italia'];
  v_categories public.system_category[] := array['caldaia_gas','caldaia_condensazione','caldaia_condensazione',
     'pompa_di_calore','climatizzatore','sistema_ibrido','caldaia_biomassa','solare_termico']::public.system_category[];
  v_tech uuid[];
  v_customer uuid;
  v_property uuid;
  v_system uuid;
  v_place text[];
  v_cat public.system_category;
  v_install date;
  v_last_done date;
  v_due date;
  v_price numeric;
  i int;
  j int;
begin
  perform setseed(0.42);

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'demo@servicedue.test',
          extensions.crypt('Demo-ServiceDue-2026!', extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{"full_name":"Utente Demo"}', now(), now(), '', '', '', '')
  on conflict (id) do nothing;

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_user, v_user::text,
          jsonb_build_object('sub', v_user::text, 'email', 'demo@servicedue.test', 'email_verified', true),
          'email', now(), now(), now())
  on conflict do nothing;

  insert into public.organizations (id, name, slug, vat_number, address, postal_code, municipality, province, phone, email)
  values (v_org, 'Termoidraulica Demo S.r.l.', 'termoidraulica-demo', '00000000000', 'Via dell''Esempio 1', '31100',
          'Treviso', 'TV', '0422 000000', 'info@termoidraulica-demo.test');
  insert into public.organization_members (organization_id, user_id, role) values (v_org, v_user, 'owner');
  insert into public.organization_settings (organization_id, default_prices, interval_by_category, reminders_enabled)
  values (v_org,
          '{"caldaia_gas":90,"caldaia_condensazione":110,"pompa_di_calore":150,"climatizzatore":80,"sistema_ibrido":160,"caldaia_biomassa":180,"solare_termico":120,"altro":100}',
          '{"climatizzatore":24,"solare_termico":24}', false);
  insert into public.subscriptions (organization_id, plan, status, trial_ends_at)
  values (v_org, 'business', 'trialing', now() + interval '14 days');
  perform public.seed_default_templates(v_org);

  insert into public.technicians (organization_id, full_name, phone, email, color) values
    (v_org, 'Nicola Esempio', '+39 333 000 0001', 'nicola@termoidraulica-demo.test', '#2563eb'),
    (v_org, 'Federico Prova', '+39 333 000 0002', 'federico@termoidraulica-demo.test', '#16a34a'),
    (v_org, 'Irene Fittizia', '+39 333 000 0003', 'irene@termoidraulica-demo.test', '#d97706');
  select array_agg(id order by full_name) into v_tech from public.technicians where organization_id = v_org;

  for i in 1..42 loop
    v_place := v_places[1 + (i % 10)];
    insert into public.customers (organization_id, first_name, last_name, company_name, tax_code, email, mobile,
                                  address, postal_code, municipality, province, pref_email, marketing_consent, privacy_ack_at)
    values (
      v_org,
      case when i % 9 = 0 then null else v_first[1 + (i % 20)] end,
      case when i % 9 = 0 then null else v_last[1 + ((i * 7) % 20)] end,
      case when i % 9 = 0 then 'Condominio Esempio ' || i else null end,
      'DMOXXX' || lpad(i::text, 2, '0') || 'A01Z000X',
      'cliente' || i || '@esempio.test',
      '+39 340 000 ' || lpad(i::text, 4, '0'),
      v_streets[1 + (i % 10)] || ' ' || (i * 3),
      v_place[2], v_place[1], v_place[3], true, (i % 4 = 0), now() - interval '400 days'
    ) returning id into v_customer;

    insert into public.consent_records (organization_id, customer_id, consent_type, granted, channel, source)
    values (v_org, v_customer, 'privacy_notice', true, 'paper', 'Dati dimostrativi'),
           (v_org, v_customer, 'marketing', (i % 4 = 0), 'paper', 'Dati dimostrativi');

    insert into public.properties (organization_id, customer_id, label, address, postal_code, municipality, province, area)
    values (v_org, v_customer, 'Abitazione', v_streets[1 + (i % 10)] || ' ' || (i * 3), v_place[2], v_place[1], v_place[3], v_place[4])
    returning id into v_property;

    for j in 1..(case when i % 6 = 0 then 2 else 1 end) loop
      v_cat := v_categories[1 + ((i + j) % 8)];
      v_install := current_date - ((365 * (2 + (i % 12))) + (i * 11 % 300));
      insert into public.systems (organization_id, customer_id, property_id, category, manufacturer, model, serial_number,
                                  installation_date, thermal_power_kw, fuel_type, refrigerant_type, refrigerant_kg,
                                  circe_code, maintenance_interval_months, interval_basis, warranty_expires_on)
      values (v_org, v_customer, v_property, v_cat, v_brands[1 + ((i + j) % 6)], 'Modello ' || chr(65 + (i % 26)) || (10 + j),
              'SN-DEMO-' || lpad((i * 10 + j)::text, 5, '0'), v_install,
              case when v_cat in ('climatizzatore') then 3.5 when v_cat = 'pompa_di_calore' then 8 else 24 + (i % 10) end,
              case when v_cat in ('caldaia_gas','caldaia_condensazione','sistema_ibrido') then 'Gas naturale'
                   when v_cat = 'caldaia_biomassa' then 'Pellet'
                   when v_cat in ('pompa_di_calore','climatizzatore') then 'Energia elettrica' else null end,
              case when v_cat in ('pompa_di_calore','climatizzatore') then 'R32' end,
              case when v_cat in ('pompa_di_calore','climatizzatore') then 1.2 end,
              case when i % 3 <> 0 then 'DEMO' || lpad((i * 10 + j)::text, 6, '0') end,
              case when v_cat in ('climatizzatore','solare_termico') then 24 else 12 end,
              'Indicazioni del costruttore (dato dimostrativo)',
              v_install + interval '2 years')
      returning id into v_system;

      -- History: a completed maintenance ~13–20 months ago and one ~1–9 months ago for most systems.
      v_price := case v_cat when 'pompa_di_calore' then 150 when 'caldaia_biomassa' then 180 when 'climatizzatore' then 80 else 100 end;
      if i % 5 <> 0 then
        v_last_done := current_date - (395 + (i * 13 % 200));
        insert into public.maintenance_records (organization_id, system_id, due_date, status, completed_on, price, technician_id, source)
        values (v_org, v_system, v_last_done - 5, 'completata', v_last_done, v_price, v_tech[1 + (i % 3)], 'manual');
      end if;
      if i % 4 <> 0 then
        v_last_done := current_date - (30 + (i * 17 % 250));
        insert into public.maintenance_records (organization_id, system_id, due_date, status, completed_on, price, technician_id, source)
        values (v_org, v_system, v_last_done - (i % 20), 'completata', v_last_done, v_price + (i % 3) * 10, v_tech[1 + ((i + 1) % 3)], 'manual');
        v_due := v_last_done + 365;
      else
        -- Never serviced by us recently: some overdue, some due soon.
        v_due := current_date + ((i * 9) % 70) - 35;
      end if;
      insert into public.maintenance_records (organization_id, system_id, due_date, status, technician_id, source)
      values (v_org, v_system, v_due, case when i % 11 = 0 then 'da_contattare' else 'programmata' end::public.maintenance_status,
              case when i % 2 = 0 then v_tech[1 + (i % 3)] end, 'auto');

      update public.systems set
        last_maintenance_date = (select max(completed_on) from public.maintenance_records where system_id = v_system and status = 'completata'),
        next_maintenance_date = v_due,
        last_efficiency_check = case when v_cat in ('caldaia_gas','caldaia_condensazione') then v_install + 730 end,
        next_efficiency_check = case when v_cat in ('caldaia_gas','caldaia_condensazione') then current_date + (i * 23 % 500) end
      where id = v_system;

      if v_cat in ('caldaia_gas','caldaia_condensazione') then
        insert into public.inspections (organization_id, system_id, kind, due_date, performed_on, status, result, section, source)
        values (v_org, v_system, 'efficienza_energetica', v_install + 730, v_install + 730, 'completato', 'Conforme (dato dimostrativo)', '11.1.1', 'manual');
      end if;
    end loop;
  end loop;
end $$;

-- Appointments for the next working days (2-hour slots per technician, so no overlaps).
do $$
declare
  v_org uuid := '22222222-2222-4222-8222-222222222222';
  r record;
  n int := 0;
  v_day date;
  v_start timestamptz;
  v_tech uuid[];
begin
  select array_agg(id order by full_name) into v_tech from public.technicians where organization_id = v_org;
  for r in
    select m.id as mid, m.system_id, s.customer_id, coalesce(p.address || ', ' || p.municipality, '') as addr
    from public.maintenance_records m
    join public.systems s on s.id = m.system_id
    left join public.properties p on p.id = s.property_id
    where m.organization_id = v_org and m.status = 'programmata'
    order by m.due_date
    limit 18
  loop
    v_day := current_date + 1 + (n / 3);
    if extract(isodow from v_day) >= 6 then v_day := v_day + (8 - extract(isodow from v_day))::int; end if;
    v_start := (v_day + time '08:30' + make_interval(hours => 2 * (n % 3))) at time zone 'Europe/Rome';
    insert into public.appointments (organization_id, customer_id, system_id, maintenance_record_id, technician_id,
                                     title, starts_at, ends_at, status, address)
    values (v_org, r.customer_id, r.system_id, r.mid, v_tech[1 + (n % 3)], 'Manutenzione ordinaria',
            v_start, v_start + interval '90 minutes', 'confermato', r.addr)
    on conflict do nothing;
    n := n + 1;
  end loop;

  -- One public booking request waiting for confirmation.
  insert into public.appointments (organization_id, title, starts_at, ends_at, status, is_booking_request,
                                   requester_name, requester_phone, requester_email, notes)
  values (v_org, 'Richiesta di prenotazione', (current_date + 5 + time '10:00') at time zone 'Europe/Rome',
          (current_date + 5 + time '11:00') at time zone 'Europe/Rome', 'richiesto', true,
          'Mario Esempio', '+39 340 999 0000', 'mario@esempio.test', 'Caldaia in garage, citofono "Esempio".');
end $$;
