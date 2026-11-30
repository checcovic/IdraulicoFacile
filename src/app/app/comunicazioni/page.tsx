import Link from "next/link";
import type { Metadata } from "next";
import { Download, Mail, MessageCircle, Play, Plus, RotateCcw, Smartphone } from "lucide-react";
import { requireContext, can, isAdmin, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { channelStatus } from "@/lib/channels";
import { formatDateTime, formatEUR } from "@/lib/format";
import { COMM_STATUS_LABELS } from "@/lib/domain";
import { customerDisplayName, escapeIlike } from "@/lib/utils";
import { templateKeyForOffset } from "@/lib/reminders/templates";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Table, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui/primitives";
import { EmptyState, PageHeader, Pagination } from "@/components/shared";
import { ActionButton } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { FilterBar, FilterSelect, buildQuery } from "@/components/filter-bar";
import { TemplateEditor } from "./template-editor";
import { createTemplateForOffset, retryFailedReminders, runRemindersNow } from "./actions";

export const metadata: Metadata = { title: "Comunicazioni" };
const PAGE_SIZE = 30;

function offsetLabel(o: number) {
  if (o > 0) return `${o} giorni prima`;
  if (o === 0) return "il giorno della scadenza";
  return `${Math.abs(o)} giorni dopo`;
}

export default async function CommunicationsPage({ searchParams }: { searchParams: Promise<{ stato?: string; page?: string; q?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  if (!isStaff(ctx)) return <EmptyState icon={Mail} title="Sezione riservata all'ufficio" />;
  const supabase = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

  let logsQ = supabase
    .from("communication_logs")
    .select("id, created_at, channel, purpose, recipient, subject, status, error, cost_cents, customer_id, customers(first_name, last_name, company_name)", { count: "exact" })
    .eq("organization_id", ctx.org.id);
  if (sp.stato) logsQ = logsQ.eq("status", sp.stato);
  const term = escapeIlike(sp.q ?? "");
  if (term) logsQ = logsQ.or(`recipient.ilike.%${term}%,subject.ilike.%${term}%`);
  const [{ data: logs, count }, { data: templates }, { data: monthLogs }] = await Promise.all([
    logsQ.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.from("communication_templates").select("*").eq("organization_id", ctx.org.id).order("key"),
    supabase.from("communication_logs").select("status, cost_cents, channel").eq("organization_id", ctx.org.id).gte("created_at", monthStart).limit(20000),
  ]);

  const channels = channelStatus();
  const admin = isAdmin(ctx);
  const automated = can(ctx, "automated_reminders");
  const offsets = ctx.settings.reminder_offsets ?? [];
  const missing = offsets.filter((o) => !(templates ?? []).some((t) => t.key === templateKeyForOffset(o)));
  const month = {
    sent: (monthLogs ?? []).filter((l) => l.status === "sent" || l.status === "delivered").length,
    failed: (monthLogs ?? []).filter((l) => l.status === "failed" || l.status === "bounced").length,
    skipped: (monthLogs ?? []).filter((l) => l.status === "skipped").length,
    cost: (monthLogs ?? []).reduce((s, l) => s + (l.cost_cents ?? 0), 0) / 100,
  };

  return (
    <>
      <PageHeader
        title="Comunicazioni"
        description="Promemoria di manutenzione, modelli dei messaggi e registro degli invii."
        actions={
          <>
            <Button variant="outline" asChild>
              <a href="/api/export/comunicazioni?format=xlsx"><Download /> Esporta registro</a>
            </Button>
            {admin && automated && (
              <>
                <ActionButton variant="outline" action={retryFailedReminders}>
                  <RotateCcw /> Ritenta non riusciti
                </ActionButton>
                <ActionButton action={runRemindersNow} confirm="Elaborare adesso i promemoria in scadenza oggi?">
                  <Play /> Elabora ora
                </ActionButton>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Promemoria automatici</CardTitle>
            <CardDescription>
              {!automated
                ? "Il piano Starter consente l'invio manuale dei promemoria dalla scheda impianto. L'invio automatico è incluso dal piano Professional."
                : ctx.settings.reminders_enabled
                  ? "Attivi: ogni mattina vengono inviati i promemoria previsti."
                  : "Disattivati. Attivali dalle impostazioni."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p className="text-muted-foreground">Calendario degli invii:</p>
            <ul className="grid gap-1">
              {offsets.map((o) => (
                <li key={o} className="flex items-center justify-between">
                  <span>{offsetLabel(o)}</span>
                  {missing.includes(o) ? <Badge tone="amber">Modello mancante</Badge> : <Badge tone="green">Modello pronto</Badge>}
                </li>
              ))}
            </ul>
            {admin && (
              <Link href="/app/impostazioni#promemoria" className="mt-2 text-[13px] text-primary hover:underline">
                Modifica calendario e attivazione
              </Link>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Canali</CardTitle>
            <CardDescription>I costi dei messaggi sono tracciati separatamente e non sono inclusi nell&apos;abbonamento.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div className="flex items-center gap-2">
              <Mail className="size-4 text-muted-foreground" /> Email
              {channels.email ? <Badge tone="green" className="ml-auto">Configurata</Badge> : <Badge tone="red" className="ml-auto">Non configurata</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <MessageCircle className="size-4 text-muted-foreground" /> WhatsApp Business
              <Badge className="ml-auto">Non disponibile</Badge>
            </div>
            <div className="flex items-center gap-2">
              <Smartphone className="size-4 text-muted-foreground" /> SMS
              <Badge className="ml-auto">Non disponibile</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              WhatsApp e SMS restano disattivati finché non viene configurato un fornitore (vedi documentazione di installazione).
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Questo mese</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <div><p className="text-muted-foreground">Inviati</p><p className="text-xl font-semibold tabular">{month.sent}</p></div>
            <div><p className="text-muted-foreground">Non riusciti</p><p className="text-xl font-semibold tabular">{month.failed}</p></div>
            <div><p className="text-muted-foreground">Non inviati</p><p className="text-xl font-semibold tabular">{month.skipped}</p></div>
            <div><p className="text-muted-foreground">Costo messaggi</p><p className="text-xl font-semibold tabular">{formatEUR(month.cost)}</p></div>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Modelli dei messaggi</CardTitle>
            <CardDescription>Variabili disponibili: [NOME], [AZIENDA], [IMPIANTO], [DATA], [TELEFONO], [LINK].</CardDescription>
          </div>
          {admin && missing.length > 0 && (
            <FormDialog trigger={<><Plus /> Nuovo modello</>} title="Nuovo modello di promemoria" action={createTemplateForOffset} wide>
              <Field label="Giorni rispetto alla scadenza" htmlFor="offset" hint="Positivo = prima, 0 = il giorno stesso, negativo = dopo.">
                <Input id="offset" name="offset" type="number" defaultValue={missing[0]} min={-90} max={180} required />
              </Field>
              <Field label="Nome" htmlFor="n_name"><Input id="n_name" name="name" required /></Field>
              <Field label="Oggetto" htmlFor="n_subject"><Input id="n_subject" name="subject" required /></Field>
              <Field label="Testo" htmlFor="n_body"><Textarea id="n_body" name="body" rows={6} required /></Field>
            </FormDialog>
          )}
        </CardHeader>
        <ul className="divide-y border-t">
          {(templates ?? []).map((t) => (
            <li key={t.id} className="flex items-start gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {t.name}
                  {!t.active && <Badge>Disattivato</Badge>}
                  <Badge tone="blue">{t.purpose === "marketing" ? "Marketing" : "Servizio"}</Badge>
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.subject}</p>
              </div>
              {admin && <TemplateEditor template={t} />}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Registro comunicazioni</CardTitle>
        </CardHeader>
        <FilterBar action="/app/comunicazioni" q={sp.q} placeholder="Destinatario o oggetto…">
          <FilterSelect
            name="stato"
            value={sp.stato}
            placeholder="Tutti gli stati"
            options={Object.entries(COMM_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
          />
        </FilterBar>
        {(logs ?? []).length === 0 ? (
          <EmptyState icon={Mail} title="Nessuna comunicazione registrata" />
        ) : (
          <>
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH>Data</TH>
                  <TH>Cliente</TH>
                  <TH className="hidden md:table-cell">Destinatario</TH>
                  <TH className="hidden lg:table-cell">Oggetto</TH>
                  <TH>Stato</TH>
                </TR>
              </THead>
              <TBody>
                {(logs ?? []).map((l) => (
                  <TR key={l.id}>
                    <TD className="tabular whitespace-nowrap">{formatDateTime(l.created_at)}</TD>
                    <TD>
                      {l.customer_id ? (
                        <Link href={`/app/clienti/${l.customer_id}`} className="hover:text-primary">
                          {customerDisplayName((l.customers ?? {}) as Parameters<typeof customerDisplayName>[0])}
                        </Link>
                      ) : "—"}
                    </TD>
                    <TD className="hidden text-muted-foreground md:table-cell">{l.recipient}</TD>
                    <TD className="hidden max-w-xs truncate lg:table-cell">{l.subject}</TD>
                    <TD>
                      <Badge tone={l.status === "sent" || l.status === "delivered" ? "green" : l.status === "failed" || l.status === "bounced" ? "red" : "neutral"}>
                        {COMM_STATUS_LABELS[l.status] ?? l.status}
                      </Badge>
                      {l.error && <p className="mt-0.5 max-w-xs truncate text-xs text-muted-foreground" title={l.error}>{l.error}</p>}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(p) => `/app/comunicazioni${buildQuery({ stato: sp.stato, page: p })}`} />
          </>
        )}
      </Card>
    </>
  );
}
