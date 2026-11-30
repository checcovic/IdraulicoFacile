"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, Clock, Inbox, Loader2, MapPin, Phone, Plus, Trash2, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { AppointmentStatusBadge } from "@/components/shared";
import { cn } from "@/lib/utils";
import { MONTHS_IT_LONG, WEEKDAYS_IT, formatDate, formatDateTime, romeDateString, romeLocalToUtc, romeTimeString } from "@/lib/format";
import { layoutOverlaps, shiftAnchor, type CalendarView } from "@/lib/calendar";
import { APPOINTMENT_STATUSES, APPOINTMENT_STATUS_LABELS } from "@/lib/domain";
import { deleteAppointment, moveAppointment, saveAppointment, setAppointmentStatus } from "./actions";
import { globalSearch, type SearchHit } from "../shell-actions";

export interface CalendarAppointment {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: string;
  address: string | null;
  notes: string | null;
  technician_id: string | null;
  customer_id: string | null;
  system_id: string | null;
  customer_name: string | null;
  phone: string | null;
  requester_email: string | null;
  is_booking_request: boolean;
}

interface Technician {
  id: string;
  full_name: string;
  color: string;
}

const START_HOUR = 7;
const END_HOUR = 20;
const SLOT_PX = 22; // per 30 minutes

interface Props {
  view: CalendarView;
  anchor: string;
  days: string[];
  appointments: CalendarAppointment[];
  technicians: Technician[];
  technicianFilter: string;
  canEdit: boolean;
  isTechnician: boolean;
  requests: { id: string; starts_at: string; requester_name: string | null; requester_phone: string | null; address: string | null; notes: string | null }[];
  showRequests: boolean;
  defaultDuration: number;
  today: string;
}

