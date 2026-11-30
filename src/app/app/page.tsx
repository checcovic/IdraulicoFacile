import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import {
  AlertTriangle, CalendarClock, CalendarDays, CheckCircle2, Euro, Flame, Percent, Repeat, Users, Wrench,
} from "lucide-react";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { formatDate, formatDateTime, formatEUR, formatNumber, MONTHS_IT } from "@/lib/format";
import { SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { AppointmentStatusBadge, EmptyState, MaintenanceStatusBadge, PageHeader, StatCard } from "@/components/shared";
import { ActivityChart, CategoryPie, CompletedOverdueChart, RevenueChart } from "@/components/charts";

export const metadata: Metadata = { title: "Dashboard" };

interface Stats {
  customers: number;
  systems: number;
  due_this_month: number;
  overdue: number;
  upcoming_appointments: number;
  completed_this_year: number;
  revenue_this_year: number;
  estimated_revenue_12m: number;
  retention_rate: number | null;
  completion_rate: number | null;
}

export default async function DashboardPage() {
  const ctx = await requireContext();
  if (ctx.role === "technician") redirect("/app/tecnico");
  const t = await getT();
  const supabase = await createClient();
  const orgId = ctx.org.id;

  const [statsRes, monthlyRes, categoriesRes, apptsRes, urgentRes] = await Promise.all([
    supabase.rpc("dashboard_stats", { p_org: orgId }),
    supabase.rpc("monthly_activity", { p_org: orgId, p_months: 12 }),
    supabase.from("systems").select("category").eq("organization_id", orgId).is("archived_at", null).limit(10000),
    supabase
      .from("appointments")
      .select("id, title, starts_at, status, address, requester_name, customers(first_name, last_name, company_name), technicians(full_name)")
      .eq("organization_id", orgId)
      .in("status", ["confermato", "richiesto", "in_corso"])
      .gte("starts_at", new Date().toISOString())
      .order("starts_at")
      .limit(6),
    supabase
      .from("maintenance_overview")
      .select("id, system_id, due_date, effective_status, customer_name, municipality, category")
      .eq("organization_id", orgId)
      .in("effective_status", ["scaduta", "in_scadenza", "da_contattare"])
      .order("due_date")
      .limit(8),
  ]);

  const stats = (statsRes.data ?? {}) as Partial<Stats>;
  const monthly = ((monthlyRes.data ?? []) as { month: string; completed: number; revenue: number; overdue: number; due: number }[]).map((m) => ({
    label: MONTHS_IT[Number(m.month.slice(5, 7)) - 1] + " " + m.month.slice(2, 4),
    completed: m.completed,
    due: m.due,
    overdue: m.overdue,
    revenue: Number(m.revenue),
  }));
  const catCounts = new Map<string, number>();
  for (const s of categoriesRes.data ?? []) catCounts.set(s.category, (catCounts.get(s.category) ?? 0) + 1);
  const categories = [...catCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ name: SYSTEM_CATEGORY_LABELS[k as SystemCategory] ?? k, value: v }));

  const isEmpty = (stats.customers ?? 0) === 0;

  return (
    <>
      <PageHeader
        title={t("dash.title")}
        description={t("dash.subtitle")}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/app/manutenzioni">Manutenzioni</Link>
            </Button>
            <Button asChild>
              <Link href="/app/clienti/nuovo">Nuovo cliente</Link>
            </Button>
          </>
        }
      />

      {isEmpty && (
        <Card className="mb-6">
          <EmptyState
            icon={Users}
            title="Inizia popolando il tuo archivio"
            description="Aggiungi il primo cliente e il suo impianto, oppure importa gli impianti dal catasto regionale CIRCE."
            action={
              <div className="flex gap-2">
                <Button asChild>
                  <Link href="/app/clienti/nuovo">Aggiungi cliente</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/app/importazione">Importa XML CIRCE</Link>
                </Button>
              </div>
            }
          />
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label={t("dash.customers")} value={formatNumber(stats.customers ?? 0)} icon={Users} href="/app/clienti" />
        <StatCard label={t("dash.systems")} value={formatNumber(stats.systems ?? 0)} icon={Flame} href="/app/impianti" />
        <StatCard label={t("dash.dueMonth")} value={formatNumber(stats.due_this_month ?? 0)} icon={CalendarClock} tone="warning" href="/app/manutenzioni?periodo=mese" />
        <StatCard label={t("dash.overdue")} value={formatNumber(stats.overdue ?? 0)} icon={AlertTriangle} tone="danger" href="/app/manutenzioni?stato=scaduta" />
        <StatCard label={t("dash.upcoming")} value={formatNumber(stats.upcoming_appointments ?? 0)} icon={CalendarDays} href="/app/calendario" />
        <StatCard label={t("dash.completed")} value={formatNumber(stats.completed_this_year ?? 0)} icon={CheckCircle2} hint={`Ricavi: ${formatEUR(stats.revenue_this_year ?? 0, { decimals: false })}`} />
        <StatCard label={t("dash.estimated")} value={formatEUR(stats.estimated_revenue_12m ?? 0, { decimals: false })} icon={Euro} hint="Scadenze aperte × ultimo prezzo o listino" />
        <StatCard
          label={t("dash.retention")}
          value={stats.retention_rate == null ? "—" : `${String(stats.retention_rate).replace(".", ",")}%`}
          icon={Repeat}
          hint={stats.retention_rate == null ? t("common.notEnoughData") : "Clienti serviti di nuovo negli ultimi 12 mesi"}
        />
        <StatCard
          label={t("dash.completion")}
          value={stats.completion_rate == null ? "—" : `${String(stats.completion_rate).replace(".", ",")}%`}
          icon={Percent}
          hint={stats.completion_rate == null ? t("common.notEnoughData") : "Scadenze degli ultimi 12 mesi completate"}
        />
        <StatCard label="Ricavi anno in corso" value={formatEUR(stats.revenue_this_year ?? 0, { decimals: false })} icon={Wrench} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("dash.activity")}</CardTitle>
            <CardDescription>Ultimi 12 mesi</CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityChart data={monthly} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("dash.revenue")}</CardTitle>
            <CardDescription>Manutenzioni completate con prezzo registrato</CardDescription>
          </CardHeader>
          <CardContent>
            <RevenueChart data={monthly} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("dash.types")}</CardTitle>
          </CardHeader>
          <CardContent>
            <CategoryPie data={categories} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("dash.completedVsOverdue")}</CardTitle>
            <CardDescription>Per mese di scadenza</CardDescription>
          </CardHeader>
          <CardContent>
            <CompletedOverdueChart data={monthly} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{t("dash.nextAppointments")}</CardTitle>
            <Link href="/app/calendario" className="text-[13px] text-primary hover:underline">Calendario</Link>
          </CardHeader>
          <CardContent className="p-0">
            {(apptsRes.data ?? []).length === 0 ? (
              <EmptyState icon={CalendarDays} title="Nessun appuntamento in programma" className="py-10" />
            ) : (
              <ul className="divide-y">
                {(apptsRes.data ?? []).map((a) => {
                  const c = a.customers as unknown as { first_name: string | null; last_name: string | null; company_name: string | null } | null;
                  const tech = a.technicians as unknown as { full_name: string } | null;
                  const who = c ? c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" ") : a.requester_name;
                  return (
                    <li key={a.id} className="flex items-center gap-3 px-5 py-3">
                      <div className="w-24 shrink-0 text-[13px] tabular text-muted-foreground">{formatDateTime(a.starts_at)}</div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{who || a.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{[tech?.full_name ?? "Non assegnato", a.address].filter(Boolean).join(" · ")}</p>
                      </div>
                      <AppointmentStatusBadge status={a.status} />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{t("dash.urgent")}</CardTitle>
            <Link href="/app/manutenzioni?stato=scaduta" className="text-[13px] text-primary hover:underline">Tutte</Link>
          </CardHeader>
          <CardContent className="p-0">
            {(urgentRes.data ?? []).length === 0 ? (
              <EmptyState icon={CheckCircle2} title="Nessuna scadenza urgente" className="py-10" />
            ) : (
              <ul className="divide-y">
                {(urgentRes.data ?? []).map((m) => (
                  <li key={m.id}>
                    <Link href={`/app/impianti/${m.system_id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/40">
                      <div className="w-24 shrink-0 text-[13px] tabular text-muted-foreground">{formatDate(m.due_date)}</div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{m.customer_name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[SYSTEM_CATEGORY_LABELS[m.category as SystemCategory], m.municipality].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <MaintenanceStatusBadge status={m.effective_status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
