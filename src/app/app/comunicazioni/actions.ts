"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { ADMIN_ROLES, STAFF_ROLES } from "@/lib/domain";
import { runReminders, sendManualReminder } from "@/lib/reminders/processor";
import { MAX_ATTEMPTS } from "@/lib/reminders/schedule";
import { templateKeyForOffset } from "@/lib/reminders/templates";
import { uuid } from "@/lib/validation";

const templateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  subject: z.string().trim().min(2, "Oggetto obbligatorio").max(200),
  body: z.string().trim().min(10, "Testo troppo breve").max(5000),
  active: z.preprocess((v) => v === "on", z.boolean()),
});

export async function updateTemplate(id: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: ADMIN_ROLES });
    const input = templateSchema.parse(Object.fromEntries(formData.entries()));
    const supabase = await createClient();
    check(await supabase.from("communication_templates").update(input).eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Modello salvato" };
  });
}

export async function createTemplateForOffset(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const offset = z.coerce.number().int().min(-90).max(180).parse(formData.get("offset"));
    const input = templateSchema.parse({ ...Object.fromEntries(formData.entries()), active: "on" });
    const supabase = await createClient();
    check(
      await supabase.from("communication_templates").insert({
        ...input,
        organization_id: ctx.org.id,
        key: templateKeyForOffset(offset),
        channel: "email",
        purpose: "service",
      }),
    );
    return { ok: true as const, message: "Modello creato" };
  });
}

function requireWorker() {
  if (!isAdminConfigured()) throw new ActionError("SUPABASE_SERVICE_ROLE_KEY non configurata: il servizio promemoria non è attivo.");
}

export async function sendReminderNow(recordId: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, feature: "email_reminders", write: true });
    requireWorker();
    const id = uuid.parse(recordId);
    // Verify ownership with the user's own client (RLS) before using the service role.
    const supabase = await createClient();
    check(await supabase.from("maintenance_records").select("id").eq("id", id).eq("organization_id", ctx.org.id).single());
    const res = await sendManualReminder(ctx.org.id, id);
    if (!res.ok) throw new ActionError(res.message);
    return { ok: true as const, message: res.message };
  });
}

export async function runRemindersNow(): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES, feature: "automated_reminders", write: true });
    requireWorker();
    if (!ctx.settings.reminders_enabled) throw new ActionError("Attiva i promemoria automatici nelle impostazioni.");
    const s = await runReminders({ organizationId: ctx.org.id, maxPerOrg: 100 });
    return { ok: true as const, message: `Elaborazione completata: ${s.sent} inviati, ${s.skipped} non inviati, ${s.failed} errori` };
  });
}

export async function retryFailedReminders(): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES, feature: "automated_reminders", write: true });
    requireWorker();
    const admin = createAdminClient();
    const { data } = await admin
      .from("reminders")
      .update({ status: "queued", attempts: MAX_ATTEMPTS - 1, next_attempt_at: new Date().toISOString() })
      .eq("organization_id", ctx.org.id)
      .eq("status", "failed")
      .gte("created_at", new Date(Date.now() - 14 * 86_400_000).toISOString())
      .select("id");
    if (!data?.length) return { ok: true as const, message: "Nessun promemoria da ritentare" };
    const s = await runReminders({ organizationId: ctx.org.id, maxPerOrg: 0 });
    return { ok: true as const, message: `Nuovo tentativo: ${s.sent} inviati, ${s.failed} ancora in errore` };
  });
}
