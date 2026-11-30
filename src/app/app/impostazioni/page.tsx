import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { requireContext, isAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { SYSTEM_CATEGORIES, SYSTEM_CATEGORY_LABELS } from "@/lib/domain";
import { appUrl } from "@/lib/utils";
import { channelStatus } from "@/lib/channels";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Field, Input, NativeSelect, Table, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlays";
import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { updateCompany, updateMaintenanceSettings, updatePreferences, updateProfile, updateReminderSettings, uploadLogo } from "./actions";

export const metadata: Metadata = { title: "Impostazioni" };

const DAYS: [string, string][] = [
  ["mon", "Lunedì"], ["tue", "Martedì"], ["wed", "Mercoledì"], ["thu", "Giovedì"], ["fri", "Venerdì"], ["sat", "Sabato"], ["sun", "Domenica"],
];

export default async function SettingsPage() {
  const ctx = await requireContext();
  if (!isAdmin(ctx)) redirect("/app");
  const supabase = await createClient();
  const [{ data: profile }, { data: audit }, logo] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, locale").eq("id", ctx.userId).maybeSingle(),
    supabase.from("audit_logs").select("id, created_at, action, table_name, actor_id, changes").eq("organization_id", ctx.org.id).order("created_at", { ascending: false }).limit(50),
    ctx.org.logo_path ? supabase.storage.from("documents").createSignedUrl(ctx.org.logo_path, 600) : Promise.resolve({ data: null }),
  ]);
  const o = ctx.org;
  const s = ctx.settings;
  const bookingUrl = appUrl(`/prenota/${o.slug}`);
  const channels = channelStatus();
  const business = can(ctx, "branding");

  return (
    <>
      <PageHeader title="Impostazioni" description={o.name} />
      <Tabs defaultValue="azienda">
        <TabsList>
          <TabsTrigger value="azienda">Azienda</TabsTrigger>
          <TabsTrigger value="manutenzioni">Manutenzioni</TabsTrigger>
          <TabsTrigger value="promemoria">Promemoria</TabsTrigger>
          <TabsTrigger value="privacy">Notifiche e privacy</TabsTrigger>
          <TabsTrigger value="profilo">Il mio profilo</TabsTrigger>
          <TabsTrigger value="registro">Registro attività</TabsTrigger>
        </TabsList>

        <TabsContent value="azienda" className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Dati aziendali</CardTitle></CardHeader>
            <CardContent>
              <ActionForm action={updateCompany} className="grid gap-4 sm:grid-cols-2">
                <Field label="Ragione sociale" htmlFor="name" className="sm:col-span-2" required><Input id="name" name="name" defaultValue={o.name} required /></Field>
                <Field label="Partita IVA" htmlFor="vat_number"><Input id="vat_number" name="vat_number" defaultValue={o.vat_number ?? ""} /></Field>
                <Field label="Codice fiscale" htmlFor="tax_code"><Input id="tax_code" name="tax_code" defaultValue={o.tax_code ?? ""} className="uppercase" /></Field>
                <Field label="Indirizzo" htmlFor="address" className="sm:col-span-2"><Input id="address" name="address" defaultValue={o.address ?? ""} /></Field>
                <div className="grid grid-cols-[100px_1fr_80px] gap-3 sm:col-span-2">
                  <Field label="CAP" htmlFor="postal_code"><Input id="postal_code" name="postal_code" defaultValue={o.postal_code ?? ""} maxLength={5} /></Field>
                  <Field label="Comune" htmlFor="municipality"><Input id="municipality" name="municipality" defaultValue={o.municipality ?? ""} /></Field>
                  <Field label="Prov." htmlFor="province"><Input id="province" name="province" defaultValue={o.province ?? ""} maxLength={2} className="uppercase" /></Field>
                </div>
                <Field label="Telefono" htmlFor="phone" hint="Usato nei promemoria come [TELEFONO]."><Input id="phone" name="phone" defaultValue={o.phone ?? ""} /></Field>
                <Field label="Email" htmlFor="email" hint="Indirizzo di risposta delle email ai clienti."><Input id="email" name="email" type="email" defaultValue={o.email ?? ""} /></Field>
                <Field label="PEC" htmlFor="pec"><Input id="pec" name="pec" type="email" defaultValue={o.pec ?? ""} /></Field>
                <Field label="Colore del marchio" htmlFor="brand_color" hint={business ? "Applicato all'interfaccia e alle email." : "Disponibile nel piano Business."}>
                  <Input id="brand_color" name="brand_color" type="color" defaultValue={o.brand_color ?? "#2563eb"} disabled={!business} className="h-9 p-1" />
                </Field>
                <div className="grid gap-3 sm:col-span-2">
                  <Checkbox name="booking_enabled" defaultChecked={o.booking_enabled} label="Pagina pubblica di prenotazione attiva" />
                  <Field label="Messaggio sulla pagina di prenotazione" htmlFor="booking_message">
                    <Textarea id="booking_message" name="booking_message" defaultValue={s.booking_message ?? ""} placeholder="Es. Ti richiameremo entro un giorno lavorativo per confermare l'orario." />
                  </Field>
                </div>
                <div className="sm:col-span-2"><SubmitButton>Salva</SubmitButton></div>
              </ActionForm>
            </CardContent>
          </Card>
          <div className="grid content-start gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Link di prenotazione</CardTitle>
                <CardDescription>Da condividere con i clienti e inserito nei promemoria come [LINK].</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2">
                <Input readOnly value={bookingUrl} className="font-mono text-xs" />
                <Button variant="outline" size="sm" asChild>
                  <a href={bookingUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> Apri la pagina</a>
                </Button>
                {!o.booking_enabled && <Badge tone="amber">Pagina disattivata</Badge>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Logo</CardTitle>
                <CardDescription>{business ? "PNG, JPG o WEBP, massimo 2 MB." : "La personalizzazione del marchio è inclusa nel piano Business."}</CardDescription>
              </CardHeader>
              <CardContent>
                {logo.data?.signedUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo.data.signedUrl} alt="Logo aziendale" className="mb-3 max-h-16 rounded border bg-white p-1" />
                )}
                <ActionForm action={uploadLogo} className="grid gap-2">
                  <Input type="file" name="logo" accept="image/png,image/jpeg,image/webp" disabled={!business} />
                  <SubmitButton variant="outline" size="sm" disabled={!business}>Carica logo</SubmitButton>
                </ActionForm>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="manutenzioni">
          <ActionForm action={updateMaintenanceSettings} className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Periodicità e listino</CardTitle>
                <CardDescription>
                  ServiceDue non presume che ogni impianto richieda una manutenzione annuale: imposta le periodicità secondo le istruzioni dei
                  costruttori e la normativa (anche regionale) applicabile. La periodicità indicata sul singolo impianto ha sempre la precedenza.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH>Tipologia</TH>
                      <TH>Periodicità (mesi)</TH>
                      <TH>Prezzo predefinito (€)</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {SYSTEM_CATEGORIES.map((c) => (
                      <TR key={c}>
                        <TD>{SYSTEM_CATEGORY_LABELS[c]}</TD>
                        <TD><Input name={`interval_${c}`} type="number" min={1} max={120} defaultValue={s.interval_by_category?.[c] ?? ""} placeholder={String(s.default_maintenance_interval_months)} className="h-8 w-24" /></TD>
                        <TD><Input name={`price_${c}`} inputMode="decimal" defaultValue={s.default_prices?.[c] ?? ""} className="h-8 w-28" /></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </CardContent>
            </Card>
            <div className="grid content-start gap-4">
              <Card>
                <CardHeader><CardTitle>Valori generali</CardTitle></CardHeader>
                <CardContent className="grid gap-4">
                  <Field label="Periodicità predefinita (mesi)" htmlFor="dmi" hint="Usata quando non è indicata né sull'impianto né per la tipologia.">
                    <Input id="dmi" name="default_maintenance_interval_months" type="number" min={1} max={120} defaultValue={s.default_maintenance_interval_months} />
                  </Field>
                  <Field label="&quot;In scadenza&quot; entro (giorni)" htmlFor="dsd">
                    <Input id="dsd" name="due_soon_days" type="number" min={1} max={180} defaultValue={s.due_soon_days} />
                  </Field>
                  <Field label="Durata appuntamento predefinita (min)" htmlFor="dam">
                    <Input id="dam" name="default_appointment_minutes" type="number" min={15} max={600} step={15} defaultValue={s.default_appointment_minutes} />
                  </Field>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Orari di lavoro</CardTitle></CardHeader>
                <CardContent className="grid gap-1.5">
                  {DAYS.map(([k, label]) => (
                    <div key={k} className="grid grid-cols-[110px_1fr_1fr] items-center gap-2 text-sm">
                      <Checkbox name={`wh_${k}_on`} defaultChecked={!!s.working_hours?.[k]} label={label} />
                      <Input name={`wh_${k}_from`} type="time" defaultValue={s.working_hours?.[k]?.[0] ?? "08:00"} className="h-8" aria-label={`${label} dalle`} />
                      <Input name={`wh_${k}_to`} type="time" defaultValue={s.working_hours?.[k]?.[1] ?? "17:00"} className="h-8" aria-label={`${label} alle`} />
                    </div>
                  ))}
                </CardContent>
              </Card>
              <SubmitButton>Salva impostazioni</SubmitButton>
            </div>
          </ActionForm>
        </TabsContent>

        <TabsContent value="promemoria" id="promemoria">
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle>Promemoria ai clienti</CardTitle>
              <CardDescription>
                I promemoria di manutenzione sono comunicazioni di servizio: non vengono inviati ai clienti che li hanno rifiutati. I modelli dei
                messaggi si modificano nella sezione Comunicazioni.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm action={updateReminderSettings} className="grid gap-4">
                <Checkbox
                  name="reminders_enabled"
                  defaultChecked={s.reminders_enabled}
                  disabled={!can(ctx, "automated_reminders")}
                  label={can(ctx, "automated_reminders") ? "Invia automaticamente i promemoria" : "Invio automatico disponibile dal piano Professional"}
                />
                <Field label="Calendario degli invii (giorni rispetto alla scadenza)" htmlFor="offsets" hint="Separati da virgola. Positivo = prima, 0 = il giorno stesso, negativo = dopo. Predefinito: 30, 7, 0, -15.">
                  <Input id="offsets" name="reminder_offsets" defaultValue={(s.reminder_offsets ?? []).join(", ")} />
                </Field>
                <div className="grid gap-2 rounded-lg border p-3">
                  <Checkbox name="email_enabled" defaultChecked={s.email_enabled} label={<>Email {channels.email ? <Badge tone="green">Configurata</Badge> : <Badge tone="red">Server email non configurato</Badge>}</>} />
                  <Checkbox name="whatsapp_enabled" disabled label={<>WhatsApp Business <Badge>Non disponibile: richiede configurazione</Badge></>} />
                  <Checkbox name="sms_enabled" disabled label={<>SMS <Badge>Non disponibile: richiede un fornitore</Badge></>} />
                </div>
                <SubmitButton className="w-fit">Salva</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="privacy">
          <ActionForm action={updatePreferences} className="grid max-w-3xl gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Notifiche</CardTitle><CardDescription>Cosa mostrare nel centro notifiche.</CardDescription></CardHeader>
              <CardContent className="grid gap-3">
                <Checkbox name="n_overdue" defaultChecked={s.notification_prefs?.overdue !== false} label="Manutenzioni scadute" />
                <Checkbox name="n_booking_requests" defaultChecked={s.notification_prefs?.booking_requests !== false} label="Richieste di prenotazione" />
                <Checkbox name="n_failed_messages" defaultChecked={s.notification_prefs?.failed_messages !== false} label="Messaggi non consegnati" />
                <Checkbox name="n_imports" defaultChecked={s.notification_prefs?.imports !== false} label="Importazioni CIRCE" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Conservazione dei dati</CardTitle>
                <CardDescription>Oltre questi periodi i dati vengono eliminati automaticamente (job settimanale).</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                <Field label="Registro comunicazioni (mesi)" htmlFor="rmc">
                  <Input id="rmc" name="retention_months_communications" type="number" min={1} max={120} defaultValue={s.retention_months_communications} />
                </Field>
                <Field label="Registro attività (mesi)" htmlFor="rma">
                  <Input id="rma" name="retention_months_audit" type="number" min={1} max={120} defaultValue={s.retention_months_audit} />
                </Field>
                <p className="text-xs text-muted-foreground">
                  Queste funzioni aiutano a gestire gli obblighi in materia di protezione dei dati, ma non garantiscono da sole la conformità al GDPR:
                  verifica le tue basi giuridiche e i tempi di conservazione con il tuo consulente privacy.
                </p>
              </CardContent>
            </Card>
            <SubmitButton className="w-fit">Salva preferenze</SubmitButton>
          </ActionForm>
        </TabsContent>

        <TabsContent value="profilo">
          <Card className="max-w-lg">
            <CardHeader><CardTitle>Il mio profilo</CardTitle><CardDescription>{ctx.email}</CardDescription></CardHeader>
            <CardContent>
              <ActionForm action={updateProfile} className="grid gap-4">
                <Field label="Nome e cognome" htmlFor="pf_name"><Input id="pf_name" name="full_name" defaultValue={profile?.full_name ?? ""} required /></Field>
                <Field label="Telefono" htmlFor="pf_phone"><Input id="pf_phone" name="phone" defaultValue={profile?.phone ?? ""} /></Field>
                <Field label="Lingua" htmlFor="pf_locale">
                  <NativeSelect id="pf_locale" name="locale" defaultValue={profile?.locale ?? "it"}>
                    <option value="it">Italiano</option>
                    <option value="en">English</option>
                  </NativeSelect>
                </Field>
                <SubmitButton className="w-fit">Salva</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="registro">
          <Card>
            <CardHeader><CardTitle>Registro attività</CardTitle><CardDescription>Ultime 50 modifiche ai dati, registrate automaticamente dal database.</CardDescription></CardHeader>
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH>Data</TH>
                  <TH>Operazione</TH>
                  <TH>Tabella</TH>
                  <TH className="hidden md:table-cell">Campi modificati</TH>
                </TR>
              </THead>
              <TBody>
                {(audit ?? []).map((a) => (
                  <TR key={a.id}>
                    <TD className="tabular whitespace-nowrap">{formatDateTime(a.created_at)}</TD>
                    <TD>{a.action === "insert" ? "Creazione" : a.action === "update" ? "Modifica" : "Eliminazione"}{a.actor_id ? "" : " (sistema)"}</TD>
                    <TD className="font-mono text-xs">{a.table_name}</TD>
                    <TD className="hidden max-w-md truncate text-xs text-muted-foreground md:table-cell">
                      {a.changes && typeof a.changes === "object" ? Object.keys(a.changes as object).join(", ") : "—"}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
