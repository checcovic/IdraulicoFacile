import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AppContext } from "@/lib/auth";
import { romeToday } from "@/lib/format";

export interface AppNotification {
  id: string;
  title: string;
  description: string;
  href: string;
  tone: "red" | "amber" | "blue";
}

/** Notifications are derived from live data, so they are always accurate and need no cleanup. */
export async function getNotifications(ctx: AppContext): Promise<AppNotification[]> {
  const supabase = await createClient();
  const prefs = ctx.settings.notification_prefs ?? {};
  const orgId = ctx.org.id;
  const out: AppNotification[] = [];
  const staff = ctx.role !== "technician";

  if (ctx.role === "technician" && ctx.technicianId) {
    const { count } = await supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("technician_id", ctx.technicianId)
      .in("status", ["confermato", "in_corso"])
      .gte("starts_at", new Date().toISOString())
      .lt("starts_at", new Date(Date.now() + 86_400_000).toISOString());
    if (count) out.push({ id: "tech-today", title: `${count} appuntamenti nelle prossime 24 ore`, description: "Apri la tua giornata", href: "/app/tecnico", tone: "blue" });
    return out;
  }

  const [overdue, requests, failed, imports] = await Promise.all([
    prefs.overdue !== false
      ? supabase
          .from("maintenance_records")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .in("status", ["programmata", "da_contattare"])
          .lt("due_date", romeToday())
      : Promise.resolve({ count: 0 }),
    prefs.booking_requests !== false && staff
      ? supabase
          .from("appointments")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .eq("status", "richiesto")
      : Promise.resolve({ count: 0 }),
    prefs.failed_messages !== false && staff
      ? supabase
          .from("communication_logs")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .in("status", ["failed", "bounced"])
          .gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
      : Promise.resolve({ count: 0 }),
    prefs.imports !== false && staff
      ? supabase
          .from("import_jobs")
          .select("id, status, created_count, updated_count, error_count, completed_at")
          .eq("organization_id", orgId)
          .gte("created_at", new Date(Date.now() - 3 * 86_400_000).toISOString())
          .order("created_at", { ascending: false })
          .limit(3)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  if (overdue.count)
    out.push({
      id: "overdue",
      title: `${overdue.count} manutenzioni scadute`,
      description: "Contatta i clienti per programmare l'intervento",
      href: "/app/manutenzioni?stato=scaduta",
      tone: "red",
    });
  if (requests.count)
    out.push({
      id: "requests",
      title: `${requests.count} richieste di appuntamento`,
      description: "Ricevute dal link di prenotazione pubblico",
      href: "/app/calendario?richieste=1",
      tone: "amber",
    });
  if (failed.count)
    out.push({
      id: "failed",
      title: `${failed.count} messaggi non consegnati`,
      description: "Negli ultimi 7 giorni",
      href: "/app/comunicazioni?stato=failed",
      tone: "red",
    });
  for (const job of ("data" in imports ? imports.data : []) ?? []) {
    out.push({
      id: `import-${job.id}`,
      title: job.status === "completed" ? "Importazione CIRCE completata" : "Importazione CIRCE in sospeso",
      description:
        job.status === "completed"
          ? `${job.created_count} creati · ${job.updated_count} aggiornati · ${job.error_count} errori`
          : "Anteprima pronta da confermare",
      href: `/app/importazione/${job.id}`,
      tone: "blue",
    });
  }
  return out;
}
