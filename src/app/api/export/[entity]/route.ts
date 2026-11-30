import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getContext, isStaff, can } from "@/lib/auth";
import { exportResponse, type Column } from "@/lib/export";
import { formatDate, formatDateTime } from "@/lib/format";
import { customerDisplayName, escapeIlike } from "@/lib/utils";
import { MAINTENANCE_STATUS_LABELS, SYSTEM_CATEGORIES, SYSTEM_CATEGORY_LABELS, type EffectiveMaintenanceStatus, type SystemCategory } from "@/lib/domain";
import { maintenanceQuery } from "@/app/app/manutenzioni/query";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export async function GET(request: NextRequest, { params }: { params: Promise<{ entity: string }> }) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  if (!isStaff(ctx)) return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  if (!(await rateLimit("export", ctx.userId, 60, 3600))) return NextResponse.json({ error: "Troppe esportazioni" }, { status: 429 });
  const { entity } = await params;
  const sp = request.nextUrl.searchParams;
  const format = sp.get("format");
  const supabase = await createClient();
  const org = ctx.org.id;

  if (entity === "clienti") {
    let q = supabase.from("customers").select("*").eq("organization_id", org);
    q = sp.get("archiviati") === "1" ? q.not("archived_at", "is", null) : q.is("archived_at", null);
    if (sp.get("comune")) q = q.eq("municipality", sp.get("comune")!);
    const term = escapeIlike(sp.get("q") ?? "");
    if (term) q = q.or(`last_name.ilike.%${term}%,first_name.ilike.%${term}%,company_name.ilike.%${term}%,tax_code.ilike.%${term}%,email.ilike.%${term}%`);
    const { data } = await q.order("last_name").limit(50000);
    const cols: Column<Row>[] = [
      { header: "Nome", value: (r) => s(r.first_name) },
      { header: "Cognome", value: (r) => s(r.last_name) },
      { header: "Ragione sociale", value: (r) => s(r.company_name) },
      { header: "Codice fiscale", value: (r) => s(r.tax_code) },
      { header: "Partita IVA", value: (r) => s(r.vat_number) },
      { header: "Telefono", value: (r) => s(r.phone) },
      { header: "Cellulare", value: (r) => s(r.mobile) },
      { header: "Email", value: (r) => s(r.email), width: 28 },
      { header: "PEC", value: (r) => s(r.pec) },
      { header: "Indirizzo", value: (r) => s(r.address), width: 30 },
      { header: "CAP", value: (r) => s(r.postal_code) },
      { header: "Comune", value: (r) => s(r.municipality) },
      { header: "Provincia", value: (r) => s(r.province) },
      { header: "Consenso marketing", value: (r) => (r.marketing_consent ? "Sì" : "No") },
      { header: "No promemoria", value: (r) => (r.service_comms_opt_out ? "Sì" : "No") },
      { header: "Note", value: (r) => s(r.notes), width: 40 },
      { header: "Creato il", value: (r) => formatDate(s(r.created_at)) },
    ];
    return exportResponse((data ?? []) as Row[], cols, "clienti", format);
  }

  if (entity === "impianti") {
    let q = supabase
      .from("systems")
      .select("*, customers(first_name, last_name, company_name), properties(address, postal_code, municipality, province)")
      .eq("organization_id", org);
    q = sp.get("dismessi") === "1" ? q.not("archived_at", "is", null) : q.is("archived_at", null);
    const tipo = sp.get("tipo");
    if (tipo && (SYSTEM_CATEGORIES as readonly string[]).includes(tipo)) q = q.eq("category", tipo);
    const term = escapeIlike(sp.get("q") ?? "");
    if (term) q = q.or(`manufacturer.ilike.%${term}%,model.ilike.%${term}%,serial_number.ilike.%${term}%,circe_code.ilike.%${term}%`);
    const { data } = await q.limit(50000);
    const cols: Column<Row>[] = [
      { header: "Cliente", value: (r) => customerDisplayName((r.customers ?? {}) as Parameters<typeof customerDisplayName>[0]), width: 28 },
      { header: "Tipologia", value: (r) => SYSTEM_CATEGORY_LABELS[r.category as SystemCategory] },
      { header: "Marca", value: (r) => s(r.manufacturer) },
      { header: "Modello", value: (r) => s(r.model) },
      { header: "Matricola", value: (r) => s(r.serial_number) },
      { header: "Codice CIRCE", value: (r) => s(r.circe_code) },
      { header: "Codice catasto", value: (r) => s(r.regional_code) },
      { header: "Indirizzo", value: (r) => s((r.properties as Row | null)?.address), width: 30 },
      { header: "Comune", value: (r) => s((r.properties as Row | null)?.municipality) },
      { header: "Installazione", value: (r) => formatDate(s(r.installation_date) || null) },
      { header: "Potenza kW", value: (r) => (r.thermal_power_kw == null ? "" : Number(r.thermal_power_kw)) },
      { header: "Combustibile", value: (r) => s(r.fuel_type) },
      { header: "Refrigerante", value: (r) => s(r.refrigerant_type) },
      { header: "Kg refrigerante", value: (r) => (r.refrigerant_kg == null ? "" : Number(r.refrigerant_kg)) },
      { header: "Ultima manutenzione", value: (r) => formatDate(s(r.last_maintenance_date) || null) },
      { header: "Prossima manutenzione", value: (r) => formatDate(s(r.next_maintenance_date) || null) },
      { header: "Periodicità mesi", value: (r) => (r.maintenance_interval_months == null ? "" : Number(r.maintenance_interval_months)) },
      { header: "Ultimo controllo efficienza", value: (r) => formatDate(s(r.last_efficiency_check) || null) },
      { header: "Prossimo controllo efficienza", value: (r) => formatDate(s(r.next_efficiency_check) || null) },
      { header: "Scadenza garanzia", value: (r) => formatDate(s(r.warranty_expires_on) || null) },
    ];
    return exportResponse((data ?? []) as Row[], cols, "impianti", format);
  }

  if (entity === "manutenzioni") {
    const filters = Object.fromEntries(sp.entries());
    const { data } = await maintenanceQuery(supabase, org, filters).order("due_date").limit(50000);
    const cols: Column<Row>[] = [
      { header: "Scadenza", value: (r) => formatDate(s(r.due_date)) },
      { header: "Stato", value: (r) => MAINTENANCE_STATUS_LABELS[r.effective_status as EffectiveMaintenanceStatus] ?? s(r.effective_status) },
      { header: "Cliente", value: (r) => s(r.customer_name), width: 28 },
      { header: "Telefono", value: (r) => s(r.customer_phone) },
      { header: "Email", value: (r) => s(r.customer_email) },
      { header: "Impianto", value: (r) => SYSTEM_CATEGORY_LABELS[r.category as SystemCategory] },
      { header: "Marca", value: (r) => s(r.manufacturer) },
      { header: "Codice CIRCE", value: (r) => s(r.circe_code) },
      { header: "Indirizzo", value: (r) => s(r.address), width: 30 },
      { header: "CAP", value: (r) => s(r.postal_code) },
      { header: "Comune", value: (r) => s(r.municipality) },
      { header: "Zona", value: (r) => s(r.area) },
      { header: "Tecnico", value: (r) => s(r.technician_name) },
      { header: "Appuntamento", value: (r) => (r.appointment_at ? formatDateTime(s(r.appointment_at)) : "") },
      { header: "Eseguita il", value: (r) => formatDate(s(r.completed_on) || null) },
      { header: "Importo €", value: (r) => (r.price == null ? "" : Number(r.price)) },
    ];
    return exportResponse((data ?? []) as Row[], cols, "manutenzioni", format);
  }

  if (entity === "comunicazioni") {
    const { data } = await supabase
      .from("communication_logs")
      .select("*, customers(first_name, last_name, company_name)")
      .eq("organization_id", org)
      .order("created_at", { ascending: false })
      .limit(50000);
    const cols: Column<Row>[] = [
      { header: "Data", value: (r) => formatDateTime(s(r.created_at)) },
      { header: "Cliente", value: (r) => (r.customers ? customerDisplayName(r.customers as Parameters<typeof customerDisplayName>[0]) : "") },
      { header: "Canale", value: (r) => s(r.channel) },
      { header: "Tipo", value: (r) => (r.purpose === "marketing" ? "Marketing" : "Servizio") },
      { header: "Destinatario", value: (r) => s(r.recipient) },
      { header: "Oggetto", value: (r) => s(r.subject), width: 40 },
      { header: "Stato", value: (r) => s(r.status) },
      { header: "Errore", value: (r) => s(r.error) },
      { header: "Costo €", value: (r) => Number(r.cost_cents ?? 0) / 100 },
    ];
    return exportResponse((data ?? []) as Row[], cols, "comunicazioni", format);
  }

  if (entity === "report") {
    if (!can(ctx, "reports")) return NextResponse.json({ error: "Non incluso nel piano" }, { status: 403 });
    const year = Number(sp.get("anno")) || new Date().getFullYear();
    const { data } = await supabase
      .from("maintenance_overview")
      .select("completed_on, price, category, technician_name, customer_name, municipality")
      .eq("organization_id", org)
      .eq("status", "completata")
      .gte("completed_on", `${year}-01-01`)
      .lte("completed_on", `${year}-12-31`)
      .order("completed_on")
      .limit(50000);
    const cols: Column<Row>[] = [
      { header: "Data", value: (r) => formatDate(s(r.completed_on)) },
      { header: "Cliente", value: (r) => s(r.customer_name), width: 28 },
      { header: "Comune", value: (r) => s(r.municipality) },
      { header: "Tipologia", value: (r) => SYSTEM_CATEGORY_LABELS[r.category as SystemCategory] },
      { header: "Tecnico", value: (r) => s(r.technician_name) },
      { header: "Importo €", value: (r) => (r.price == null ? "" : Number(r.price)) },
    ];
    return exportResponse((data ?? []) as Row[], cols, `manutenzioni-eseguite-${year}`, format);
  }

  return NextResponse.json({ error: "Esportazione non disponibile" }, { status: 404 });
}