export function CalendarClient(props: Props) {
  const { view, anchor, days, appointments, technicians, canEdit, today } = props;
  const router = useRouter();
  const [selected, setSelected] = React.useState<CalendarAppointment | null>(null);
  const [editing, setEditing] = React.useState<Partial<CalendarAppointment> & { date?: string; time?: string } | null>(null);
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [, start] = React.useTransition();

  const techById = React.useMemo(() => new Map(technicians.map((t) => [t.id, t])), [technicians]);

  const nav = (patch: Partial<{ vista: string; data: string; tecnico: string }>) => {
    const sp = new URLSearchParams({ vista: view, data: anchor, ...(props.technicianFilter ? { tecnico: props.technicianFilter } : {}) });
    for (const [k, v] of Object.entries(patch)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    router.push(`/app/calendario?${sp.toString()}`);
  };

  const onDrop = (day: string, time?: string) => {
    if (!dragId || !canEdit) return;
    const appt = appointments.find((a) => a.id === dragId);
    setDragId(null);
    if (!appt) return;
    const t = time ?? romeTimeString(new Date(appt.starts_at));
    const newStart = romeLocalToUtc(day, t);
    if (newStart.getTime() === new Date(appt.starts_at).getTime()) return;
    start(async () => {
      const res = await moveAppointment(appt.id, newStart.toISOString());
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`Spostato al ${formatDate(day)} alle ${t}`);
        router.refresh();
      }
    });
  };

  const title =
    view === "mese"
      ? `${MONTHS_IT_LONG[Number(anchor.slice(5, 7)) - 1]} ${anchor.slice(0, 4)}`
      : view === "settimana"
        ? `${formatDate(days[0])} – ${formatDate(days[6])}`
        : formatDate(anchor);

  const color = (a: CalendarAppointment) => (a.technician_id ? techById.get(a.technician_id)?.color : undefined) ?? "#64748b";

  return (
    <div className="grid gap-4">
      {canEdit && (props.showRequests || props.requests.length > 0) && props.requests.length > 0 && (
        <Card className="border-warning/50">
          <div className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-medium">
            <Inbox className="size-4 text-[color:var(--warning)]" /> Richieste di prenotazione in attesa ({props.requests.length})
          </div>
          <ul className="divide-y">
            {props.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className="font-medium">{r.requester_name}</span>
                <span className="text-muted-foreground">{r.requester_phone}</span>
                <span className="text-muted-foreground">Preferenza: {formatDateTime(r.starts_at)}</span>
                <span className="truncate text-muted-foreground">{r.address}</span>
                <div className="ml-auto flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      const a = appointments.find((x) => x.id === r.id);
                      const d = new Date(r.starts_at);
                      setEditing({
                        ...(a ?? { id: r.id, title: "Manutenzione", customer_name: r.requester_name, address: r.address, notes: r.notes, ends_at: new Date(d.getTime() + props.defaultDuration * 60000).toISOString(), starts_at: r.starts_at }),
                        id: r.id,
                        status: "confermato",
                        date: romeDateString(d),
                        time: romeTimeString(d),
                      });
                    }}
                  >
                    <Check /> Conferma e assegna
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      start(async () => {
                        const res = await setAppointmentStatus(r.id, "annullato");
                        if (!res.ok) toast.error(res.error);
                        else {
                          toast.success("Richiesta rifiutata");
                          router.refresh();
                        }
                      })
                    }
                  >
                    <X /> Rifiuta
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" onClick={() => nav({ data: shiftAnchor(view, anchor, -1) })} aria-label="Precedente">
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" onClick={() => nav({ data: today })}>
              Oggi
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => nav({ data: shiftAnchor(view, anchor, 1) })} aria-label="Successivo">
              <ChevronRight />
            </Button>
          </div>
          <h2 className="ml-1 text-sm font-semibold capitalize">{title}</h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {!props.isTechnician && (
              <NativeSelect value={props.technicianFilter} onChange={(e) => nav({ tecnico: e.target.value })} className="h-8 w-44" aria-label="Filtra per tecnico">
                <option value="">Tutti i tecnici</option>
                <option value="nessuno">Non assegnati</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </NativeSelect>
            )}
            <div className="inline-flex rounded-md border p-0.5">
              {(["giorno", "settimana", "mese"] as CalendarView[]).map((v) => (
                <button
                  key={v}
                  onClick={() => nav({ vista: v })}
                  className={cn("rounded px-2.5 py-1 text-[13px] capitalize", view === v ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {v}
                </button>
              ))}
            </div>
            {canEdit && (
              <Button size="sm" onClick={() => setEditing({ date: view === "giorno" ? anchor : today, time: "09:00", status: "confermato", title: "Manutenzione ordinaria" })}>
                <Plus /> Nuovo
              </Button>
            )}
          </div>
        </div>

        {technicians.length > 0 && (
          <div className="flex flex-wrap gap-3 border-b px-3 py-2 text-xs text-muted-foreground">
            {technicians.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: t.color }} /> {t.full_name}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-slate-500" /> Non assegnato
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm border border-dashed border-warning" /> Richiesta
            </span>
          </div>
        )}

        {view === "mese" ? (
          <MonthGrid {...props} color={color} onSelect={setSelected} dragId={dragId} setDragId={setDragId} onDrop={onDrop} onNew={(date) => canEdit && setEditing({ date, time: "09:00", status: "confermato", title: "Manutenzione ordinaria" })} />
        ) : (
          <TimeGrid {...props} color={color} onSelect={setSelected} dragId={dragId} setDragId={setDragId} onDrop={onDrop} onNew={(date, time) => canEdit && setEditing({ date, time, status: "confermato", title: "Manutenzione ordinaria" })} />
        )}
      </Card>

      <AppointmentDetail
        appointment={selected}
        technician={selected?.technician_id ? techById.get(selected.technician_id) : undefined}
        canEdit={canEdit}
        isTechnician={props.isTechnician}
        onClose={() => setSelected(null)}
        onEdit={(a) => {
          setSelected(null);
          const d = new Date(a.starts_at);
          setEditing({ ...a, date: romeDateString(d), time: romeTimeString(d) });
        }}
      />
      <AppointmentEditor value={editing} technicians={technicians} defaultDuration={props.defaultDuration} onClose={() => setEditing(null)} />
    </div>
  );
}

interface GridProps extends Props {
  color: (a: CalendarAppointment) => string;
  onSelect: (a: CalendarAppointment) => void;
  dragId: string | null;
  setDragId: (id: string | null) => void;
  onDrop: (day: string, time?: string) => void;
  onNew: (date: string, time: string) => void;
}

