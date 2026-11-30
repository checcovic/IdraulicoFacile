import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, romeToday } from "@/lib/format";
import { MAINTENANCE_STATUSES, SYSTEM_CATEGORIES } from "@/lib/domain";

export interface MaintenanceFilters {
  stato?: string;
  periodo?: string; // mese | 30 | 90 | scadute
  dal?: string;
  al?: string;
  comune?: string;
  cap?: string;
  zona?: string;
  tipo?: string;
  tecnico?: string;
  q?: string;
}

/** Builds the maintenance_overview query shared by the list page and the export endpoint. */
export function maintenanceQuery(supabase: SupabaseClient, orgId: string, f: MaintenanceFilters, opts: { count?: boolean } = {}) {
  let q = supabase
    .from("maintenance_overview")
    .select("*", opts.count ? { count: "exact" } : undefined)
    .eq("organization_id", orgId);

  const today = romeToday();
  if (f.stato && (MAINTENANCE_STATUSES as readonly string[]).includes(f.stato)) {
    q = q.eq("effective_status", f.stato);
  } else if (f.stato === "aperte" || !f.stato) {
    q = q.in("effective_status", ["programmata", "in_scadenza", "scaduta", "da_contattare"]);
  }
  if (f.periodo === "mese") {
    const end = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).toISOString().slice(0, 10);
    q = q.gte("due_date", `${today.slice(0, 7)}-01`).lte("due_date", end);
  } else if (f.periodo === "30" || f.periodo === "90") {
    q = q.gte("due_date", today).lte("due_date", addDays(today, Number(f.periodo)));
  }
  if (f.dal && /^\d{4}-\d{2}-\d{2}$/.test(f.dal)) q = q.gte("due_date", f.dal);
  if (f.al && /^\d{4}-\d{2}-\d{2}$/.test(f.al)) q = q.lte("due_date", f.al);
  if (f.comune) q = q.eq("municipality", f.comune);
  if (f.cap && /^\d{5}$/.test(f.cap)) q = q.eq("postal_code", f.cap);
  if (f.zona) q = q.eq("area", f.zona);
  if (f.tipo && (SYSTEM_CATEGORIES as readonly string[]).includes(f.tipo)) q = q.eq("category", f.tipo);
  if (f.tecnico === "nessuno") q = q.is("technician_id", null);
  else if (f.tecnico && /^[0-9a-f-]{36}$/i.test(f.tecnico)) q = q.eq("technician_id", f.tecnico);
  if (f.q) {
    const s = f.q.replace(/[\\%_,()"'*:]/g, " ").trim();
    if (s) q = q.or(`customer_name.ilike.%${s}%,address.ilike.%${s}%,circe_code.ilike.%${s}%`);
  }
  return q;
}
