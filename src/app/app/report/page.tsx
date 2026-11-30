import Link from "next/link";
import type { Metadata } from "next";
import { Download, Lock } from "lucide-react";
import { requireContext, can, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatEUR, formatNumber, MONTHS_IT, romeToday, addDays } from "@/lib/format";
import { SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { EmptyState, PageHeader, StatCard, UpgradeNotice } from "@/components/shared";
import { SimpleBarChart, CompletedOverdueChart } from "@/components/charts";

export const metadata: Metadata = { title: "Report" };

interface Done {
  completed_on: string;
  due_date: string;
  price: number | null;
  category: string;
  technician_id: string | null;
  technician_name: string | null;
  customer_id: string;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ anno?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  if (!can(ctx, "reports")) return <UpgradeNotice feature="reports" />;
  if (!isStaff(ctx)) return <EmptyState icon={Lock} title="Sezione riservata all'ufficio" />;
  const supabase = await createClient();
  const currentYear = Number(romeToday().slice(0, 4));
  const year = Math.min(currentYear, Math.max(2000, Number(sp.anno) || currentYear));
  const advanced = can(ctx, "advanced_reports");
  const today = romeToday();

  const [{ data: done }, { data: prevDone }, { data: monthly }, { data: opportunities }, { data: overdue }] = await Promise.all([
    supabase
      .from("maintenance_overview")
      .select("completed_on, due_date, price, category, technician_id, technician_name, customer_id")
      .eq("organization_id", ctx.org.id)
      .eq("status", "completata")
      .gte("completed_on", `${year}-01-01`)
      .lte("completed_on", `${year}-12-31`)
      .limit(50000),
    supabase
      .from("maintenance_overview")
      .select("customer_id")
      .eq("organization_id", ctx.org.id)
      .eq("status", "completata")
      .gte("completed_on", `${year - 1}-01-01`)
      .lte("completed_on", `${year - 1}-12-31`)
      .limit(50000),
    supabase.rpc("monthly_activity", { p_org: ctx.org.id, p_months: 12 }),
    supabase
      .from("maintenance_overview")
      .select("due_date, category, price, system_id")
      .eq("organization_id", ctx.org.id)
      .in("status", ["programmata", "da_contattare"])
      .gte("due_date", today)
      .lte("due_date", addDays(today, 90))
      .limit(20000),
    supabase
      .from("maintenance_overview")
      .select("due_date, category, municipality")
      .eq("organization_id", ctx.org.id)
      .eq("effective_status", "scaduta")
      .limit(20000),
  ]);

  const rows = (done ?? []) as Done[];
  const revenue = rows.reduce((s, r) => s + Number(r.price ?? 0), 0);
  const byMonth = Array.from({ length: 12 }, (_, m) => {
    const mm = String(m + 1).padStart(2, "0");
    const list = rows.filter((r) => r.completed_on.slice(5, 7) === mm);
    return { label: MONTHS_IT[m], revenue: list.reduce((s, r) => s + Number(r.price ?? 0), 0), count: list.length };
  });
  const byCategory = Object.entries(
    rows.reduce<Record<string, { revenue: number; count: number }>>((acc, r) => {
      acc[r.category] ??= { revenue: 0, count: 0 };
      acc[r.category].revenue += Number(r.price ?? 0);
      acc[r.category].count++;
      return acc;
    }, {}),
  )
    .map(([k, v]) => ({ label: SYSTEM_CATEGORY_LABELS[k as SystemCategory] ?? k, ...v }))
    .sort((a, b) => b.revenue - a.revenue);
  const byTech = Object.values(
    rows.reduce<Record<string, { name: string; count: number; revenue: number; onTime: number }>>((acc, r) => {
      const k = r.technician_id ?? "none";
      acc[k] ??= { name: r.technician_name ?? "Non assegnato", count: 0, revenue: 0, onTime: 0 };
      acc[k].count++;
      acc[k].revenue += Number(r.price ?? 0);
      if (r.completed_on <= r.due_date) acc[k].onTime++;
      return acc;
    }, {}),
  ).sort((a, b) => b.count - a.count);

  const customersThisYear = new Set(rows.map((r) => r.customer_id));
  const customersPrev = new Set((prevDone ?? []).map((r) => r.customer_id));
  const retained = [...customersPrev].filter((c) => customersThisYear.has(c)).length;
  const retention = customersPrev.size ? (retained / customersPrev.size) * 100 : null;
  const onTimeRate = rows.length ? (rows.filter((r) => r.completed_on <= r.due_date).length / rows.length) * 100 : null;

  const oppRevenue = (opportunities ?? []).reduce((s, o) => s + Number(o.price ?? ctx.settings.default_prices?.[o.category] ?? 0), 0);
  const overdueByTown = Object.entries(
    (overdue ?? []).reduce<Record<string, number>>((acc, o) => {
      const k = o.municipality ?? "Non specificato";
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const monthlyChart = ((monthly ?? []) as { month: string; completed: number; overdue: number }[]).map((m) => ({
    label: MONTHS_IT[Number(m.month.slice(5, 7)) - 1],
    completed: m.completed,
    overdue: m.overdue,
  }));
  const pct = (v: number | null) => (v === null ? "—" : `${v.toFixed(1).replace(".", ",")}%`);

  return (
    <>
      <PageHeader
        title="Report"
        description="Tutti i valori sono calcolati dalle manutenzioni registrate."
        actions={
          <>
            <div className="inline-flex rounded-md border p-0.5 text-[13px]">
              {[currentYear - 2, currentYear - 1, currentYear].map((y) => (
                <Link key={y} href={`/app/report?anno=${y}`} className={cn("rounded px-3 py-1", y === year ? "bg-accent font-medium" : "text-muted-foreground")}>
                  {y}
                </Link>
              ))}
            </div>
            <Button variant="outline" asChild>
              <a href={`/api/export/report?anno=${year}&format=xlsx`}><Download /> Excel</a>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/api/export/report?anno=${year}&format=csv`}><Download /> CSV</a>
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label={`Ricavi ${year}`} value={formatEUR(revenue, { decimals: false })} />
        <StatCard label="Manutenzioni eseguite" value={formatNumber(rows.length)} />
        <StatCard label="Fidelizzazione clienti" value={pct(retention)} hint={retention === null ? "Nessun dato per l'anno precedente" : `${retained} di ${customersPrev.size} clienti dell'anno precedente`} />
        <StatCard label="Eseguite entro la scadenza" value={pct(onTimeRate)} />
        <StatCard label="Scadute da recuperare" value={formatNumber((overdue ?? []).length)} tone="danger" href="/app/manutenzioni?stato=scaduta" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ricavi mensili {year}</CardTitle>
            <CardDescription>Totale annuo: {formatEUR(revenue)}</CardDescription>
          </CardHeader>
          <CardContent>
            <SimpleBarChart data={byMonth} dataKey="revenue" name="Ricavi" currency />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Completate e scadute</CardTitle>
            <CardDescription>Ultimi 12 mesi, per mese di scadenza</CardDescription>
          </CardHeader>
          <CardContent>
            <CompletedOverdueChart data={monthlyChart} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Ricavi per tipologia di impianto</CardTitle></CardHeader>
          <CardContent>
            {byCategory.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Nessun dato</p> : <SimpleBarChart data={byCategory} dataKey="revenue" name="Ricavi" currency horizontal />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Opportunità nei prossimi 90 giorni</CardTitle>
            <CardDescription>Scadenze aperte valorizzate con l&apos;ultimo prezzo o il listino aziendale.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular">{formatEUR(oppRevenue, { decimals: false })}</p>
            <p className="mt-1 text-sm text-muted-foreground">{(opportunities ?? []).length} manutenzioni in scadenza</p>
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link href="/app/manutenzioni?periodo=90">Vedi l&apos;elenco</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Rendimento tecnici {year}</CardTitle>
        </CardHeader>
        {byTech.length === 0 ? (
          <EmptyState icon={Lock} title="Nessuna manutenzione completata" className="py-8" />
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Tecnico</TH>
                <TH className="text-right">Interventi</TH>
                <TH className="text-right">Entro la scadenza</TH>
                <TH className="text-right">Ricavi</TH>
                <TH className="text-right">Ricavo medio</TH>
              </TR>
            </THead>
            <TBody>
              {byTech.map((t) => (
                <TR key={t.name}>
                  <TD>{t.name}</TD>
                  <TD className="tabular text-right">{t.count}</TD>
                  <TD className="tabular text-right">{pct((t.onTime / t.count) * 100)}</TD>
                  <TD className="tabular text-right">{formatEUR(t.revenue)}</TD>
                  <TD className="tabular text-right">{formatEUR(t.revenue / t.count)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {advanced ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Manutenzioni scadute per comune</CardTitle>
            <CardDescription>Report avanzato: dove concentrare i richiami.</CardDescription>
          </CardHeader>
          <CardContent>
            {overdueByTown.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessuna manutenzione scaduta.</p>
            ) : (
              <SimpleBarChart data={overdueByTown.map(([label, n]) => ({ label, n }))} dataKey="n" name="Scadute" horizontal />
            )}
          </CardContent>
        </Card>
      ) : (
        <p className="mt-4 text-xs text-muted-foreground">I report avanzati (analisi geografica delle scadenze) sono inclusi nel piano Business.</p>
      )}
    </>
  );
}