function Chip({ a, color, onSelect, setDragId, canEdit, compact }: { a: CalendarAppointment; color: string; onSelect: (a: CalendarAppointment) => void; setDragId: (id: string | null) => void; canEdit: boolean; compact?: boolean }) {
  const closed = a.status === "completato" || a.status === "annullato";
  return (
    <button
      draggable={canEdit && !closed}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", a.id);
        setDragId(a.id);
      }}
      onDragEnd={() => setDragId(null)}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(a);
      }}
      className={cn(
        "group block w-full overflow-hidden rounded-[5px] border-l-[3px] px-1.5 py-0.5 text-left text-[11.5px] leading-tight transition-shadow hover:shadow-sm",
        a.status === "richiesto" && "border border-dashed border-warning",
        a.status === "annullato" && "line-through opacity-50",
        a.status === "completato" && "opacity-70",
        canEdit && !closed && "cursor-grab active:cursor-grabbing",
      )}
      style={{ borderLeftColor: color, background: `color-mix(in oklab, ${color} 14%, var(--card))` }}
      title={`${a.customer_name ?? a.title} · ${romeTimeString(new Date(a.starts_at))}`}
    >
      <span className="font-medium tabular">{romeTimeString(new Date(a.starts_at))}</span>{" "}
      <span className={compact ? "" : "block truncate"}>{a.customer_name ?? a.title}</span>
    </button>
  );
}

