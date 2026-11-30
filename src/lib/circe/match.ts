/**
 * Duplicate detection and customer matching for imported records (pure functions).
 *
 * Systems are duplicates when the CIRCE code matches, or the regional code matches, or
 * manufacturer + serial number match.
 * Customers are linked AUTOMATICALLY only on reliable keys (codice fiscale, partita IVA). A match
 * on email, or on name + municipality, is only offered as a suggestion for manual review.
 */
import type { ImportRecord } from "./parser";

export interface ExistingSystem {
  id: string;
  customer_id: string;
  circe_code: string | null;
  regional_code: string | null;
  serial_number: string | null;
  manufacturer: string | null;
  model: string | null;
  category: string;
  installation_date: string | null;
  thermal_power_kw: number | null;
  fuel_type: string | null;
  last_maintenance_date: string | null;
}

export interface ExistingCustomer {
  id: string;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  tax_code: string | null;
  vat_number: string | null;
  email: string | null;
  municipality: string | null;
}

export interface FieldDiff {
  field: string;
  current: string | number | null;
  incoming: string | number | null;
}

export interface RecordMatch {
  ref: string;
  status: "new" | "duplicate" | "error" | "in_file_duplicate";
  existingSystemId?: string;
  diffs: FieldDiff[];
  customer:
    | { kind: "existing"; id: string; reason: "codice_fiscale" | "partita_iva" | "impianto_esistente" }
    | { kind: "suggested"; id: string; reason: "email" | "nome_comune" }
    | { kind: "new" };
}

export const DIFF_FIELDS = [
  "circe_code",
  "regional_code",
  "category",
  "manufacturer",
  "model",
  "serial_number",
  "installation_date",
  "thermal_power_kw",
  "fuel_type",
  "last_maintenance_date",
] as const;

const norm = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function systemKey(s: { circe_code?: string | null; regional_code?: string | null; manufacturer?: string | null; serial_number?: string | null }): string[] {
  const keys: string[] = [];
  if (s.circe_code) keys.push(`circe:${norm(s.circe_code)}`);
  if (s.regional_code) keys.push(`reg:${norm(s.regional_code)}`);
  if (s.serial_number) keys.push(`sn:${norm(s.manufacturer)}|${norm(s.serial_number)}`);
  return keys;
}

export function diffSystem(existing: ExistingSystem, incoming: ImportRecord["system"]): FieldDiff[] {
  const out: FieldDiff[] = [];
  for (const f of DIFF_FIELDS) {
    const cur = existing[f] ?? null;
    const inc = (incoming as Record<string, string | number | null>)[f] ?? null;
    if (inc === null || inc === "") continue; // never propose blanking a field
    if (f === "category" && inc === "altro") continue;
    const same = typeof inc === "number" ? Number(cur) === inc : norm(String(cur ?? "")) === norm(String(inc));
    if (!same) out.push({ field: f, current: cur as string | number | null, incoming: inc });
  }
  return out;
}

export function matchRecords(records: ImportRecord[], systems: ExistingSystem[], customers: ExistingCustomer[]): RecordMatch[] {
  const sysIndex = new Map<string, ExistingSystem>();
  for (const s of systems) for (const k of systemKey(s)) if (!sysIndex.has(k)) sysIndex.set(k, s);

  const byCF = new Map<string, ExistingCustomer>();
  const byVAT = new Map<string, ExistingCustomer>();
  const byEmail = new Map<string, ExistingCustomer[]>();
  const byNameTown = new Map<string, ExistingCustomer[]>();
  for (const c of customers) {
    if (c.tax_code) byCF.set(c.tax_code.toUpperCase(), c);
    if (c.vat_number) byVAT.set(c.vat_number, c);
    if (c.email) byEmail.set(c.email.toLowerCase(), [...(byEmail.get(c.email.toLowerCase()) ?? []), c]);
    const nk = `${norm(c.company_name || `${c.last_name ?? ""}${c.first_name ?? ""}`)}|${norm(c.municipality)}`;
    byNameTown.set(nk, [...(byNameTown.get(nk) ?? []), c]);
  }

  const seenInFile = new Set<string>();
  return records.map((r) => {
    const match: RecordMatch = { ref: r.ref, status: "new", diffs: [], customer: { kind: "new" } };
    if (r.errors.length) {
      match.status = "error";
      return match;
    }
    const keys = systemKey(r.system);
    if (keys.some((k) => seenInFile.has(k))) {
      match.status = "in_file_duplicate";
      return match;
    }
    keys.forEach((k) => seenInFile.add(k));

    const existing = keys.map((k) => sysIndex.get(k)).find(Boolean);
    if (existing) {
      match.status = "duplicate";
      match.existingSystemId = existing.id;
      match.diffs = diffSystem(existing, r.system);
    }

    const rp = r.responsible;
    const cf = rp.tax_code ? byCF.get(rp.tax_code) : undefined;
    const vat = rp.vat_number ? byVAT.get(rp.vat_number) : undefined;
    if (cf) match.customer = { kind: "existing", id: cf.id, reason: "codice_fiscale" };
    else if (vat) match.customer = { kind: "existing", id: vat.id, reason: "partita_iva" };
    else if (existing) match.customer = { kind: "existing", id: existing.customer_id, reason: "impianto_esistente" };
    else {
      const emailHits = rp.email ? byEmail.get(rp.email) : undefined;
      const nk = `${norm(rp.company_name || `${rp.last_name ?? ""}${rp.first_name ?? ""}`)}|${norm(r.address.municipality)}`;
      const nameHits = byNameTown.get(nk);
      if (emailHits?.length === 1) match.customer = { kind: "suggested", id: emailHits[0].id, reason: "email" };
      else if (nameHits?.length === 1 && nk !== "|") match.customer = { kind: "suggested", id: nameHits[0].id, reason: "nome_comune" };
    }
    return match;
  });
}
