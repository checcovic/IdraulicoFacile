import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_MAPPING, normalizeMapping, type ImportMapping } from "./mapping";
import { discoverPaths, processXmlFile, type DiscoveredPath, type ImportRecord } from "./parser";
import { matchRecords, type ExistingCustomer, type ExistingSystem, type RecordMatch } from "./match";
import { initialDeadline, resolveIntervalMonths, addMonths } from "@/lib/maintenance";
import { romeToday } from "@/lib/format";
import type { OrgSettings } from "@/lib/auth";
import { customerDisplayName } from "@/lib/utils";

export interface ImportSummary {
  mappingId: string | null;
  mappingName: string;
  files: { name: string; records: number; error?: string }[];
  records: ImportRecord[];
  matches: RecordMatch[];
  discovered: DiscoveredPath[];
  customerNames: Record<string, string>;
  processed: number;
}

export interface Decision {
  action: "create" | "skip" | "update";
  fields?: string[];
  customerId?: string | null; // explicit customer; null = create new
}

export async function loadMapping(supabase: SupabaseClient, orgId: string, mappingId?: string | null) {
  let q = supabase.from("import_mappings").select("id, name, mapping").eq("organization_id", orgId).eq("source", "circe");
  q = mappingId ? q.eq("id", mappingId) : q.eq("is_default", true);
  const { data } = await q.limit(1).maybeSingle();
  if (data) return { id: data.id as string, name: data.name as string, mapping: normalizeMapping(data.mapping) };
  return { id: null, name: "Mappatura predefinita (da verificare)", mapping: DEFAULT_MAPPING };
}

export function parseFiles(files: { name: string; data: Uint8Array }[], mapping: ImportMapping) {
  const records: ImportRecord[] = [];
  const fileResults: ImportSummary["files"] = [];
  let discovered: DiscoveredPath[] = [];
  for (const f of files) {
    const res = processXmlFile(f.name, f.data, mapping);
    fileResults.push({ name: f.name, records: res.records.length, error: res.error });
    records.push(...res.records);
    if (res.tree && discovered.length < 400) {
      const seen = new Set(discovered.map((d) => d.path));
      discovered = [...discovered, ...discoverPaths(res.tree).filter((d) => !seen.has(d.path))].slice(0, 400);
    }
  }
  return { records, files: fileResults, discovered };
}

export async function matchAgainstDb(supabase: SupabaseClient, orgId: string, records: ImportRecord[]) {
  const [systems, customers] = await Promise.all([
    supabase
      .from("systems")
      .select("id, customer_id, circe_code, regional_code, serial_number, manufacturer, model, category, installation_date, thermal_power_kw, fuel_type, last_maintenance_date")
      .eq("organization_id", orgId)
      .limit(20000),
    supabase
      .from("customers")
      .select("id, first_name, last_name, company_name, tax_code, vat_number, email, municipality")
      .eq("organization_id", orgId)
      .limit(50000),
  ]);
  const matches = matchRecords(records, (systems.data ?? []) as ExistingSystem[], (customers.data ?? []) as ExistingCustomer[]);
  const ids = new Set(matches.flatMap((m) => (m.customer.kind === "new" ? [] : [m.customer.id])));
  const customerNames: Record<string, string> = {};
  for (const c of customers.data ?? []) if (ids.has(c.id)) customerNames[c.id] = customerDisplayName(c);
  return { matches, customerNames };
}