function MonthGrid(p: GridProps) {
  const month = p.anchor.slice(0, 7);
  const byDay = new Map<string, CalendarAppointment[]>();
  for (const a of p.appointments) {
    const d = romeDateString(new Date(a.starts_at));
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(a);
  }
  return (
    <div>
      <div className="grid grid-cols-7 border-b text-center text-xs text-muted-foreground">
        {WEEKDAYS_IT.map((w) => (
          <div key={w} className="py-1.5">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {p.days.map((d) => {
          const items = byDay.get(d) ?? [];
          return (
            <div
              key={d}
              onDragOver={(e) => p.dragId && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                p.onDrop(d);
              }}
              onDoubleClick={() => p.onNew(d, "09:00")}
              className={cn("min-h-24 border-b border-r p-1 sm:min-h-28", d.slice(0, 7) !== month && "bg-muted/30 text-muted-foreground")}
            >
              <div className={cn("mb-1 flex size-6 items-center justify-center rounded-full text-xs", d === p.today && "bg-primary font-semibold text-primary-foreground")}>
                {Number(d.slice(8))}
              </div>
              <div className="grid gap-0.5">
                {items.slice(0, 4).map((a) => (
                  <Chip key={a.id} a={a} color={p.color(a)} onSelect={p.onSelect} setDragId={p.setDragId} canEdit={p.canEdit} compact />
                ))}
                {items.length > 4 && (
                  <a href={`/app/calendario?vista=giorno&data=${d}`} className="px-1 text-[11px] text-muted-foreground hover:text-foreground">
                    +{items.length - 4} altri
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TimeGrid(p: GridProps) {
  const slots = (END_HOUR - START_HOUR) * 2;
  const minutesOf = (iso: string) => {
    const [h, m] = romeTimeString(new Date(iso)).split(":").map(Number);
    return h * 60 + m;
  };
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `52px repeat(${p.days.length}, minmax(0, 1fr))` }}>
        <div className="border-b" />
        {p.days.map((d) => (
          <div key={d} className={cn("border-b border-l px-2 py-1.5 text-center text-xs", d === p.today && "text-primary")}>
            <span className="text-muted-foreground">{WEEKDAYS_IT[(new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7]}</span>{" "}
            <span className="font-semibold">{Number(d.slice(8))}</span>
          </div>
        ))}
        <div className="relative">
          {Array.from({ length: slots }).map((_, i) => (
            <div key={i} style={{ height: SLOT_PX }} className="pr-1.5 text-right text-[10px] tabular text-muted-foreground">
              {i % 2 === 0 ? `${String(START_HOUR + i / 2).padStart(2, "0")}:00` : ""}
            </div>
          ))}
        </div>
        {p.days.map((d) => {
          const dayAppts = p.appointments
            .filter((a) => romeDateString(new Date(a.starts_at)) === d)
            .map((a) => ({ a, start: minutesOf(a.starts_at), end: Math.max(minutesOf(a.starts_at) + 15, minutesOf(a.ends_at) || 24 * 60) }));
          const laid = layoutOverlaps(dayAppts);
          return (
            <div key={d} className="relative border-l">
              {Array.from({ length: slots }).map((_, i) => {
                const time = `${String(START_HOUR + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
                return (
                  <div
                    key={i}
                    style={{ height: SLOT_PX }}
                    className={cn("border-b", i % 2 === 0 ? "border-border/60" : "border-dashed border-border/40", p.canEdit && "hover:bg-accent/40")}
                    onDragOver={(e) => p.dragId && e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      p.onDrop(d, time);
                    }}
                    onClick={() => p.onNew(d, time)}
                  />
                );
              })}
              {laid.map(({ a, start, end, col, cols }) => {
                const top = ((start - START_HOUR * 60) / 30) * SLOT_PX;
                const height = Math.max(SLOT_PX, ((end - start) / 30) * SLOT_PX - 2);
                if (start >= END_HOUR * 60 || end <= START_HOUR * 60) return null;
                return (
                  <div key={a.id} className="absolute px-0.5" style={{ top: Math.max(0, top), height, left: `${(col / cols) * 100}%`, width: `${100 / cols}%` }}>
                    <div className="h-full">
                      <Chip a={a} color={p.color(a)} onSelect={p.onSelect} setDragId={p.setDragId} canEdit={p.canEdit} />
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AppointmentDetail({
  appointment: a,
  technician,
  canEdit,
  isTechnician,
  onClose,
  onEdit,
}: {
  appointment: CalendarAppointment | null;
  technician?: Technician;
  canEdit: boolean;
  isTechnician: boolean;
  onClose: () => void;
  onEdit: (a: CalendarAppointment) => void;
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(res.message ?? "Fatto");
        onClose();
        router.refresh();
      }
    });
  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {a && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {a.customer_name ?? a.title} <AppointmentStatusBadge status={a.status} />
              </DialogTitle>
              <DialogDescription>{a.title}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2.5 text-sm">
              <p className="flex items-center gap-2">
                <Clock className="size-4 text-muted-foreground" /> {formatDateTime(a.starts_at)} – {romeTimeString(new Date(a.ends_at))}
              </p>
              <p className="flex items-center gap-2">
                <User className="size-4 text-muted-foreground" /> {technician?.full_name ?? "Nessun tecnico assegnato"}
              </p>
              {a.address && (
                <p className="flex items-center gap-2">
                  <MapPin className="size-4 text-muted-foreground" />
                  <a className="text-primary hover:underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.address)}`}>
                    {a.address}
                  </a>
                </p>
              )}
              {a.phone && (
                <p className="flex items-center gap-2">
                  <Phone className="size-4 text-muted-foreground" />
                  <a href={`tel:${a.phone}`} className="text-primary">{a.phone}</a>
                </p>
              )}
              {a.notes && <p className="whitespace-pre-wrap rounded-md bg-muted/50 p-2.5">{a.notes}</p>}
              {a.is_booking_request && <Badge tone="amber" className="w-fit">Richiesta dal link di prenotazione pubblico</Badge>}
              <div className="flex gap-3 text-[13px]">
                {a.customer_id && <Link className="text-primary hover:underline" href={`/app/clienti/${a.customer_id}`}>Scheda cliente</Link>}
                {a.system_id && <Link className="text-primary hover:underline" href={`/app/impianti/${a.system_id}`}>Scheda impianto</Link>}
              </div>
            </div>
            <DialogFooter className="flex-wrap">
              {pending && <Loader2 className="mr-auto size-4 animate-spin text-muted-foreground" />}
              {canEdit && (
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => window.confirm("Eliminare l'appuntamento?") && run(() => deleteAppointment(a.id))}>
                  <Trash2 /> Elimina
                </Button>
              )}
              {canEdit && a.status !== "annullato" && a.status !== "completato" && (
                <Button variant="outline" size="sm" onClick={() => run(() => setAppointmentStatus(a.id, "annullato"))}>
                  Annulla appuntamento
                </Button>
              )}
              {(canEdit || isTechnician) && a.status === "confermato" && (
                <Button variant="outline" size="sm" onClick={() => run(() => setAppointmentStatus(a.id, "in_corso"))}>
                  Avvia intervento
                </Button>
              )}
              {canEdit && (
                <Button size="sm" onClick={() => onEdit(a)}>
                  {a.status === "richiesto" ? "Conferma e assegna" : "Modifica"}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AppointmentEditor({
  value,
  technicians,
  defaultDuration,
  onClose,
}: {
  value: (Partial<CalendarAppointment> & { date?: string; time?: string }) | null;
  technicians: Technician[];
  defaultDuration: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [customer, setCustomer] = React.useState<{ id: string; name: string } | null>(null);
  const [search, setSearch] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);

  React.useEffect(() => {
    setCustomer(value?.customer_id ? { id: value.customer_id, name: value.customer_name ?? "" } : null);
    setSearch("");
    setHits([]);
  }, [value]);

  React.useEffect(() => {
    if (search.trim().length < 2) return setHits([]);
    const h = setTimeout(async () => setHits((await globalSearch(search)).filter((x) => x.type === "customer")), 200);
    return () => clearTimeout(h);
  }, [search]);

  const duration = value?.starts_at && value?.ends_at ? Math.round((new Date(value.ends_at).getTime() - new Date(value.starts_at).getTime()) / 60000) : defaultDuration;

  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{value?.id ? "Modifica appuntamento" : "Nuovo appuntamento"}</DialogTitle>
          <DialogDescription>I tecnici non possono avere appuntamenti sovrapposti.</DialogDescription>
        </DialogHeader>
        {value && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              start(async () => {
                const res = await saveAppointment(fd);
                if (!res.ok) toast.error(res.error);
                else {
                  toast.success(res.message ?? "Salvato");
                  onClose();
                  router.refresh();
                }
              });
            }}
          >
            {value.id && <input type="hidden" name="id" value={value.id} />}
            {value.system_id && <input type="hidden" name="system_id" value={value.system_id} />}
            <input type="hidden" name="customer_id" value={customer?.id ?? ""} />
            <Field label="Cliente">
              {customer ? (
                <div className="flex items-center justify-between rounded-md border px-3 py-1.5 text-sm">
                  <span>{customer.name}</span>
                  <button type="button" className="text-xs text-primary hover:underline" onClick={() => setCustomer(null)}>
                    Cambia
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <Input placeholder={value.customer_name ? `Richiedente: ${value.customer_name} — cerca o lascia vuoto` : "Cerca cliente…"} value={search} onChange={(e) => setSearch(e.target.value)} />
                  {hits.length > 0 && (
                    <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
                      {hits.map((h) => (
                        <li key={h.id}>
                          <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setCustomer({ id: h.id, name: h.title })}>
                            {h.title} <span className="text-xs text-muted-foreground">{h.subtitle}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Field>
            <Field label="Titolo" htmlFor="ae_title">
              <Input id="ae_title" name="title" defaultValue={value.title ?? "Manutenzione ordinaria"} required />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Data" htmlFor="ae_date">
                <Input id="ae_date" name="date" type="date" defaultValue={value.date} required />
              </Field>
              <Field label="Ora" htmlFor="ae_time">
                <Input id="ae_time" name="start_time" type="time" step={900} defaultValue={value.time ?? "09:00"} required />
              </Field>
              <Field label="Durata (min)" htmlFor="ae_dur">
                <Input id="ae_dur" name="duration_minutes" type="number" min={15} max={600} step={15} defaultValue={duration} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tecnico" htmlFor="ae_tech">
                <NativeSelect id="ae_tech" name="technician_id" defaultValue={value.technician_id ?? ""}>
                  <option value="">Da assegnare</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Stato" htmlFor="ae_status">
                <NativeSelect id="ae_status" name="status" defaultValue={value.status ?? "confermato"}>
                  {APPOINTMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {APPOINTMENT_STATUS_LABELS[s]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <Field label="Indirizzo" htmlFor="ae_addr">
              <Input id="ae_addr" name="address" defaultValue={value.address ?? ""} />
            </Field>
            <Field label="Note" htmlFor="ae_notes">
              <Textarea id="ae_notes" name="notes" defaultValue={value.notes ?? ""} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Annulla
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />} Salva
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
