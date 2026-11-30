import "server-only";
/**
 * Reminder worker. Runs with the service role (cron) and therefore ALWAYS scopes every query by
 * organization_id. Duplicate prevention relies on the unique (maintenance_record_id, offset, channel)
 * constraint on `reminders`: a reminder row is claimed before sending, so concurrent runs cannot
 * send the same reminder twice.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailProvider, ChannelNotConfiguredError } from "@/lib/channels";
import { formatDate, romeToday } from "@/lib/format";
import { activePlan, PLANS, type SubscriptionState } from "@/lib/plans";
import { SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { appUrl, customerDisplayName } from "@/lib/utils";
import { dueReminders, emailEligibility, MAX_ATTEMPTS, nextAttemptAt } from "./schedule";
import { pickTemplate, renderEmailHtml, renderTemplate, type TemplateVars } from "./templates";

export interface RunStats {
  organizations: number;
  created: number;
  sent: number;
  skipped: number;
  failed: number;
  retried: number;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  phone: string | null;
  email: string | null;
  brand_color: string | null;
  booking_enabled: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runReminders(options: { organizationId?: string; maxPerOrg?: number } = {}): Promise<RunStats> {
  const admin = createAdminClient();
  const stats: RunStats = { organizations: 0, created: 0, sent: 0, skipped: 0, failed: 0, retried: 0 };
  const today = romeToday();

  let settingsQuery = admin
    .from("organization_settings")
    .select("organization_id, reminders_enabled, email_enabled, reminder_offsets")
    .eq("reminders_enabled", true)
    .eq("email_enabled", true);
  if (options.organizationId) settingsQuery = settingsQuery.eq("organization_id", options.organizationId);
  const { data: settingsRows, error } = await settingsQuery;
  if (error) throw error;

  for (const s of settingsRows ?? []) {
    const orgId = s.organization_id as string;
    const { data: sub } = await admin.from("subscriptions").select("plan, status, trial_ends_at").eq("organization_id", orgId).maybeSingle();
    const plan = activePlan(sub as SubscriptionState | null);
    // Automatic scheduling is a Professional+ feature; Starter sends reminders manually.
    if (!plan || !PLANS[plan].features.includes("automated_reminders")) continue;
    const { data: org } = await admin.from("organizations").select("id, name, slug, phone, email, brand_color, booking_enabled").eq("id", orgId).single();
    if (!org) continue;
    stats.organizations++;

    const { data: deadlines } = await admin
      .from("maintenance_records")
      .select("id, due_date")
      .eq("organization_id", orgId)
      .in("status", ["programmata", "da_contattare"])
      .gte("due_date", `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`)
      .limit(20000);
    const due = dueReminders(deadlines ?? [], (s.reminder_offsets as number[]) ?? [], today).slice(0, options.maxPerOrg ?? 200);

    for (const d of due) {
      const { data: claimed } = await admin
        .from("reminders")
        .upsert(
          { organization_id: orgId, maintenance_record_id: d.recordId, offset_days: d.offset, channel: "email", scheduled_for: d.scheduledFor, status: "queued" },
          { onConflict: "maintenance_record_id,offset_days,channel", ignoreDuplicates: true },
        )
        .select("id");
      if (!claimed || claimed.length === 0) continue; // already handled (duplicate prevention)
      stats.created++;
      const outcome = await deliver(admin, org as OrgRow, claimed[0].id as string, d.recordId, d.offset, 0);
      stats[outcome]++;
      if (outcome === "sent") await sleep(550); // stay under provider rate limits
    }

    // Retries
    const { data: retries } = await admin
      .from("reminders")
      .select("id, maintenance_record_id, offset_days, attempts")
      .eq("organization_id", orgId)
      .eq("status", "queued")
      .gt("attempts", 0)
      .lt("attempts", MAX_ATTEMPTS)
      .lte("next_attempt_at", new Date().toISOString())
      .limit(100);
    for (const r of retries ?? []) {
      stats.retried++;
      const outcome = await deliver(admin, org as OrgRow, r.id, r.maintenance_record_id, r.offset_days, r.attempts);
      stats[outcome]++;
    }
  }
  return stats;
}

async function deliver(
  admin: SupabaseClient,
  org: OrgRow,
  reminderId: string,
  recordId: string,
  offset: number,
  previousAttempts: number,
): Promise<"sent" | "skipped" | "failed"> {
  const { data: rec } = await admin
    .from("maintenance_records")
    .select("id, due_date, status, system_id, systems(category, customer_id, customers(id, first_name, last_name, company_name, email, pref_email, service_comms_opt_out, archived_at))")
    .eq("id", recordId)
    .eq("organization_id", org.id)
    .maybeSingle();

  const finish = async (status: "sent" | "skipped" | "failed" | "queued", patch: Record<string, unknown>) => {
    await admin.from("reminders").update({ status, ...patch }).eq("id", reminderId).eq("organization_id", org.id);
  };

  if (!rec || !["programmata", "da_contattare"].includes(rec.status)) {
    await finish("skipped", { last_error: "Scadenza non più aperta" });
    return "skipped";
  }
  const system = rec.systems as unknown as { category: string; customer_id: string; customers: Record<string, unknown> };
  const customer = system.customers as {
    id: string; first_name: string | null; last_name: string | null; company_name: string | null; email: string | null;
    pref_email: boolean; service_comms_opt_out: boolean; archived_at: string | null;
  };

  // Skip if an appointment is already booked for this deadline.
  const { count: booked } = await admin
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("maintenance_record_id", recordId)
    .in("status", ["confermato", "in_corso"]);
  const elig = booked ? ({ ok: false, reason: "Appuntamento già fissato" } as const) : emailEligibility(customer, "service");

  const { data: templates } = await admin.from("communication_templates").select("key, active, subject, body").eq("organization_id", org.id).eq("channel", "email");
  const template = pickTemplate(templates ?? [], offset);

  const vars: TemplateVars = {
    nome: customer.first_name ? `${customer.first_name} ${customer.last_name ?? ""}`.trim() : customerDisplayName(customer),
    azienda: org.name,
    impianto: SYSTEM_CATEGORY_LABELS[system.category as SystemCategory]?.toLowerCase() ?? "termico",
    data: formatDate(rec.due_date),
    telefono: org.phone ?? "",
    link: org.booking_enabled ? appUrl(`/prenota/${org.slug}`) : "",
  };

  const subject = template ? renderTemplate(template.subject ?? "Promemoria manutenzione", vars) : "Promemoria manutenzione";
  const text = template ? renderTemplate(template.body, vars) : "";

  if (!elig.ok || !template) {
    const reason = !template ? "Nessun modello attivo per questo promemoria" : (elig as { reason: string }).reason;
    await admin.from("communication_logs").insert({
      organization_id: org.id, customer_id: customer.id, maintenance_record_id: recordId, channel: "email", purpose: "service",
      recipient: customer.email ?? "—", subject, status: "skipped", error: reason,
    });
    await finish("skipped", { last_error: reason });
    return "skipped";
  }

  const attempts = previousAttempts + 1;
  try {
    const res = await emailProvider.send({
      to: customer.email!,
      subject,
      text,
      html: renderEmailHtml(template.body, vars, {
        name: org.name,
        color: org.brand_color,
        footer: `Ricevi questo messaggio perché ${org.name} gestisce la manutenzione del tuo impianto. Per non ricevere più promemoria rispondi a questa email.`,
      }),
      replyTo: org.email,
      fromName: org.name,
    });
    const { data: log } = await admin
      .from("communication_logs")
      .insert({
        organization_id: org.id, customer_id: customer.id, maintenance_record_id: recordId, channel: "email", purpose: "service",
        recipient: customer.email, subject, body: text, status: "sent", provider_message_id: res.providerMessageId,
        cost_cents: res.costCents, sent_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    await finish("sent", { attempts, sent_at: new Date().toISOString(), communication_log_id: log?.id ?? null, last_error: null });
    return "sent";
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const retryAt = e instanceof ChannelNotConfiguredError ? null : nextAttemptAt(attempts);
    await admin.from("communication_logs").insert({
      organization_id: org.id, customer_id: customer.id, maintenance_record_id: recordId, channel: "email", purpose: "service",
      recipient: customer.email, subject, body: text, status: "failed", error: message.slice(0, 500),
    });
    await finish(retryAt ? "queued" : "failed", { attempts, last_error: message.slice(0, 500), next_attempt_at: retryAt?.toISOString() ?? null });
    return "failed";
  }
}

/** Manual "send reminder now" for a single deadline (all plans). Prevents re-sending within 24 hours. */
export async function sendManualReminder(orgId: string, recordId: string): Promise<{ ok: boolean; message: string }> {
  const admin = createAdminClient();
  const { count } = await admin
    .from("communication_logs")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("maintenance_record_id", recordId)
    .eq("status", "sent")
    .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if (count) return { ok: false, message: "Un promemoria è già stato inviato nelle ultime 24 ore." };

  const { data: org } = await admin.from("organizations").select("id, name, slug, phone, email, brand_color, booking_enabled").eq("id", orgId).single();
  const { data: rec } = await admin.from("maintenance_records").select("due_date").eq("id", recordId).eq("organization_id", orgId).single();
  if (!org || !rec) return { ok: false, message: "Scadenza non trovata." };
  const daysBefore = Math.round((Date.parse(rec.due_date) - Date.parse(romeToday())) / 86_400_000);
  // Manual sends use a synthetic offset so they never collide with scheduled reminders.
  const offset = 1000 + Math.floor(Date.now() / 86_400_000) % 1000;
  const { data: claimed } = await admin
    .from("reminders")
    .upsert(
      { organization_id: orgId, maintenance_record_id: recordId, offset_days: offset, channel: "email", scheduled_for: romeToday(), status: "queued" },
      { onConflict: "maintenance_record_id,offset_days,channel", ignoreDuplicates: true },
    )
    .select("id");
  if (!claimed?.length) return { ok: false, message: "Promemoria già inviato oggi." };
  const outcome = await deliver(admin, org as OrgRow, claimed[0].id, recordId, Math.max(-90, Math.min(180, daysBefore)), 0);
  if (outcome === "sent") return { ok: true, message: "Promemoria inviato" };
  const { data: r } = await admin.from("reminders").select("last_error").eq("id", claimed[0].id).single();
  return { ok: false, message: r?.last_error ?? "Invio non riuscito" };
}
