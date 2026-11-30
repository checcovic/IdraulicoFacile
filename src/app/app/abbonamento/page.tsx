import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Check, CreditCard } from "lucide-react";
import { requireContext, isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isStripeConfigured } from "@/lib/stripe";
import { PLANS, trialDaysLeft, type PlanTier } from "@/lib/plans";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Abbonamento" };

const STATUS_LABEL: Record<string, string> = {
  trialing: "Prova gratuita",
  active: "Attivo",
  past_due: "Pagamento in ritardo",
  canceled: "Annullato",
  incomplete: "Incompleto",
  incomplete_expired: "Scaduto",
  unpaid: "Non pagato",
  paused: "In pausa",
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ periodo?: string; esito?: string; errore?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  if (!isAdmin(ctx)) redirect("/app");
  const supabase = await createClient();
  const [{ count: systems }, { count: users }] = await Promise.all([
    supabase.from("systems").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).is("archived_at", null),
    supabase.from("organization_members").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id),
  ]);
  const interval = sp.periodo === "anno" ? "year" : "month";
  const sub = ctx.subscription;
  const current = sub?.plan as PlanTier | undefined;
  const days = trialDaysLeft(sub);
  const stripeReady = isStripeConfigured();
  const limits = ctx.plan ? PLANS[ctx.plan] : null;

  return (
    <>
      <PageHeader title="Abbonamento" description="Piani, utilizzo e fatturazione." />
      {sp.esito === "ok" && (
        <div className="mb-4 rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
          Pagamento completato. L&apos;abbonamento sarà aggiornato entro pochi secondi.
        </div>
      )}
      {sp.errore && <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{sp.errore}</div>}
      {!stripeReady && (
        <div className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          I pagamenti online non sono ancora configurati su questa installazione (variabili Stripe mancanti). I pulsanti di acquisto sono disattivati.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Piano attuale</CardDescription>
            <CardTitle className="flex items-center gap-2 text-lg">
              {current ? PLANS[current].name : "—"}
              <Badge tone={ctx.plan ? (sub?.status === "past_due" ? "amber" : "green") : "red"}>{STATUS_LABEL[sub?.status ?? ""] ?? "Non attivo"}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {days !== null && <p>Prova gratuita: {days} giorni rimasti (fino al {formatDate(sub?.trial_ends_at ?? null)}).</p>}
            {sub?.current_period_end && <p>Prossimo rinnovo: {formatDate(sub.current_period_end)}{sub.cancel_at_period_end ? " (non verrà rinnovato)" : ""}</p>}
            {sub?.billing_interval && <p>Fatturazione {sub.billing_interval === "year" ? "annuale" : "mensile"}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Impianti attivi</CardDescription>
            <CardTitle className="text-lg tabular">
              {formatNumber(systems ?? 0)} <span className="text-sm font-normal text-muted-foreground">/ {limits ? formatNumber(limits.maxSystems) : "—"}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${limits ? Math.min(100, ((systems ?? 0) / limits.maxSystems) * 100) : 0}%` }} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Utenti</CardDescription>
            <CardTitle className="text-lg tabular">
              {users ?? 0} <span className="text-sm font-normal text-muted-foreground">/ {limits?.maxUsers ?? "—"}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {sub?.stripe_customer_id && stripeReady && (
              <form action="/api/stripe/portal" method="post">
                <Button variant="outline" size="sm" type="submit">
                  <CreditCard /> Gestisci pagamenti e fatture
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mb-4 mt-8 flex items-center justify-between">
        <h2 className="text-base font-semibold">Piani</h2>
        <div className="inline-flex rounded-md border p-0.5 text-[13px]">
          <Link href="/app/abbonamento" className={cn("rounded px-3 py-1", interval === "month" ? "bg-accent font-medium" : "text-muted-foreground")}>
            Mensile
          </Link>
          <Link href="/app/abbonamento?periodo=anno" className={cn("rounded px-3 py-1", interval === "year" ? "bg-accent font-medium" : "text-muted-foreground")}>
            Annuale <span className="text-xs text-primary">2 mesi inclusi</span>
          </Link>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {(Object.keys(PLANS) as PlanTier[]).map((tier) => {
          const p = PLANS[tier];
          const isCurrent = current === tier && (sub?.status === "active" || sub?.status === "past_due");
          const tooSmall = (systems ?? 0) > p.maxSystems || (users ?? 0) > p.maxUsers;
          return (
            <Card key={tier} className={cn(tier === "professional" && "border-primary/50 shadow-sm")}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {p.name} {tier === "professional" && <Badge tone="blue">Consigliato</Badge>}
                </CardTitle>
                <p className="mt-2">
                  <span className="text-3xl font-semibold tracking-tight">€{interval === "month" ? p.monthlyPrice : p.yearlyPrice}</span>
                  <span className="text-sm text-muted-foreground">/{interval === "month" ? "mese" : "anno"} + IVA</span>
                </p>
              </CardHeader>
              <CardContent>
                <ul className="mb-5 grid gap-2 text-sm">
                  {p.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" /> {h}
                    </li>
                  ))}
                </ul>
                <form action="/api/stripe/checkout" method="post">
                  <input type="hidden" name="plan" value={tier} />
                  <input type="hidden" name="interval" value={interval} />
                  <Button type="submit" className="w-full" variant={tier === "professional" ? "default" : "outline"} disabled={!stripeReady || isCurrent || tooSmall}>
                    {isCurrent ? "Piano attuale" : tooSmall ? "Supera i limiti del piano" : "Scegli " + p.name}
                  </Button>
                </form>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        I messaggi SMS e WhatsApp, quando attivati, sono addebitati separatamente in base al consumo. Prezzi IVA esclusa.
      </p>
    </>
  );
}
