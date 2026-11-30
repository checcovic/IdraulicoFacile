import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Applies each organization's configurable retention policy: deletes communication logs and
 * reminders, and audit logs, older than the configured number of months. Also clears old
 * rate-limit counters.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const { data: settings } = await admin
    .from("organization_settings")
    .select("organization_id, retention_months_communications, retention_months_audit");
  let orgs = 0;
  for (const s of settings ?? []) {
    const commCutoff = new Date();
    commCutoff.setMonth(commCutoff.getMonth() - s.retention_months_communications);
    const auditCutoff = new Date();
    auditCutoff.setMonth(auditCutoff.getMonth() - s.retention_months_audit);
    await admin.from("communication_logs").delete().eq("organization_id", s.organization_id).lt("created_at", commCutoff.toISOString());
    await admin.from("reminders").delete().eq("organization_id", s.organization_id).lt("created_at", commCutoff.toISOString()).neq("status", "queued");
    await admin.from("audit_logs").delete().eq("organization_id", s.organization_id).lt("created_at", auditCutoff.toISOString());
    orgs++;
  }
  await admin.from("rate_limits").delete().lt("window_start", new Date(Date.now() - 2 * 86_400_000).toISOString());
  return NextResponse.json({ ok: true, organizations: orgs });
}
