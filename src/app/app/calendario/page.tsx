import type { Metadata } from "next";
import { requireContext, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { romeLocalToUtc, romeToday, addDays } from "@/lib/format";
import { visibleDays, type CalendarView } from "@/lib/calendar";
import { customerDisplayName } from "@/lib/utils";
import { PageHeader } from "@/components/shared";
import { CalendarClient, type CalendarAppointment } from "./calendar-client";

export const metadata: Metadata = { title: "Calendario" };

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; data?: string; tecnico?: string; richieste?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const supabase = await createClient();
  const view: CalendarView = sp.vista === "giorno" || sp.vista === "mese" ? sp.vista : "settimana";
  const anchor = sp.data && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) ? sp.data : romeToday();
  const days = visibleDays(view, anchor);
  const from = romeLocalToUtc(days[0], "00:00").toISOString();
  const to = romeLocalToUtc(addDays(days[days.length - 1], 1), "00:00").toISOString();

  let q = supabase
    .from("appointments")
    .select(
      "id, title, starts_at, ends_at, status, address, notes, technician_id, customer_id, system_id, maintenance_record_id, is_booking_request, requester_name, requester_phone, requester_email, customers(first_name, last_name, company_name, mobile, phone)",
    )
    .eq("organization_id", ctx.org.id)
    .gte("starts_at", from)
    .lt("starts_at", to)
    .order("starts_at");
  const technicianFilter = ctx.role === "technician" ? ctx.technicianId : sp.tecnico;
  if (technicianFilter === "nessuno") q = q.is("technician_id", null);
  else if (technicianFilter && /^[0-9a-f-]{36}$/i.test(technicianFilter)) q = q.eq("technician_id", technicianFilter);

  const [{ data: appts }, { data: technicians }, { data: requests }] = await Promise.all([
    q,
    supabase.from("technicians").select("id, full_name, color").eq("organization_id", ctx.org.id).eq("active", true).order("full_name"),
    isStaff(ctx)
      ? supabase
          .from("appointments")
          .select("id, starts_at, requester_name, requester_phone, address, notes")
          .eq("organization_id", ctx.org.id)
          .eq("status", "richiesto")
          .order("starts_at")
          .limit(20)
      : Promise.resolve({ data: [] }),
  ]);

  const appointments: CalendarAppointment[] = (appts ?? []).map((a) => {
    const c = a.customers as unknown as { first_name: string | null; last_name: string | null; company_name: string | null; mobile: string | null; phone: string | null } | null;
    return {
      id: a.id,
      title: a.title,
      starts_at: a.starts_at,
      ends_at: a.ends_at,
      status: a.status,
      address: a.address,
      notes: a.notes,
      technician_id: a.technician_id,
      customer_id: a.customer_id,
      system_id: a.system_id,
      customer_name: c ? customerDisplayName(c) : a.requester_name ?? null,
      phone: c ? c.mobile || c.phone : a.requester_phone,
      requester_email: a.requester_email,
      is_booking_request: a.is_booking_request,
    };
  });

  return (
    <>
      <PageHeader title="Calendario" description="Trascina gli appuntamenti per spostarli. Gli orari sono nel fuso Europe/Rome." />
      <CalendarClient
        view={view}
        anchor={anchor}
        days={days}
        appointments={appointments}
        technicians={technicians ?? []}
        technicianFilter={technicianFilter ?? ""}
        canEdit={isStaff(ctx) && !!ctx.plan}
        isTechnician={ctx.role === "technician"}
        requests={(requests ?? []) as { id: string; starts_at: string; requester_name: string | null; requester_phone: string | null; address: string | null; notes: string | null }[]}
        showRequests={sp.richieste === "1"}
        defaultDuration={ctx.settings.default_appointment_minutes}
        today={romeToday()}
      />
    </>
  );
}
