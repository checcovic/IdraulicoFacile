import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, CalendarDays, Download, FileText, Flame, Mail, MapPin, Pencil, Plus, ShieldCheck, Trash2, UserX, Wrench } from "lucide-react";
import { requireContext, isAdmin, isStaff, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { customerDisplayName } from "@/lib/utils";
import { formatDate, formatDateTime, formatEUR } from "@/lib/format";
import { COMM_STATUS_LABELS, SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardHeader, CardTitle, Field, Input, NativeSelect, Table, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlays";
import { AppointmentStatusBadge, DetailList, EmptyState, MaintenanceStatusBadge, PageHeader } from "@/components/shared";
import { ActionButton } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { DocumentList, DocumentUploader } from "@/components/documents";
import { addProperty, deleteProperty, eraseCustomer, recordConsent, setCustomerArchived } from "../actions";

export const metadata: Metadata = { title: "Scheda cliente" };

const CONSENT_LABELS: Record<string, string> = {
  privacy_notice: "Informativa privacy",
  service_communications: "Comunicazioni di servizio",
  marketing: "Comunicazioni commerciali",
};

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!c) notFound();

  const [properties, systems, maintenance, appointments, documents, comms, consents] = await Promise.all([
    supabase.from("properties").select("*").eq("customer_id", id).order("created_at"),
    supabase
      .from("systems")
      .select("id, category, manufacturer, model, serial_number, circe_code, next_maintenance_date, archived_at, properties(address, municipality)")
      .eq("customer_id", id)
      .order("created_at"),
    supabase
      .from("maintenance_overview")
      .select("id, system_id, due_date, effective_status, completed_on, price, category, technician_name")
      .eq("customer_id", id)
      .order("due_date", { ascending: false })
      .limit(50),
    supabase
      .from("appointments")
      .select("id, title, starts_at, status, technicians(full_name)")
      .eq("customer_id", id)
      .order("starts_at", { ascending: false })
      .limit(30),
    can(ctx, "documents")
      ? supabase.from("documents").select("id, file_name, category, mime_type, size_bytes, created_at").eq("customer_id", id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    isStaff(ctx)
      ? supabase.from("communication_logs").select("id, channel, purpose, subject, status, created_at, error").eq("customer_id", id).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] }),
    supabase.from("consent_records").select("*").eq("customer_id", id).order("recorded_at", { ascending: false }),
  ]);

  const name = customerDisplayName(c);
  const staff = isStaff(ctx);
  const admin = isAdmin(ctx);
  const now = new Date().toISOString();
  const upcoming = (appointments.data ?? []).filter((a) => a.starts_at >= now && a.status !== "annullato");

  return (
    <>
      <PageHeader
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {c.municipality && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" /> {c.municipality}
                {c.province ? ` (${c.province})` : ""}
              </span>
            )}
            {c.archived_at && <Badge>Archiviato</Badge>}
            {c.service_comms_opt_out && <Badge tone="amber">No promemoria</Badge>}
            {c.marketing_consent && <Badge tone="green">Consenso marketing</Badge>}
          </span>
        }
        actions={
          staff && (
            <>
              <Button variant="outline" asChild>
                <Link href={`/app/clienti/${id}/modifica`}>
                  <Pencil /> Modifica
                </Link>
              </Button>
              <Button asChild>
                <Link href={`/app/impianti/nuovo?cliente=${id}`}>
                  <Plus /> Nuovo impianto
                </Link>
              </Button>
            </>
          )
        }
      />

      <Tabs defaultValue="dati">
        <TabsList>
          <TabsTrigger value="dati">Dati</TabsTrigger>
          <TabsTrigger value="impianti">Impianti ({systems.data?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="manutenzioni">Manutenzioni</TabsTrigger>
          <TabsTrigger value="appuntamenti">Appuntamenti ({upcoming.length})</TabsTrigger>
          <TabsTrigger value="documenti">Documenti</TabsTrigger>
          {staff && <TabsTrigger value="comunicazioni">Comunicazioni</TabsTrigger>}
          <TabsTrigger value="note">Note</TabsTrigger>
          {staff && <TabsTrigger value="privacy">Privacy</TabsTrigger>}
        </TabsList>

        <TabsContent value="dati" className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Dati anagrafici</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  { label: "Nome", value: c.first_name },
                  { label: "Cognome", value: c.last_name },
                  { label: "Ragione sociale", value: c.company_name },
                  { label: "Codice fiscale", value: c.tax_code && <span className="font-mono">{c.tax_code}</span> },
                  { label: "Partita IVA", value: c.vat_number },
                  { label: "Telefono", value: c.phone && <a href={`tel:${c.phone}`} className="text-primary">{c.phone}</a> },
                  { label: "Cellulare", value: c.mobile && <a href={`tel:${c.mobile}`} className="text-primary">{c.mobile}</a> },
                  { label: "Email", value: c.email && <a href={`mailto:${c.email}`} className="text-primary">{c.email}</a> },
                  { label: "PEC", value: c.pec },
                  { label: "Indirizzo", value: [c.address, [c.postal_code, c.municipality].filter(Boolean).join(" "), c.province].filter(Boolean).join(", ") },
                  {
                    label: "Canali preferiti",
                    value: [c.pref_email && "Email", c.pref_phone && "Telefono", c.pref_sms && "SMS", c.pref_whatsapp && "WhatsApp"].filter(Boolean).join(", "),
                  },
                  { label: "Cliente dal", value: formatDate(c.created_at) },
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Immobili</CardTitle>
              {staff && (
                <FormDialog trigger={<><Plus /> Aggiungi</>} title="Nuovo immobile" description="Indirizzo in cui si trovano uno o più impianti." action={addProperty.bind(null, id)}>
                  <Field label="Descrizione" htmlFor="p_label">
                    <Input id="p_label" name="label" placeholder="Es. Seconda casa, Negozio" />
                  </Field>
                  <Field label="Indirizzo" htmlFor="p_address" required>
                    <Input id="p_address" name="address" required />
                  </Field>
                  <div className="grid grid-cols-[100px_1fr_80px] gap-3">
                    <Field label="CAP" htmlFor="p_cap">
                      <Input id="p_cap" name="postal_code" maxLength={5} />
                    </Field>
                    <Field label="Comune" htmlFor="p_mun">
                      <Input id="p_mun" name="municipality" />
                    </Field>
                    <Field label="Prov." htmlFor="p_prov">
                      <Input id="p_prov" name="province" maxLength={2} className="uppercase" />
                    </Field>
                  </div>
                  <Field label="Zona" htmlFor="p_area" hint="Usata per raggruppare gli interventi (es. Treviso Sud).">
                    <Input id="p_area" name="area" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Latitudine" htmlFor="p_lat">
                      <Input id="p_lat" name="latitude" inputMode="decimal" />
                    </Field>
                    <Field label="Longitudine" htmlFor="p_lng">
                      <Input id="p_lng" name="longitude" inputMode="decimal" />
                    </Field>
                  </div>
                </FormDialog>
              )}
            </CardHeader>
            <CardContent>
              {(properties.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Nessun immobile registrato.</p>
              ) : (
                <ul className="grid gap-3">
                  {(properties.data ?? []).map((p) => (
                    <li key={p.id} className="flex items-start justify-between gap-2 rounded-lg border p-3">
                      <div className="min-w-0 text-sm">
                        <p className="font-medium">{p.label || "Immobile"}</p>
                        <p className="text-muted-foreground">
                          {p.address}
                          {p.municipality ? `, ${p.municipality}` : ""}
                          {p.area ? ` · ${p.area}` : ""}
                        </p>
                      </div>
                      {admin && (
                        <ActionButton
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Elimina immobile"
                          action={deleteProperty.bind(null, p.id)}
                          confirm="Eliminare questo immobile? Gli impianti collegati resteranno associati al cliente."
                        >
                          <Trash2 />
                        </ActionButton>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="impianti">
          <Card>
            {(systems.data ?? []).length === 0 ? (
              <EmptyState
                icon={Flame}
                title="Nessun impianto registrato"
                action={staff ? <Button asChild><Link href={`/app/impianti/nuovo?cliente=${id}`}>Aggiungi impianto</Link></Button> : undefined}
              />
            ) : (
              <Table>
                <THead>
                  <TR className="hover:bg-transparent">
                    <TH>Impianto</TH>
                    <TH className="hidden md:table-cell">Ubicazione</TH>
                    <TH className="hidden sm:table-cell">Codice CIRCE</TH>
                    <TH>Prossima manutenzione</TH>
                  </TR>
                </THead>
                <TBody>
                  {(systems.data ?? []).map((s) => {
                    const p = s.properties as unknown as { address: string; municipality: string | null } | null;
                    return (
                      <TR key={s.id}>
                        <TD>
                          <Link href={`/app/impianti/${s.id}`} className="font-medium hover:text-primary">
                            {SYSTEM_CATEGORY_LABELS[s.category as SystemCategory]}
                          </Link>
                          <p className="text-xs text-muted-foreground">{[s.manufacturer, s.model, s.serial_number].filter(Boolean).join(" · ")}</p>
                          {s.archived_at && <Badge className="mt-1">Dismesso</Badge>}
                        </TD>
                        <TD className="hidden text-muted-foreground md:table-cell">{p ? `${p.address}${p.municipality ? `, ${p.municipality}` : ""}` : "—"}</TD>
                        <TD className="hidden font-mono text-xs sm:table-cell">{s.circe_code ?? "—"}</TD>
                        <TD className="tabular">{formatDate(s.next_maintenance_date)}</TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="manutenzioni">
          <Card>
            {(maintenance.data ?? []).length === 0 ? (
              <EmptyState icon={Wrench} title="Nessuna manutenzione registrata" />
            ) : (
              <Table>
                <THead>
                  <TR className="hover:bg-transparent">
                    <TH>Scadenza</TH>
                    <TH>Impianto</TH>
                    <TH>Stato</TH>
                    <TH className="hidden sm:table-cell">Eseguita il</TH>
                    <TH className="hidden md:table-cell">Tecnico</TH>
                    <TH className="text-right">Importo</TH>
                  </TR>
                </THead>
                <TBody>
                  {(maintenance.data ?? []).map((m) => (
                    <TR key={m.id}>
                      <TD className="tabular">{formatDate(m.due_date)}</TD>
                      <TD>
                        <Link href={`/app/impianti/${m.system_id}`} className="hover:text-primary">
                          {SYSTEM_CATEGORY_LABELS[m.category as SystemCategory]}
                        </Link>
                      </TD>
                      <TD><MaintenanceStatusBadge status={m.effective_status} /></TD>
                      <TD className="tabular hidden sm:table-cell">{formatDate(m.completed_on)}</TD>
                      <TD className="hidden md:table-cell">{m.technician_name ?? "—"}</TD>
                      <TD className="tabular text-right">{formatEUR(m.price)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="appuntamenti">
          <Card>
            {(appointments.data ?? []).length === 0 ? (
              <EmptyState icon={CalendarDays} title="Nessun appuntamento" action={staff ? <Button asChild variant="outline"><Link href="/app/calendario">Apri il calendario</Link></Button> : undefined} />
            ) : (
              <ul className="divide-y">
                {(appointments.data ?? []).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <span className="w-36 tabular text-muted-foreground">{formatDateTime(a.starts_at)}</span>
                    <span className="flex-1">{a.title} · {(a.technicians as unknown as { full_name: string } | null)?.full_name ?? "Non assegnato"}</span>
                    <AppointmentStatusBadge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="documenti">
          {can(ctx, "documents") ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Documenti</CardTitle>
                <DocumentUploader customerId={id} systems={(systems.data ?? []).map((s) => ({ id: s.id, label: `${SYSTEM_CATEGORY_LABELS[s.category as SystemCategory]} ${s.manufacturer ?? ""}`.trim() }))} />
              </CardHeader>
              <DocumentList documents={documents.data ?? []} canDelete={admin} />
            </Card>
          ) : (
            <Card>
              <EmptyState icon={FileText} title="Archivio documenti non incluso nel piano" action={<Button asChild variant="outline"><Link href="/app/abbonamento">Vedi i piani</Link></Button>} />
            </Card>
          )}
        </TabsContent>

        {staff && (
          <TabsContent value="comunicazioni">
            <Card>
              {(comms.data ?? []).length === 0 ? (
                <EmptyState icon={Mail} title="Nessuna comunicazione inviata" />
              ) : (
                <Table>
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH>Data</TH>
                      <TH>Canale</TH>
                      <TH>Oggetto</TH>
                      <TH>Stato</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {(comms.data ?? []).map((l) => (
                      <TR key={l.id}>
                        <TD className="tabular whitespace-nowrap">{formatDateTime(l.created_at)}</TD>
                        <TD className="capitalize">{l.channel}{l.purpose === "marketing" ? " · marketing" : ""}</TD>
                        <TD className="max-w-xs truncate">{l.subject ?? "—"}</TD>
                        <TD>
                          <Badge tone={l.status === "sent" || l.status === "delivered" ? "green" : l.status === "failed" || l.status === "bounced" ? "red" : "neutral"} title={l.error ?? undefined}>
                            {COMM_STATUS_LABELS[l.status] ?? l.status}
                          </Badge>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
          </TabsContent>
        )}

        <TabsContent value="note" className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Note</CardTitle></CardHeader>
            <CardContent className="whitespace-pre-wrap text-sm">{c.notes || <span className="text-muted-foreground">Nessuna nota.</span>}</CardContent>
          </Card>
          {staff && (
            <Card>
              <CardHeader><CardTitle>Note interne</CardTitle></CardHeader>
              <CardContent className="whitespace-pre-wrap text-sm">{c.internal_notes || <span className="text-muted-foreground">Nessuna nota interna.</span>}</CardContent>
            </Card>
          )}
        </TabsContent>

        {staff && (
          <TabsContent value="privacy" className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Registro dei consensi</CardTitle>
                <FormDialog trigger={<><ShieldCheck /> Registra consenso</>} title="Registra consenso o revoca" action={recordConsent.bind(null, id)}>
                  <Field label="Tipo" htmlFor="consent_type">
                    <NativeSelect id="consent_type" name="consent_type">
                      <option value="privacy_notice">Informativa privacy consegnata</option>
                      <option value="service_communications">Comunicazioni di servizio (promemoria)</option>
                      <option value="marketing">Comunicazioni commerciali</option>
                    </NativeSelect>
                  </Field>
                  <Field label="Esito" htmlFor="granted">
                    <NativeSelect id="granted" name="granted">
                      <option value="true">Concesso</option>
                      <option value="false">Negato / revocato</option>
                    </NativeSelect>
                  </Field>
                  <Field label="Modalità di raccolta" htmlFor="channel">
                    <NativeSelect id="channel" name="channel">
                      <option value="paper">Modulo cartaceo</option>
                      <option value="email">Email</option>
                      <option value="phone">Telefono</option>
                      <option value="web">Sito web</option>
                      <option value="sms">SMS</option>
                      <option value="whatsapp">WhatsApp</option>
                    </NativeSelect>
                  </Field>
                  <Field label="Note" htmlFor="c_notes">
                    <Textarea id="c_notes" name="notes" maxLength={500} />
                  </Field>
                </FormDialog>
              </CardHeader>
              {(consents.data ?? []).length === 0 ? (
                <EmptyState icon={ShieldCheck} title="Nessun consenso registrato" className="py-8" />
              ) : (
                <Table>
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH>Data</TH>
                      <TH>Tipo</TH>
                      <TH>Esito</TH>
                      <TH className="hidden sm:table-cell">Modalità</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {(consents.data ?? []).map((r) => (
                      <TR key={r.id}>
                        <TD className="tabular whitespace-nowrap">{formatDateTime(r.recorded_at)}</TD>
                        <TD>{CONSENT_LABELS[r.consent_type] ?? r.consent_type}</TD>
                        <TD><Badge tone={r.granted ? "green" : "red"}>{r.granted ? "Concesso" : "Negato"}</Badge></TD>
                        <TD className="hidden text-muted-foreground sm:table-cell">{[r.channel, r.source].filter(Boolean).join(" · ")}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
            <Card>
              <CardHeader><CardTitle>Diritti dell&apos;interessato</CardTitle></CardHeader>
              <CardContent className="grid gap-2">
                <Button variant="outline" asChild className="justify-start">
                  <a href={`/api/export/cliente/${id}`}>
                    <Download /> Esporta tutti i dati (JSON)
                  </a>
                </Button>
                <ActionButton
                  variant="outline"
                  className="justify-start"
                  action={setCustomerArchived.bind(null, id, !c.archived_at)}
                >
                  {c.archived_at ? <ArchiveRestore /> : <Archive />}
                  {c.archived_at ? "Ripristina cliente" : "Archivia cliente"}
                </ActionButton>
                {admin && (
                  <>
                    <ActionButton
                      variant="outline"
                      className="justify-start"
                      action={eraseCustomer.bind(null, id, "anonymize")}
                      confirm="Anonimizzare il cliente? I dati personali, i documenti e i contenuti dei messaggi saranno rimossi; lo storico tecnico degli impianti resterà. L'operazione non è reversibile."
                    >
                      <UserX /> Anonimizza dati personali
                    </ActionButton>
                    <ActionButton
                      variant="destructive"
                      className="justify-start"
                      action={eraseCustomer.bind(null, id, "delete")}
                      redirectTo="/app/clienti"
                      confirm="Eliminare definitivamente il cliente con impianti, manutenzioni, appuntamenti e documenti? L'operazione non è reversibile."
                    >
                      <Trash2 /> Elimina definitivamente
                    </ActionButton>
                  </>
                )}
                <p className="mt-2 text-xs text-muted-foreground">
                  Verifica gli obblighi di conservazione applicabili (es. documentazione tecnica e fiscale) prima di eliminare i dati.
                </p>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}
