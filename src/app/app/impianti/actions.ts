"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { STAFF_ROLES } from "@/lib/domain";
import { initialDeadline, resolveIntervalMonths } from "@/lib/maintenance";
import { romeToday } from "@/lib/format";
import { optDate, optText, optUuid, reqDate, systemSchema, uuid } from "@/lib/validation";

function fd(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function createSystem(formData: FormData): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = systemSchema.parse(fd(formData));
    const supabase = await createClient();

    const interval = resolveIntervalMonths(input, ctx.settings);
    const deadline = initialDeadline(input, interval, romeToday());
    const system = check(
      await supabase
        .from("systems")
        .insert({ ...input, organization_id: ctx.org.id, next_maintenance_date: deadline.due_date })
        .select("id")
        .single(),
    );
    check(
      await supabase.from("maintenance_records").insert({
        organization_id: ctx.org.id,
        system_id: system.id,
        due_date: deadline.due_date,
        status: deadline.status,
        source: "auto",
      }),
    );
    // Record the last known maintenance as history when provided.
    if (input.last_maintenance_date) {
      check(
        await supabase.from("maintenance_records").insert({
          organization_id: ctx.org.id,
          system_id: system.id,
          due_date: input.last_maintenance_date,
          completed_on: input.last_maintenance_date,
          status: "completata",
          source: "manual",
          notes: "Ultima manutenzione dichiarata alla registrazione dell'impianto",
        }),
      );
    }
    if (input.last_efficiency_check || input.next_efficiency_check) {
      const rows = [];
      if (input.last_efficiency_check)
        rows.push({ organization_id: ctx.org.id, system_id: system.id, performed_on: input.last_efficiency_check, due_date: input.last_efficiency_check, status: "completato" });
      if (input.next_efficiency_check)
        rows.push({ organization_id: ctx.org.id, system_id: system.id, due_date: input.next_efficiency_check, status: "programmato" });
      check(await supabase.from("inspections").insert(rows));
    }
    return { ok: true as const, data: { id: system.id as string }, message: "Impianto registrato" };
  });
}

export async function updateSystem(id: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = systemSchema.parse(fd(formData));
    const systemId = uuid.parse(id);
    const supabase = await createClient();
    // next_maintenance_date is driven by the open deadline; editing it here moves that deadline.
    const { next_maintenance_date, ...rest } = input;
    check(await supabase.from("systems").update(rest).eq("id", systemId).eq("organization_id", ctx.org.id));
    if (next_maintenance_date) {
      const { data: open } = await supabase
        .from("maintenance_records")
        .select("id")
        .eq("system_id", systemId)
        .in("status", ["programmata", "da_contattare"])
        .maybeSingle();
      if (open) {
        check(await supabase.from("maintenance_records").update({ due_date: next_maintenance_date }).eq("id", open.id));
      } else {
        check(
          await supabase.from("maintenance_records").insert({
            organization_id: ctx.org.id,
            system_id: systemId,
            due_date: next_maintenance_date,
            status: "programmata",
            source: "manual",
          }),
        );
      }
      check(await supabase.from("systems").update({ next_maintenance_date }).eq("id", systemId));
    }
    return { ok: true as const, message: "Impianto aggiornato" };
  });
}

export async function setSystemArchived(id: string, archived: boolean): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES });
    const systemId = uuid.parse(id);
    const supabase = await createClient();
    check(await supabase.from("systems").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", systemId).eq("organization_id", ctx.org.id));
    if (archived) {
      // A decommissioned system has no further deadlines.
      check(
        await supabase
          .from("maintenance_records")
          .update({ status: "annullata", notes: "Impianto dismesso" })
          .eq("system_id", systemId)
          .in("status", ["programmata", "da_contattare"]),
      );
    }
    return { ok: true as const, message: archived ? "Impianto dismesso" : "Impianto riattivato" };
  });
}

const inspectionSchema = z.object({
  due_date: optDate,
  performed_on: optDate,
  result: optText(200),
  report_code: optText(80),
  section: optText(40),
  notes: optText(2000),
  technician_id: optUuid,
});

export async function addInspection(systemId: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = inspectionSchema.parse(fd(formData));
    if (!input.due_date && !input.performed_on) throw new ActionError("Indica la data di esecuzione o di scadenza.");
    const id = uuid.parse(systemId);
    const supabase = await createClient();
    check(
      await supabase.from("inspections").insert({
        ...input,
        organization_id: ctx.org.id,
        system_id: id,
        status: input.performed_on ? "completato" : "programmato",
      }),
    );
    // Keep the system's summary fields current.
    const sys = check(await supabase.from("systems").select("last_efficiency_check, efficiency_interval_months").eq("id", id).single());
    const patch: Record<string, string | null> = {};
    if (input.performed_on && (!sys.last_efficiency_check || input.performed_on > sys.last_efficiency_check)) {
      patch.last_efficiency_check = input.performed_on;
    }
    if (input.due_date && !input.performed_on) patch.next_efficiency_check = input.due_date;
    if (Object.keys(patch).length) check(await supabase.from("systems").update(patch).eq("id", id));
    return { ok: true as const, message: "Controllo di efficienza registrato" };
  });
}

export async function completeInspection(id: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: STAFF_ROLES, write: true });
    const input = z.object({ performed_on: reqDate, result: optText(200), report_code: optText(80) }).parse(fd(formData));
    const supabase = await createClient();
    const insp = check(
      await supabase.from("inspections").update({ ...input, status: "completato" }).eq("id", uuid.parse(id)).select("system_id").single(),
    );
    check(await supabase.from("systems").update({ last_efficiency_check: input.performed_on, next_efficiency_check: null }).eq("id", insp.system_id));
    return { ok: true as const, message: "Controllo completato" };
  });
}

const generatorSchema = z.object({
  category: optText(80),
  manufacturer: optText(100),
  model: optText(100),
  serial_number: optText(100),
  installation_date: optDate,
  thermal_power_kw: z.preprocess((v) => (v === "" || v == null ? null : Number(String(v).replace(",", "."))), z.number().min(0).max(100000).nullable()),
  fuel_type: optText(60),
});

export async function addGenerator(systemId: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = generatorSchema.parse(fd(formData));
    const id = uuid.parse(systemId);
    const supabase = await createClient();
    const { count } = await supabase.from("generators").select("id", { count: "exact", head: true }).eq("system_id", id);
    check(await supabase.from("generators").insert({ ...input, organization_id: ctx.org.id, system_id: id, position: (count ?? 0) + 1 }));
    return { ok: true as const, message: "Generatore aggiunto" };
  });
}
