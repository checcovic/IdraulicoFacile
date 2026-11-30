"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { APPOINTMENT_STATUSES, ROLES, STAFF_ROLES } from "@/lib/domain";
import { romeLocalToUtc } from "@/lib/format";
import { appointmentSchema, uuid } from "@/lib/validation";

function fd(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

/** Create or update an appointment. Overlaps are rejected by a database exclusion constraint. */
export async function saveAppointment(formData: FormData): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = appointmentSchema.parse(fd(formData));
    const starts = romeLocalToUtc(input.date, input.start_time);
    const ends = new Date(starts.getTime() + input.duration_minutes * 60_000);
    const supabase = await createClient();

    const row = {
      customer_id: input.customer_id ?? null,
      system_id: input.system_id ?? null,
      maintenance_record_id: input.maintenance_record_id ?? null,
      technician_id: input.technician_id ?? null,
      title: input.title,
      starts_at: starts.toISOString(),
      ends_at: ends.toISOString(),
      status: input.status,
      address: input.address ?? null,
      notes: input.notes ?? null,
    };

    let id = input.id ?? null;
    if (id) {
      check(await supabase.from("appointments").update(row).eq("id", id).eq("organization_id", ctx.org.id));
    } else {
      const created = check(await supabase.from("appointments").insert({ ...row, organization_id: ctx.org.id }).select("id").single());
      id = created.id as string;
    }
    // Assigning an appointment to a deadline also assigns the technician to it.
    if (input.maintenance_record_id && input.technician_id) {
      await supabase.from("maintenance_records").update({ technician_id: input.technician_id }).eq("id", input.maintenance_record_id);
    }
    return { ok: true as const, data: { id: id! }, message: input.id ? "Appuntamento aggiornato" : "Appuntamento fissato" };
  });
}

/** Drag-and-drop move (keeps duration). Optionally reassigns the technician. */
export async function moveAppointment(id: string, startsAtIso: string, technicianId?: string | null): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: STAFF_ROLES, write: true });
    const appointmentId = uuid.parse(id);
    const newStart = new Date(z.string().datetime().parse(startsAtIso));
    const supabase = await createClient();
    const appt = check(await supabase.from("appointments").select("starts_at, ends_at, status").eq("id", appointmentId).single());
    if (appt.status === "completato" || appt.status === "annullato") throw new ActionError("Non è possibile spostare un appuntamento chiuso.");
    const duration = new Date(appt.ends_at).getTime() - new Date(appt.starts_at).getTime();
    const patch: Record<string, string | null> = {
      starts_at: newStart.toISOString(),
      ends_at: new Date(newStart.getTime() + duration).toISOString(),
    };
    if (technicianId !== undefined) patch.technician_id = technicianId ? uuid.parse(technicianId) : null;
    check(await supabase.from("appointments").update(patch).eq("id", appointmentId));
    return { ok: true as const, message: "Appuntamento spostato" };
  });
}

export async function setAppointmentStatus(id: string, status: (typeof APPOINTMENT_STATUSES)[number]): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    // Technicians can mark their own appointments as in progress / completed (RLS enforces ownership).
    const ctx = await authorize({ roles: [...ROLES] });
    const parsed = z.enum(APPOINTMENT_STATUSES).parse(status);
    if (ctx.role === "technician" && !["in_corso", "completato"].includes(parsed)) {
      throw new ActionError("Non hai i permessi per questa operazione.");
    }
    const supabase = await createClient();
    const res = check(await supabase.from("appointments").update({ status: parsed }).eq("id", uuid.parse(id)).select("id"));
    if (!res?.length) throw new ActionError("Appuntamento non trovato.");
    const labels: Record<string, string> = {
      confermato: "Appuntamento confermato",
      annullato: "Appuntamento annullato",
      in_corso: "Intervento avviato",
      completato: "Appuntamento completato",
      richiesto: "Appuntamento aggiornato",
    };
    return { ok: true as const, message: labels[parsed] };
  });
}

export async function deleteAppointment(id: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: STAFF_ROLES });
    const supabase = await createClient();
    check(await supabase.from("appointments").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Appuntamento eliminato" };
  });
}
