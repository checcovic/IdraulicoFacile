import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getContext, isStaff } from "@/lib/auth";
import { exportResponse, type Column } from "@/lib/export";
import { formatDate } from "@/lib/format";
import { SYSTEM_CATEGORY_LABELS } from "@/lib/domain";
import type { ImportSummary } from "@/lib/circe/service";
import type { ImportRecord } from "@/lib/circe/parser";
import type { RecordMatch } from "@/lib/circe/match";

export const runtime = "nodejs";

/** Import report: every parsed record with its match status, warnings and errors. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  if (!ctx || !isStaff(ctx)) return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  const { id } = await params;
  const supabase = await createClient();
  const { data: job } = await supabase.from("import_jobs").select("summary").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Non trovato" }, { status: 404 });
  const summary = job.summary as ImportSummary;
  const rows = summary.records.map((r, i) => ({ r, m: summary.matches[i] }));
  const STATUS: Record<string, string> = { new: "Nuovo", duplicate: "Già presente", error: "Errore", in_file_duplicate: "Doppio nei file" };
  type Row = { r: ImportRecord; m: RecordMatch };
  const cols: Column<Row>[] = [
    { header: "File", value: ({ r }) => r.fileName },
    { header: "Riferimento", value: ({ r }) => r.ref },
    { header: "Esito analisi", value: ({ m }) => STATUS[m.status] },
    { header: "Codice CIRCE", value: ({ r }) => r.system.circe_code },
    { header: "Codice catasto", value: ({ r }) => r.system.regional_code },
    { header: "Tipologia", value: ({ r }) => SYSTEM_CATEGORY_LABELS[r.system.category] },
    { header: "Categoria nel file", value: ({ r }) => r.system.category_raw },
    { header: "Marca", value: ({ r }) => r.system.manufacturer },
    { header: "Modello", value: ({ r }) => r.system.model },
    { header: "Matricola", value: ({ r }) => r.system.serial_number },
    { header: "Installazione", value: ({ r }) => formatDate(r.system.installation_date) },
    { header: "Potenza kW", value: ({ r }) => r.system.thermal_power_kw },
    { header: "Combustibile", value: ({ r }) => r.system.fuel_type },
    { header: "Generatori", value: ({ r }) => r.generators.length },
    { header: "Responsabile", value: ({ r }) => r.responsible.company_name || [r.responsible.first_name, r.responsible.last_name].filter(Boolean).join(" ") },
    { header: "Codice fiscale", value: ({ r }) => r.responsible.tax_code },
    { header: "Partita IVA", value: ({ r }) => r.responsible.vat_number },
    { header: "Indirizzo", value: ({ r }) => r.address.address },
    { header: "CAP", value: ({ r }) => r.address.postal_code },
    { header: "Comune", value: ({ r }) => r.address.municipality },
    { header: "Ultima manutenzione", value: ({ r }) => formatDate(r.system.last_maintenance_date) },
    { header: "Ultimo controllo efficienza", value: ({ r }) => formatDate(r.inspections.map((x) => x.date).filter(Boolean).sort().at(-1) ?? null) },
    { header: "Differenze", value: ({ m }) => m.diffs.map((d) => d.field).join(", ") },
    { header: "Errori", value: ({ r }) => r.errors.join(" | "), width: 40 },
    { header: "Avvisi", value: ({ r }) => r.warnings.join(" | "), width: 40 },
  ];
  return exportResponse(rows, cols, `importazione-circe-${id.slice(0, 8)}`, request.nextUrl.searchParams.get("format"));
}
