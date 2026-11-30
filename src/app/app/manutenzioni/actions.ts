"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { ROLES, STAFF_ROLES } from "@/lib/domain";
import { completeMaintenanceSchema, optNumber, optText, optUuid, reqDate, uuid } from "@/lib/validation";

function fd(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

/** Completes a deadline atomically in the database and creates the next one. Technicians may complete their own. */
export async function completeMaintenance(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: [...ROLES], write: true });
    const input = completeMaintenanceSchema.parse(fd(formData));
    const supabase = await createClient();
    const { data: nextId, error } = await supabase.rpc("complete_maintenance", {
      p_record: input.record_id,
      p_completed_on: input.completed_on,
      p_price: input.price ?? null,
      p_notes: input.notes ?? null,
      p_technician: input.technician_id ?? (ctx.role === "technician" ? ctx.technicianId : null),
      p_create_next: input.create_next,
    });
    if (error) throw error;

    // Photos taken on site are stored as documents linked to the maintenance record.
    const photos = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (photos.length) {
      const { uploadDocuments } = await import("@/app/app/documenti/actions");
      const { data: rec } = await supabase.from("maintenance_records").select("system_id").eq("id", input.record_id).single();
      const docForm = new FormData();
      docForm.set("category", "foto");
      if (rec?.system_id) docForm.set("system_id", rec.system_id);
      photos.slice(0, 10).forEach((p) => docForm.append("files", p));
      const up = await uploadDocuments(docForm);
      if (!up.ok) return { ok: true as const, message: `Manutenzione completata, ma le foto non sono state caricate: ${up.error}` };
    }
    return {
      ok: true as const,
      message: nextId ? "Manutenzione completata. Prossima scadenza creata." : "Manutenzione completata",
    };
  });
}

const updateSchema = z.object({
  id: uuid,
  due_date: reqDate,
  status: z.enum(["programmata", "da_contattare", "annullata"]),
  technician_id: optUuid,
  price: optNumber(0, 100000),
  notes: optText(4000),
  is_recurring: z.preprocess((v) => v === "on", z.boolean()),
});

export async function updateMaintenance(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: STAFF_ROLES, write: true });
    const { id, ...input } = updateSchema.parse(fd(formData));
    const supabase = await createClient();
    const rec = check(await supabase.from("maintenance_records").update(input).eq("id", id).select("system_id, status").single());
    if (rec.status !== "annullata") {
      check(await supabase.from("systems").update({ next_maintenance_date: input.due_date }).eq("id", rec.system_id));
    } else {
      check(await supabase.from("systems").update({ next_maintenance_date: null }).eq("id", rec.system_id));
    }
    return { ok: true as const, message: "Manutenzione aggiornata" };
  });
}

export async function createMaintenance(systemId: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = z
      .object({ due_date: reqDate, technician_id: optUuid, notes: optText(2000), is_recurring: z.preprocess((v) => v === "on", z.boolean()) })
      .parse(fd(formData));
    const id = uuid.parse(systemId);
    const supabase = await createClient();
    check(
      await supabase.from("maintenance_records").insert({
        ...input,
        organization_id: ctx.org.id,
        system_id: id,
        status: "programmata",
        source: "manual",
      }),
    );
    check(await supabase.from("systems").update({ next_maintenance_date: input.due_date }).eq("id", id));
    return { ok: true as const, message: "Scadenza creata" };
  });
}

export async function bulkUpdateMaintenance(ids: string[], patch: { technician_id?: string | null; status?: "da_contattare" | "programmata" }): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: STAFF_ROLES, write: true });
    const parsedIds = z.array(uuid).min(1).max(500).parse(ids);
    const parsedPatch = z
      .object({ technician_id: optUuid, status: z.enum(["da_contattare", "programmata"]).optional() })
      .parse(patch);
    if (parsedPatch.technician_id === undefined && !parsedPatch.status) throw new ActionError("Nessuna modifica indicata.");
    const supabase = await createClient();
    const clean = Object.fromEntries(Object.entries(parsedPatch).filter(([, v]) => v !== undefined));
    check(
      await supabase
        .from("maintenance_records")
        .update(clean)
        .in("id", parsedIds)
        .in("status", ["programmata", "da_contattare"]),
    );
    return { ok: true as const, message: `${parsedIds.length} manutenzioni aggiornate` };
  });
}
