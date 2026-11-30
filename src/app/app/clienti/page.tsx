import Link from "next/link";
import type { Metadata } from "next";
import { Download, Plus, Users } from "lucide-react";
import { requireContext, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { customerDisplayName, escapeIlike } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, Card, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { EmptyState, PageHeader, Pagination } from "@/components/shared";
import { FilterBar, FilterSelect, buildQuery } from "@/components/filter-bar";

export const metadata: Metadata = { title: "Clienti" };
const PAGE_SIZE = 25;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; comune?: string; archiviati?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const supabase = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);

  let query = supabase
    .from("customers")
    .select("id, first_name, last_name, company_name, tax_code, email, mobile, phone, municipality, province, archived_at, systems(count)", {
      count: "exact",
    })
    .eq("organization_id", ctx.org.id);
  query = sp.archiviati === "1" ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (sp.comune) query = query.eq("municipality", sp.comune);
  const q = escapeIlike(sp.q ?? "");
  if (q) {
    const like = `%${q}%`;
    query = query.or(
      `last_name.ilike.${like},first_name.ilike.${like},company_name.ilike.${like},tax_code.ilike.${like},vat_number.ilike.${like},email.ilike.${like},mobile.ilike.${like},phone.ilike.${like},address.ilike.${like}`,
    );
  }
  const { data: customers, count } = await query
    .order("last_name", { ascending: true, nullsFirst: false })
    .order("company_name", { ascending: true })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const { data: muniRows } = await supabase
    .from("customers")
    .select("municipality")
    .eq("organization_id", ctx.org.id)
    .not("municipality", "is", null)
    .limit(5000);
  const municipalities = [...new Set((muniRows ?? []).map((r) => r.municipality as string))].sort((a, b) => a.localeCompare(b, "it"));

  const exportQs = buildQuery({ q: sp.q, comune: sp.comune, archiviati: sp.archiviati });

  return (
    <>
      <PageHeader
        title="Clienti"
        description={`${count ?? 0} ${sp.archiviati === "1" ? "clienti archiviati" : "clienti attivi"}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/clienti${exportQs}${exportQs ? "&" : "?"}format=xlsx`}>
                <Download /> Excel
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/api/export/clienti${exportQs}${exportQs ? "&" : "?"}format=csv`}>
                <Download /> CSV
              </a>
            </Button>
            {isStaff(ctx) && (
              <Button asChild>
                <Link href="/app/clienti/nuovo">
                  <Plus /> Nuovo cliente
                </Link>
              </Button>
            )}
          </>
        }
      />
      <Card>
        <FilterBar action="/app/clienti" q={sp.q} placeholder="Nome, codice fiscale, P. IVA, email, telefono…">
          <FilterSelect name="comune" value={sp.comune} placeholder="Tutti i comuni" options={municipalities.map((m) => ({ value: m, label: m }))} />
          <FilterSelect
            name="archiviati"
            value={sp.archiviati}
            placeholder="Attivi"
            options={[{ value: "1", label: "Archiviati" }]}
            className="sm:w-32"
          />
        </FilterBar>
        {!customers || customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={q || sp.comune ? "Nessun cliente corrisponde ai filtri" : "Nessun cliente"}
            description={q || sp.comune ? "Prova a modificare la ricerca." : "Aggiungi il primo cliente o importa i dati dal catasto CIRCE."}
            action={
              isStaff(ctx) && !q ? (
                <Button asChild>
                  <Link href="/app/clienti/nuovo">Nuovo cliente</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH>Cliente</TH>
                  <TH className="hidden md:table-cell">Codice fiscale</TH>
                  <TH className="hidden lg:table-cell">Contatti</TH>
                  <TH>Comune</TH>
                  <TH className="text-right">Impianti</TH>
                </TR>
              </THead>
              <TBody>
                {customers.map((c) => (
                  <TR key={c.id}>
                    <TD>
                      <Link href={`/app/clienti/${c.id}`} className="font-medium hover:text-primary">
                        {customerDisplayName(c)}
                      </Link>
                      {c.archived_at && <Badge className="ml-2">Archiviato</Badge>}
                    </TD>
                    <TD className="hidden font-mono text-xs md:table-cell">{c.tax_code ?? "—"}</TD>
                    <TD className="hidden text-muted-foreground lg:table-cell">
                      {[c.mobile || c.phone, c.email].filter(Boolean).join(" · ") || "—"}
                    </TD>
                    <TD>{c.municipality ? `${c.municipality}${c.province ? ` (${c.province})` : ""}` : "—"}</TD>
                    <TD className="tabular text-right">{(c.systems as unknown as { count: number }[])?.[0]?.count ?? 0}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={count ?? 0}
              hrefFor={(p) => `/app/clienti${buildQuery({ q: sp.q, comune: sp.comune, archiviati: sp.archiviati, page: p })}`}
            />
          </>
        )}
      </Card>
    </>
  );
}
