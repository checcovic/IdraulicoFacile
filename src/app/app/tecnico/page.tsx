import Link from "next/link";
import type { Metadata } from "next";
import { CalendarCheck2, Flame, MapPin, Navigation, Phone, PlayCircle } from "lucide-react";
import { requireContext, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, romeDateString, romeLocalToUtc, romeTimeString, romeToday, addDays, WEEKDAYS_IT } from "@/lib/format";
import { SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { customerDisplayName } from "@/lib/utils";
import { Card } from "@/components/ui/primitives";
import { AppointmentStatusBadge, EmptyState, PageHeader } from "@/components/shared";
import { ActionButton } from "@/components/action-form";
import { CompleteMaintenanceDialog } from "@/components/maintenance-dialogs";
import { setAppointmentStatus } from "../calendario/actions";

export const metadata: Metadata = { title: "La mia giornata" };

export default async function TechnicianDayPage() {
  const ctx = await requireContext();
  if (!ctx.technicianId) {
    return (
      <Card className="mx-auto mt-10 max-w-md">
        <EmptyState
          icon={CalendarCheck2}
          title="Il tuo utente non è collegato a un tecnico"
          description="Chiedi al titolare di invitarti con il ruolo Tecnico o di collegare il tuo account a una scheda tecnico."
        />
      </Card>
    );
  }
  const supabase = await createClient();
  const today = romeToday();
  const from = romeLocalToUtc(today, "00:00").toISOString();
  const to = romeLocalToUtc(addDays(today, 7), "00:00").toISOString();
  const { data: appts } = await supabase
    .from("appointments")
    .select(
      "id, title, starts_at, ends_at, status, address, notes, maintenance_record_id, system_id, customers(id, first_name, last_name, company_name, mobile, phone, notes), systems(id, category, manufacturer, model, serial_number)",
    )
    .eq("organization_id", ctx.org.id)
    .eq("technician_id", ctx.technicianId)
    .gte("starts_at", from)
    .lt("starts_at", to)
    .in("status", ["confermato", "in_corso", "completato"])
    .order("starts_at");

  const recordIds = (appts ?? []).map((a) => a.maintenance_record_id).filter(Boolean) as string[];
  const { data: records } = recordIds.length
    ? await supabase.from("maintenance_records").select("id, status, price").in("id", recordIds)
    : { data: [] as { id: string; status: string; price: number | null }[] };
  const recordStatus = new Map((records ?? []).map((r) => [r.id, r]));

  const byDay = new Map<string, typeof appts>();
  for (const a of appts ?? []) {
    const d = romeDateString(new Date(a.starts_at));
    byDay.set(d, [...(byDay.get(d) ?? []), a]);
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="La mia giornata" description={`Appuntamenti assegnati a te nei prossimi 7 giorni`} />
      {(appts ?? []).length === 0 ? (
        <Card>
          <EmptyState icon={CalendarCheck2} title="Nessun appuntamento in programma" />
        </Card>
      ) : (
        [...byDay.entries()].map(([day, list]) => (
          <section key={day} className="mb-6">
            <h2 className="mb-2 text-[13px] font-semibold text-muted-foreground">
              {day === today ? "Oggi" : `${WEEKDAYS_IT[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7]} ${formatDate(day)}`}
            </h2>
            <div className="grid gap-3">
              {(list ?? []).map((a) => {
                const c = a.customers as unknown as { id: string; first_name: string | null; last_name: string | null; company_name: string | null; mobile: string | null; phone: string | null; notes: string | null } | null;
                const s = a.systems as unknown as { id: string; category: string; manufacturer: string | null; model: string | null; serial_number: string | null } | null;
                const rec = a.maintenance_record_id ? recordStatus.get(a.maintenance_record_id) : undefined;
                const phone = c?.mobile || c?.phone;
                return (
                  <Card key={a.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-semibold tabular">
                          {romeTimeString(new Date(a.starts_at))}–{romeTimeString(new Date(a.ends_at))}
                        </p>
                        <p className="font-medium">{c ? customerDisplayName(c) : a.title}</p>
                      </div>
                      <AppointmentStatusBadge status={a.status} />
                    </div>
                    {s && (
                      <Link href={`/app/impianti/${s.id}`} className="mt-2 flex items-center gap-2 text-sm text-muted-foreground hover:text-primary">
                        <Flame className="size-4" />
                        {SYSTEM_CATEGORY_LABELS[s.category as SystemCategory]} {[s.manufacturer, s.model].filter(Boolean).join(" ")}
                        {s.serial_number ? ` · ${s.serial_number}` : ""}
                      </Link>
                    )}
                    {a.address && (
                      <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                        <MapPin className="size-4" /> {a.address}
                      </p>
                    )}
                    {(a.notes || c?.notes) && <p className="mt-2 whitespace-pre-wrap rounded-md bg-muted/60 p-2.5 text-sm">{[a.notes, c?.notes].filter(Boolean).join("\n")}</p>}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {phone && (
                        <a href={`tel:${phone}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-md border text-sm font-medium">
                          <Phone className="size-4" /> Chiama
                        </a>
                      )}
                      {a.address && (
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.address)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-11 items-center justify-center gap-2 rounded-md border text-sm font-medium"
                        >
                          <Navigation className="size-4" /> Naviga
                        </a>
                      )}
                      {a.status === "confermato" && (
                        <ActionButton variant="outline" className="h-11" action={setAppointmentStatus.bind(null, a.id, "in_corso")}>
                          <PlayCircle /> Inizia
                        </ActionButton>
                      )}
                      {rec && (rec.status === "programmata" || rec.status === "da_contattare") ? (
                        <div className="col-span-2 [&_button]:h-11 [&_button]:w-full">
                          <CompleteMaintenanceDialog
                            recordId={rec.id}
                            defaultPrice={rec.price ?? (s ? ctx.settings.default_prices?.[s.category] : null)}
                            technicians={[]}
                            allowPhotos={can(ctx, "documents")}
                          />
                        </div>
                      ) : (
                        a.status === "in_corso" && (
                          <ActionButton className="col-span-2 h-11" action={setAppointmentStatus.bind(null, a.id, "completato")}>
                            Segna appuntamento come completato
                          </ActionButton>
                        )
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
