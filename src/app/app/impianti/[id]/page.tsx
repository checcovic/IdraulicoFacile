import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, Gauge, Pencil, Plus, Send, Wrench } from "lucide-react";
import { requireContext, isAdmin, isStaff, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { customerDisplayName } from "@/lib/utils";
import { formatDate, formatEUR, romeToday } from "@/lib/format";
import { SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { resolveIntervalMonths } from "@/lib/maintenance";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Field, Input, NativeSelect, Table, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui/primitives";
import { DetailList, EmptyState, MaintenanceStatusBadge, PageHeader } from "@/components/shared";
import { ActionButton } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { CompleteMaintenanceDialog, EditMaintenanceDialog, ScheduleAppointmentDialog } from "@/components/maintenance-dialogs";
import { DocumentList, DocumentUploader } from "@/components/documents";
import { addGenerator, addInspection, completeInspection, setSystemArchived } from "../actions";
import { createMaintenance } from "../../manutenzioni/actions";
import { sendReminderNow } from "../../comunicazioni/actions";

export const metadata: Metadata = { title: "Scheda impianto" };

export default async function SystemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("systems")
    .select("*, customers(id, first_name, last_name, company_name, mobile, phone), properties(address, postal_code, municipality, province, area)")
    .eq("id", id)
    .eq("organization_id", ctx.org.id)
    .maybeSingle();
  if (!s) notFound();

  const [maint, inspections, generators, technicians, documents] = await Promise.all([
    supabase.from("maintenance_overview").select("*").eq("system_id", id).order("due_date", { ascending: false }),
    supabase.from("inspections").select("*").eq("system_id", id).order("due_date", { ascending: false, nullsFirst: false }),
    supabase.from("generators").select("*").eq("system_id", id).order("position"),
    supabase.from("technicians").select("id, full_name").eq("organization_id", ctx.org.id).eq("active", true).order("full_name"),
    can(ctx, "documents")
      ? supabase.from("documents").select("id, file_name, category, mime_type, size_bytes, created_at").eq("system_id", id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const customer = s.customers as unknown as { id: string; first_name: string | null; last_name: string | null; company_name: string | null; mobile: string | null; phone: string | null };
  const property = s.properties as unknown as { address: string; postal_code: string | null; municipality: string | null; province: string | null; area: string | null } | null;
  const records = maint.data ?? [];
  const open = records.find((r) => r.status === "programmata" || r.status === "da_contattare");
  const history = records.filter((r) => r !== open);
  const staff = isStaff(ctx);
  const techs = technicians.data ?? [];
  const interval = resolveIntervalMonths(s, ctx.settings);
  const lastPrice = history.find((r) => r.status === "completata" && r.price != null)?.price;
  const defaultPrice = lastPrice ?? ctx.settings.default_prices?.[s.category] ?? null;
  const address = property ? [property.address, property.municipality].filter(Boolean).join(", ") : null;
  const canComplete = open && (staff || (ctx.technicianId && open.technician_id === ctx.technicianId));

  return (
    <>
      <PageHeader
        title={`${SYSTEM_CATEGORY_LABELS[s.category as SystemCategory]}${s.manufacturer ? ` · ${s.manufacturer}` : ""}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/app/clienti/${customer.id}`} className="text-primary hover:underline">
              {customerDisplayName(customer)}
            </Link>
            {address && <span>· {address}</span>}
            {s.archived_at && <Badge>Dismesso</Badge>}
          </span>
        }
        actions={
          staff && (
            <>
              <ActionButton
                variant="outline"
                action={setSystemArchived.bind(null, id, !s.archived_at)}
                confirm={s.archived_at ? undefined : "Segnare l'impianto come dismesso? Le scadenze aperte verranno annullate."}
              >
                {s.archived_at ? <ArchiveRestore /> : <Archive />} {s.archived_at ? "Riattiva" : "Dismetti"}
              </ActionButton>
              <Button asChild>
                <Link href={`/app/impianti/${id}/modifica`}>
                  <Pencil /> Modifica
                </Link>
              </Button>
            </>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Manutenzione ordinaria</CardTitle>
                <CardDescription>
                  Periodicità: {interval} mesi{s.maintenance_interval_months ? "" : " (impostazione aziendale)"}
                  {s.interval_basis ? ` · ${s.interval_basis}` : ""}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {open ? (
                <div className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">Prossima scadenza</p>
                    <p className="mt-0.5 flex items-center gap-2 text-lg font-semibold tabular">
                      {formatDate(open.due_date)} <MaintenanceStatusBadge status={open.effective_status} />
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {open.technician_name ? `Tecnico: ${open.technician_name}` : "Nessun tecnico assegnato"}
                      {open.appointment_at ? ` · Appuntamento il ${formatDate(open.appointment_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {staff && can(ctx, "email_reminders") && (
                      <ActionButton
                        variant="outline"
                        size="sm"
                        action={sendReminderNow.bind(null, open.id)}
                        confirm="Inviare ora al cliente il promemoria di manutenzione via email?"
                      >
                        <Send /> Invia promemoria
                      </ActionButton>
                    )}
                    {staff && <EditMaintenanceDialog record={{ ...open, price: open.price, is_recurring: open.is_recurring }} technicians={techs} />}
                    {staff && !open.appointment_at && (
                      <ScheduleAppointmentDialog
                        customerId={customer.id}
                        systemId={id}
                        maintenanceRecordId={open.id}
                        address={address}
                        technicians={techs}
                        defaultTechnicianId={open.technician_id}
                        defaultDate={open.due_date}
                        durationMinutes={ctx.settings.default_appointment_minutes}
                      />
                    )}
                    {canComplete && (
                      <CompleteMaintenanceDialog
                        recordId={open.id}
                        defaultPrice={defaultPrice}
                        technicians={techs}
                        technicianId={open.technician_id}
                        allowPhotos={can(ctx, "documents")}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-muted-foreground">Nessuna scadenza aperta per questo impianto.</span>
                  {staff && !s.archived_at && (
                    <FormDialog trigger={<><Plus /> Crea scadenza</>} title="Nuova scadenza di manutenzione" action={createMaintenance.bind(null, id)}>
                      <Field label="Data di scadenza" htmlFor="due_date" required>
                        <Input id="due_date" name="due_date" type="date" defaultValue={romeToday()} required />
                      </Field>
                      <Field label="Tecnico" htmlFor="technician_id">
                        <NativeSelect id="technician_id" name="technician_id" defaultValue="">
                          <option value="">Non assegnato</option>
                          {techs.map((t) => (
                            <option key={t.id} value={t.id}>{t.full_name}</option>
                          ))}
                        </NativeSelect>
                      </Field>
                      <Field label="Note" htmlFor="m_notes">
                        <Textarea id="m_notes" name="notes" />
                      </Field>
                      <Checkbox name="is_recurring" defaultChecked label="Ricorrente" />
                    </FormDialog>
                  )}
                </div>
              )}

              <h4 className="mb-2 mt-6 text-[13px] font-medium text-muted-foreground">Storico interventi</h4>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nessun intervento registrato.</p>
              ) : (
                <Table>
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH>Scadenza</TH>
                      <TH>Eseguita</TH>
                      <TH>Stato</TH>
                      <TH className="hidden sm:table-cell">Tecnico</TH>
                      <TH className="text-right">Importo</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {history.map((r) => (
                      <TR key={r.id}>
                        <TD className="tabular">{formatDate(r.due_date)}</TD>
                        <TD className="tabular">{formatDate(r.completed_on)}</TD>
                        <TD><MaintenanceStatusBadge status={r.effective_status} /></TD>
                        <TD className="hidden sm:table-cell">{r.technician_name ?? "—"}</TD>
                        <TD className="tabular text-right">{formatEUR(r.price)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Controlli di efficienza energetica</CardTitle>
                <CardDescription>Separati dalla manutenzione ordinaria (es. rapporto di controllo, sezione 11.1.1 del libretto).</CardDescription>
              </div>
              {staff && (
                <FormDialog trigger={<><Gauge /> Registra controllo</>} title="Controllo di efficienza energetica" action={addInspection.bind(null, id)}>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Data esecuzione" htmlFor="performed_on" hint="Lascia vuoto per programmarlo.">
                      <Input id="performed_on" name="performed_on" type="date" />
                    </Field>
                    <Field label="Scadenza" htmlFor="i_due">
                      <Input id="i_due" name="due_date" type="date" />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Esito" htmlFor="result">
                      <Input id="result" name="result" placeholder="Es. Conforme" />
                    </Field>
                    <Field label="N. rapporto" htmlFor="report_code">
                      <Input id="report_code" name="report_code" />
                    </Field>
                  </div>
                  <Field label="Sezione libretto" htmlFor="section">
                    <Input id="section" name="section" placeholder="Es. 11.1.1" />
                  </Field>
                  <Field label="Note" htmlFor="i_notes">
                    <Textarea id="i_notes" name="notes" />
                  </Field>
                </FormDialog>
              )}
            </CardHeader>
            <CardContent>
              {(inspections.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Nessun controllo registrato.</p>
              ) : (
                <Table>
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH>Scadenza</TH>
                      <TH>Eseguito</TH>
                      <TH>Esito</TH>
                      <TH className="hidden sm:table-cell">Sezione</TH>
                      <TH></TH>
                    </TR>
                  </THead>
                  <TBody>
                    {(inspections.data ?? []).map((i) => (
                      <TR key={i.id}>
                        <TD className="tabular">{formatDate(i.due_date)}</TD>
                        <TD className="tabular">{formatDate(i.performed_on)}</TD>
                        <TD>{i.result ?? (i.status === "programmato" ? <Badge tone="blue">Programmato</Badge> : "—")}</TD>
                        <TD className="hidden sm:table-cell">{i.section ?? "—"}{i.source === "import" ? " · CIRCE" : ""}</TD>
                        <TD className="text-right">
                          {staff && i.status === "programmato" && (
                            <FormDialog trigger="Completa" triggerVariant="ghost" title="Completa controllo" action={completeInspection.bind(null, i.id)}>
                              <Field label="Data esecuzione" htmlFor={`po-${i.id}`} required>
                                <Input id={`po-${i.id}`} name="performed_on" type="date" defaultValue={romeToday()} required />
                              </Field>
                              <Field label="Esito" htmlFor={`res-${i.id}`}>
                                <Input id={`res-${i.id}`} name="result" />
                              </Field>
                              <Field label="N. rapporto" htmlFor={`rc-${i.id}`}>
                                <Input id={`rc-${i.id}`} name="report_code" />
                              </Field>
                            </FormDialog>
                          )}
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {can(ctx, "documents") && (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Documenti e fotografie</CardTitle>
                <DocumentUploader systemId={id} customerId={customer.id} defaultCategory="libretto_impianto" />
              </CardHeader>
              <DocumentList documents={documents.data ?? []} canDelete={isAdmin(ctx)} />
            </Card>
          )}
        </div>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader><CardTitle>Dati tecnici</CardTitle></CardHeader>
            <CardContent>
              <DetailList
                items={[
                  { label: "Marca", value: s.manufacturer },
                  { label: "Modello", value: s.model },
                  { label: "Matricola", value: s.serial_number },
                  { label: "Installazione", value: formatDate(s.installation_date) },
                  { label: "Potenza termica", value: s.thermal_power_kw != null ? `${String(s.thermal_power_kw).replace(".", ",")} kW` : null },
                  { label: "Combustibile", value: s.fuel_type },
                  { label: "Refrigerante", value: s.refrigerant_type ? `${s.refrigerant_type}${s.refrigerant_kg ? ` · ${String(s.refrigerant_kg).replace(".", ",")} kg` : ""}` : null },
                  { label: "Codice catasto", value: s.regional_code },
                  { label: "Codice CIRCE", value: s.circe_code && <span className="font-mono">{s.circe_code}</span> },
                  { label: "Garanzia fino al", value: formatDate(s.warranty_expires_on) },
                  { label: "Ultima manutenzione", value: formatDate(s.last_maintenance_date) },
                  { label: "Ultimo controllo efficienza", value: formatDate(s.last_efficiency_check) },
                ]}
              />
              {s.notes && <p className="mt-4 whitespace-pre-wrap border-t pt-4 text-sm">{s.notes}</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Generatori ({generators.data?.length ?? 0})</CardTitle>
              {staff && (
                <FormDialog trigger={<><Plus /> Aggiungi</>} title="Nuovo generatore" action={addGenerator.bind(null, id)}>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Tipologia" htmlFor="g_cat"><Input id="g_cat" name="category" /></Field>
                    <Field label="Combustibile" htmlFor="g_fuel"><Input id="g_fuel" name="fuel_type" /></Field>
                    <Field label="Marca" htmlFor="g_man"><Input id="g_man" name="manufacturer" /></Field>
                    <Field label="Modello" htmlFor="g_mod"><Input id="g_mod" name="model" /></Field>
                    <Field label="Matricola" htmlFor="g_sn"><Input id="g_sn" name="serial_number" /></Field>
                    <Field label="Potenza (kW)" htmlFor="g_kw"><Input id="g_kw" name="thermal_power_kw" inputMode="decimal" /></Field>
                    <Field label="Installazione" htmlFor="g_inst"><Input id="g_inst" name="installation_date" type="date" /></Field>
                  </div>
                </FormDialog>
              )}
            </CardHeader>
            <CardContent>
              {(generators.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Nessun generatore registrato separatamente.</p>
              ) : (
                <ul className="grid gap-2">
                  {(generators.data ?? []).map((g) => (
                    <li key={g.id} className="rounded-lg border p-3 text-sm">
                      <p className="font-medium">
                        #{g.position} {[g.manufacturer, g.model].filter(Boolean).join(" ") || "Generatore"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[g.category, g.fuel_type, g.thermal_power_kw != null ? `${g.thermal_power_kw} kW` : null, g.serial_number && `Matr. ${g.serial_number}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          {!open && history.length === 0 && (
            <Card>
              <EmptyState icon={Wrench} title="Nessuna manutenzione" className="py-8" />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
