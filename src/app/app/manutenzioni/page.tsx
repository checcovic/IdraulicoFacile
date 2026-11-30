import type { Metadata } from "next";
import { Download, Wrench } from "lucide-react";
import { requireContext, isStaff, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MAINTENANCE_STATUSES, MAINTENANCE_STATUS_LABELS, SYSTEM_CATEGORIES, SYSTEM_CATEGORY_LABELS } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Card, Input } from "@/components/ui/primitives";
import { EmptyState, PageHeader } from "@/components/shared";
import { FilterBar, FilterSelect, buildQuery } from "@/components/filter-bar";
import { MaintenanceTable, type MaintenanceRow } from "./maintenance-table";
import { maintenanceQuery, type MaintenanceFilters } from "./query";

export const metadata: Metadata = { title: "Manutenzioni" };
const LIMIT = 300;

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<MaintenanceFilters & { raggruppa?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const supabase = await createClient();

  const [{ data: rows, count }, { data: technicians }, { data: places }] = await Promise.all([
    maintenanceQuery(supabase, ctx.org.id, sp, { count: true }).order("due_date").limit(LIMIT),
    supabase.from("technicians").select("id, full_name").eq("organization_id", ctx.org.id).eq("active", true).order("full_name"),
    supabase.from("properties").select("municipality, area").eq("organization_id", ctx.org.id).limit(10000),
  ]);
  const municipalities = [...new Set((places ?? []).map((p) => p.municipality).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "it"));
  const areas = [...new Set((places ?? []).map((p) => p.area).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "it"));
  const geographic = can(ctx, "geographic");
  const groupBy = geographic && ["zona", "comune", "cap"].includes(sp.raggruppa ?? "") ? (sp.raggruppa as "zona" | "comune" | "cap") : undefined;

  const filterQs = buildQuery({ ...sp, raggruppa: undefined });
  const sep = filterQs ? "&" : "?";

  return (
    <>
      <PageHeader
        title="Manutenzioni"
        description={`${count ?? 0} scadenze${(count ?? 0) > LIMIT ? ` (mostrate le prime ${LIMIT}: affina i filtri)` : ""}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/manutenzioni${filterQs}${sep}format=xlsx`}><Download /> Excel</a>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/api/export/manutenzioni${filterQs}${sep}format=csv`}><Download /> CSV</a>
            </Button>
          </>
        }
      />
      <Card>
        <FilterBar action="/app/manutenzioni" q={sp.q} placeholder="Cliente, indirizzo, codice CIRCE…">
          <FilterSelect
            name="stato"
            value={sp.stato}
            placeholder="Aperte"
            options={[...MAINTENANCE_STATUSES.map((s) => ({ value: s, label: MAINTENANCE_STATUS_LABELS[s] })), { value: "tutte", label: "Tutte" }]}
            className="sm:w-36"
          />
          <FilterSelect
            name="periodo"
            value={sp.periodo}
            placeholder="Qualsiasi data"
            options={[
              { value: "mese", label: "Questo mese" },
              { value: "30", label: "Prossimi 30 giorni" },
              { value: "90", label: "Prossimi 90 giorni" },
            ]}
            className="sm:w-40"
          />
          <Input type="date" name="dal" defaultValue={sp.dal} aria-label="Dal" className="sm:w-36" />
          <Input type="date" name="al" defaultValue={sp.al} aria-label="Al" className="sm:w-36" />
          <FilterSelect name="tipo" value={sp.tipo} placeholder="Tutte le tipologie" options={SYSTEM_CATEGORIES.map((c) => ({ value: c, label: SYSTEM_CATEGORY_LABELS[c] }))} />
          <FilterSelect name="comune" value={sp.comune} placeholder="Tutti i comuni" options={municipalities.map((m) => ({ value: m, label: m }))} />
          <Input name="cap" defaultValue={sp.cap} placeholder="CAP" maxLength={5} inputMode="numeric" className="sm:w-20" aria-label="CAP" />
          {areas.length > 0 && <FilterSelect name="zona" value={sp.zona} placeholder="Tutte le zone" options={areas.map((a) => ({ value: a, label: a }))} />}
          <FilterSelect
            name="tecnico"
            value={sp.tecnico}
            placeholder="Tutti i tecnici"
            options={[{ value: "nessuno", label: "Non assegnate" }, ...(technicians ?? []).map((t) => ({ value: t.id, label: t.full_name }))]}
          />
          {geographic ? (
            <FilterSelect
              name="raggruppa"
              value={sp.raggruppa}
              placeholder="Nessun raggruppamento"
              options={[
                { value: "zona", label: "Raggruppa per zona" },
                { value: "comune", label: "Raggruppa per comune" },
                { value: "cap", label: "Raggruppa per CAP" },
              ]}
              className="sm:w-48"
            />
          ) : null}
        </FilterBar>
        {!geographic && (
          <p className="border-b px-3 py-2 text-xs text-muted-foreground">
            Il raggruppamento per zona geografica per ottimizzare gli spostamenti è disponibile nel piano Business.
          </p>
        )}
        {!rows || rows.length === 0 ? (
          <EmptyState icon={Wrench} title="Nessuna manutenzione corrisponde ai filtri" />
        ) : (
          <MaintenanceTable rows={rows as MaintenanceRow[]} technicians={technicians ?? []} groupBy={groupBy} canEdit={isStaff(ctx) && !!ctx.plan} />
        )}
      </Card>
    </>
  );
}