export function defaultDecision(m: RecordMatch): Decision {
  if (m.status === "new") return { action: "create" };
  return { action: "skip" }; // duplicates are never overwritten unless the user chooses to
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Processes a single record. Throws on failure (caller logs into import_errors). */
export async function commitRecord(
  supabase: SupabaseClient,
  orgId: string,
  settings: OrgSettings,
  record: ImportRecord,
  match: RecordMatch,
  decision: Decision,
): Promise<"created" | "updated" | "skipped"> {
  if (decision.action === "skip" || match.status === "error" || match.status === "in_file_duplicate") return "skipped";

  if (decision.action === "update") {
    if (!match.existingSystemId) throw new Error("Impianto esistente non trovato");
    const allowed = new Set(decision.fields ?? match.diffs.map((d) => d.field));
    const patch: Record<string, unknown> = {};
    for (const d of match.diffs) if (allowed.has(d.field)) patch[d.field] = d.incoming;
    if (Object.keys(patch).length) {
      const { error } = await supabase.from("systems").update(patch).eq("id", match.existingSystemId).eq("organization_id", orgId);
      if (error) throw error;
    }
    await addHistory(supabase, orgId, match.existingSystemId, record);
    if (patch.last_maintenance_date) {
      const { data: sys } = await supabase.from("systems").select("category, maintenance_interval_months").eq("id", match.existingSystemId).single();
      if (sys) {
        const due = addMonths(String(patch.last_maintenance_date), resolveIntervalMonths(sys, settings));
        // Recalculate only deadlines generated automatically (e.g. "unknown history → due today");
        // deadlines set by hand in ServiceDue are never overwritten by an import.
        const { data: moved } = await supabase
          .from("maintenance_records")
          .update({ due_date: due, status: "programmata" })
          .eq("system_id", match.existingSystemId)
          .in("status", ["programmata", "da_contattare"])
          .in("source", ["auto", "import"])
          .select("id");
        if (moved?.length) await supabase.from("systems").update({ next_maintenance_date: due }).eq("id", match.existingSystemId);
      }
    }
    return "updated";
  }

  // ── create ──
  let customerId: string | null =
    decision.customerId !== undefined ? decision.customerId : match.customer.kind === "existing" ? match.customer.id : null;
  const r = record.responsible;
  if (!customerId) {
    const lastName = r.last_name ?? (r.company_name ? null : r.tax_code ? `Responsabile ${r.tax_code}` : "Responsabile impianto");
    const { data, error } = await supabase
      .from("customers")
      .insert({
        organization_id: orgId,
        first_name: r.first_name,
        last_name: lastName,
        company_name: r.company_name,
        tax_code: r.tax_code && /^[A-Z0-9]{11,16}$/.test(r.tax_code) ? r.tax_code : null,
        vat_number: r.vat_number && /^\d{11}$/.test(r.vat_number) ? r.vat_number : null,
        email: r.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email) ? r.email : null,
        pec: r.pec && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.pec) ? r.pec.toLowerCase() : null,
        phone: r.phone,
        address: record.address.address,
        postal_code: record.address.postal_code,
        municipality: record.address.municipality,
        province: record.address.province,
        internal_notes: `Importato dal catasto CIRCE (${record.ref}).`,
      })
      .select("id")
      .single();
    if (error) throw error;
    customerId = data.id as string;
  }

  let propertyId: string | null = null;
  if (record.address.address) {
    const { data: props } = await supabase.from("properties").select("id, address, municipality").eq("customer_id", customerId);
    const existing = (props ?? []).find(
      (p) => norm(p.address) === norm(record.address.address) && norm(p.municipality) === norm(record.address.municipality),
    );
    if (existing) propertyId = existing.id;
    else {
      const { data, error } = await supabase
        .from("properties")
        .insert({
          organization_id: orgId,
          customer_id: customerId,
          label: "Ubicazione impianto",
          address: record.address.address,
          postal_code: record.address.postal_code,
          municipality: record.address.municipality,
          province: record.address.province,
        })
        .select("id")
        .single();
      if (error) throw error;
      propertyId = data.id as string;
    }
  }

  const s = record.system;
  const interval = resolveIntervalMonths({ category: s.category }, settings);
  const deadline = initialDeadline(
    { last_maintenance_date: s.last_maintenance_date, next_maintenance_date: s.next_maintenance_date, installation_date: s.installation_date },
    interval,
    romeToday(),
  );
  const latestInspection = record.inspections.filter((i) => i.date).map((i) => i.date!).sort().at(-1) ?? null;
  const nextInspection = record.inspections.filter((i) => i.next_date).map((i) => i.next_date!).sort().at(-1) ?? null;

  const { data: sys, error: sysErr } = await supabase
    .from("systems")
    .insert({
      organization_id: orgId,
      customer_id: customerId,
      property_id: propertyId,
      category: s.category,
      manufacturer: s.manufacturer,
      model: s.model,
      serial_number: s.serial_number,
      installation_date: s.installation_date,
      thermal_power_kw: s.thermal_power_kw,
      fuel_type: s.fuel_type,
      regional_code: s.regional_code,
      circe_code: s.circe_code,
      last_maintenance_date: s.last_maintenance_date,
      next_maintenance_date: deadline.due_date,
      last_efficiency_check: latestInspection,
      next_efficiency_check: nextInspection,
      notes: s.category_raw && s.category === "altro" ? `Categoria CIRCE: ${s.category_raw}` : null,
    })
    .select("id")
    .single();
  if (sysErr) throw sysErr;
  const systemId = sys.id as string;

  if (record.generators.length) {
    const { error } = await supabase.from("generators").insert(
      record.generators.map((g, i) => ({
        organization_id: orgId,
        system_id: systemId,
        position: i + 1,
        ...g,
      })),
    );
    if (error) throw error;
  }
  const { error: mErr } = await supabase.from("maintenance_records").insert({
    organization_id: orgId,
    system_id: systemId,
    due_date: deadline.due_date,
    status: deadline.status,
    source: "auto",
  });
  if (mErr) throw mErr;
  await addHistory(supabase, orgId, systemId, record);
  return "created";
}

async function addHistory(supabase: SupabaseClient, orgId: string, systemId: string, record: ImportRecord) {
  const [{ data: maint }, { data: insp }] = await Promise.all([
    supabase.from("maintenance_records").select("completed_on").eq("system_id", systemId).eq("status", "completata"),
    supabase.from("inspections").select("performed_on, due_date").eq("system_id", systemId),
  ]);
  const doneDates = new Set((maint ?? []).map((m) => m.completed_on));
  const newMaint = record.maintenance
    .filter((m) => !doneDates.has(m.date))
    .map((m) => ({
      organization_id: orgId,
      system_id: systemId,
      due_date: m.date,
      completed_on: m.date,
      status: "completata",
      notes: m.notes ? `CIRCE: ${m.notes}` : "Importato da CIRCE",
      source: "import",
    }));
  if (newMaint.length) {
    const { error } = await supabase.from("maintenance_records").insert(newMaint);
    if (error) throw error;
  }
  const inspDates = new Set((insp ?? []).map((i) => i.performed_on ?? i.due_date));
  const newInsp = record.inspections
    .filter((i) => !inspDates.has(i.date ?? i.next_date))
    .map((i) => ({
      organization_id: orgId,
      system_id: systemId,
      performed_on: i.date,
      due_date: i.date ? i.next_date ?? i.date : i.next_date,
      status: i.date ? "completato" : "programmato",
      result: i.result,
      report_code: i.report_code,
      section: i.section,
      source: "import",
    }));
  if (newInsp.length) {
    const { error } = await supabase.from("inspections").insert(newInsp);
    if (error) throw error;
  }
}
