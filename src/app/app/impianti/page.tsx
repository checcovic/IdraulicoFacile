import Link from "next/link";
import type { Metadata } from "next";
import { Download, Flame, Plus } from "lucide-react";
import { requireContext, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { customerDisplayName, escapeIlike } from "@/lib/utils";
import { formatDate, romeToday } from "@/lib/format";
import { SYSTEM_CATEGORIES, SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { effectiveStatus } from "@/lib/maintenance";
import { Button } from "@/components/ui/button";
import { Badge, Card, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { EmptyState, MaintenanceStatusBadge, PageHeader, Pagination } from "@/components/shared";
import { FilterBar, FilterSelect, buildQuery } from "@/components/filter-bar";

export const metadata: Metadata = { title: "Impianti" };
const PAGE_SIZE = 25;

export default async function SystemsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tipo?: string; dismessi?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const supabase = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);
  const today = romeToday();

  let query = supabase
    .from("systems")
    .select(
      "id, category, manufacturer, model, serial_number, circe_code, next_maintenance_date, next_efficiency_check, archived_at, customers(id, first_name, last_name, company_name), properties(address, municipality)",
      { count: "exact" },
    )
    .eq("organization_id", ctx.org.id);
  query = sp.dismessi === "1" ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (sp.tipo && (SYSTEM_CATEGORIES as readonly string[]).includes(sp.tipo)) query = query.eq("category", sp.tipo);
  const q = escapeIlike(sp.q ?? "");
  if (q) {
    query = query.or(
      `manufacturer.ilike.%${q}%,model.ilike.%${q}%,serial_number.ilike.%${q}%,circe_code.ilike.%${q}%,regional_code.ilike.%${q}%,fuel_type.ilike.%${q}%`,
    );
  }
  const { data: systems, count } = await query
    .order("next_maintenance_date", { ascending: true, nullsFirst: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const exportQs = buildQuery({ q: sp.q, tipo: sp.tipo, dismessi: sp.dismessi });
  const sep = exportQs ? "&" : "?";

  return (
    <>
      <PageHeader
        title="Impianti"
        description={`${count ?? 0} impianti ${sp.dismessi === "1" ? "dismessi" : "attivi"}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/impianti${exportQs}${sep}format=xlsx`}><Download /> Excel</a>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/api/export/impianti${exportQs}${sep}format=csv`}><Download /> CSV</a>
            </Button>
            {isStaff(ctx) && (
              <Button asChild>
                <Link href="/app/impianti/nuovo"><Plus /> Nuovo impianto</Link>
              </Button>
            )}
          </>
        }
      />
      <Card>
        <FilterBar action="/app/impianti" q={sp.q} placeholder="Marca, modello, matricola, codice CIRCE…">
          <FilterSelect name="tipo" value={sp.tipo} placeholder="Tutte le tipologie" options={SYSTEM_CATEGORIES.map((c) => ({ value: c, label: SYSTEM_CATEGORY_LABELS[c] }))} className="sm:w-52" />
          <FilterSelect name="dismessi" value={sp.dismessi} placeholder="Attivi" options={[{ value: "1", label: "Dismessi" }]} className="sm:w-32" />
        </FilterBar>
        {!systems || systems.length === 0 ? (
          <EmptyState
            icon={Flame}
            title={q || sp.tipo ? "Nessun impianto corrisponde ai filtri" : "Nessun impianto registrato"}
            description={q || sp.tipo ? undefined : "Registra un impianto dalla scheda cliente oppure importa i file XML del catasto CIRCE."}
            action={
              isStaff(ctx) && !q ? (
                <div className="flex gap-2">
                  <Button asChild><Link href="/app/impianti/nuovo">Nuovo impianto</Link></Button>
                  <Button asChild variant="outline"><Link href="/app/importazione">Importa da CIRCE</Link></Button>
                </div>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH>Impianto</TH>
                  <TH>Cliente</TH>
                  <TH className="hidden lg:table-cell">Ubicazione</TH>
                  <TH className="hidden md:table-cell">CIRCE</TH>
                  <TH>Manutenzione</TH>
                  <TH className="hidden xl:table-cell">Controllo efficienza</TH>
                </TR>
              </THead>
              <TBody>
                {systems.map((s) => {
                  const c = s.customers as unknown as { id: string; first_name: string | null; last_name: string | null; company_name: string | null } | null;
                  const p = s.properties as unknown as { address: string; municipality: string | null } | null;
                  return (
                    <TR key={s.id}>
                      <TD>
                        <Link href={`/app/impianti/${s.id}`} className="font-medium hover:text-primary">
                          {SYSTEM_CATEGORY_LABELS[s.category as SystemCategory]}
                        </Link>
                        <p className="text-xs text-muted-foreground">{[s.manufacturer, s.model].filter(Boolean).join(" ") || "—"}</p>
                        {s.archived_at && <Badge className="mt-1">Dismesso</Badge>}
                      </TD>
                      <TD>{c ? <Link href={`/app/clienti/${c.id}`} className="hover:text-primary">{customerDisplayName(c)}</Link> : "—"}</TD>
                      <TD className="hidden text-muted-foreground lg:table-cell">{p ? `${p.address}${p.municipality ? `, ${p.municipality}` : ""}` : "—"}</TD>
                      <TD className="hidden font-mono text-xs md:table-cell">{s.circe_code ?? "—"}</TD>
                      <TD>
                        <div className="flex items-center gap-2">
                          <span className="tabular">{formatDate(s.next_maintenance_date)}</span>
                          {s.next_maintenance_date && !s.archived_at && (
                            <MaintenanceStatusBadge status={effectiveStatus({ status: "programmata", due_date: s.next_maintenance_date }, today, ctx.settings.due_soon_days)} />
                          )}
                        </div>
                      </TD>
                      <TD className="tabular hidden xl:table-cell">{formatDate(s.next_efficiency_check)}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(p) => `/app/impianti${buildQuery({ q: sp.q, tipo: sp.tipo, dismessi: sp.dismessi, page: p })}`} />
          </>
        )}
      </Card>
    </>
  );
}
