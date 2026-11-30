import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getContext, isStaff } from "@/lib/auth";

/** GDPR data export (right of access / portability): everything ServiceDue stores about one customer. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  if (!isStaff(ctx)) return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Non trovato" }, { status: 404 });
  const supabase = await createClient();
  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!customer) return NextResponse.json({ error: "Non trovato" }, { status: 404 });

  const [properties, systems, appointments, documents, communications, consents] = await Promise.all([
    supabase.from("properties").select("*").eq("customer_id", id),
    supabase.from("systems").select("*, generators(*), maintenance_records(*), inspections(*)").eq("customer_id", id),
    supabase.from("appointments").select("*").eq("customer_id", id),
    supabase.from("documents").select("id, category, file_name, mime_type, size_bytes, created_at").eq("customer_id", id),
    supabase.from("communication_logs").select("channel, purpose, recipient, subject, body, status, sent_at, created_at").eq("customer_id", id),
    supabase.from("consent_records").select("*").eq("customer_id", id),
  ]);

  const payload = {
    exported_at: new Date().toISOString(),
    controller: { name: ctx.org.name, vat_number: ctx.org.vat_number, email: ctx.org.email },
    customer,
    properties: properties.data ?? [],
    systems: systems.data ?? [],
    appointments: appointments.data ?? [],
    documents: documents.data ?? [],
    communications: communications.data ?? [],
    consent_records: consents.data ?? [],
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="dati-cliente-${id.slice(0, 8)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
