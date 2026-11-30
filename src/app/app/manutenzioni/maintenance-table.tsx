"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, MapPin, PhoneCall, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { MaintenanceStatusBadge } from "@/components/shared";
import { formatDate, formatDateTime } from "@/lib/format";
import { SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";
import { bulkUpdateMaintenance } from "./actions";

export interface MaintenanceRow {
  id: string;
  system_id: string;
  customer_id: string;
  due_date: string;
  effective_status: string;
  category: string;
  customer_name: string;
  customer_phone: string | null;
  address: string | null;
  postal_code: string | null;
  municipality: string | null;
  area: string | null;
  technician_name: string | null;
  appointment_at: string | null;
}

export function MaintenanceTable({
  rows,
  technicians,
  groupBy,
  canEdit,
}: {
  rows: MaintenanceRow[];
  technicians: { id: string; full_name: string }[];
  groupBy?: "zona" | "comune" | "cap";
  canEdit: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [tech, setTech] = React.useState("");
  const [pending, start] = React.useTransition();

  React.useEffect(() => setSelected(new Set()), [rows]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const groups = React.useMemo(() => {
    if (!groupBy) return [{ key: "", rows }];
    const map = new Map<string, MaintenanceRow[]>();
    for (const r of rows) {
      const key = (groupBy === "zona" ? r.area : groupBy === "comune" ? r.municipality : r.postal_code) || "Non specificato";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length).map(([key, rows]) => ({ key, rows }));
  }, [rows, groupBy]);

  const apply = (patch: { technician_id?: string | null; status?: "da_contattare" | "programmata" }) =>
    start(async () => {
      const res = await bulkUpdateMaintenance([...selected], patch);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(res.message ?? "Aggiornato");
        router.refresh();
      }
    });

  return (
    <>
      {canEdit && selected.size > 0 && (
        <div className="sticky top-14 z-20 flex flex-wrap items-center gap-2 border-b bg-accent/80 px-3 py-2 text-sm backdrop-blur">
          <span className="font-medium">{selected.size} selezionate</span>
          <NativeSelect value={tech} onChange={(e) => setTech(e.target.value)} className="h-8 w-48" aria-label="Tecnico">
            <option value="">Scegli tecnico…</option>
            <option value="none">Rimuovi assegnazione</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </NativeSelect>
          <Button size="sm" disabled={!tech || pending} onClick={() => apply({ technician_id: tech === "none" ? null : tech })}>
            {pending ? <Loader2 className="animate-spin" /> : <UserPlus />} Assegna
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => apply({ status: "da_contattare" })}>
            <PhoneCall /> Segna &quot;da contattare&quot;
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Deseleziona
          </Button>
        </div>
      )}
      {groups.map((g) => (
        <div key={g.key}>
          {groupBy && (
            <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2 text-[13px] font-medium">
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5 text-muted-foreground" /> {g.key}
              </span>
              <span className="flex items-center gap-3 text-muted-foreground">
                {g.rows.length} interventi
                {canEdit && (
                  <button
                    className="text-primary hover:underline"
                    onClick={() => setSelected((s) => new Set([...s, ...g.rows.map((r) => r.id)]))}
                  >
                    Seleziona gruppo
                  </button>
                )}
              </span>
            </div>
          )}
          <Table>
            {!groupBy || g === groups[0] ? (
              <THead>
                <TR className="hover:bg-transparent">
                  {canEdit && (
                    <TH className="w-8">
                      <input
                        type="checkbox"
                        aria-label="Seleziona tutte"
                        className="size-4 accent-[var(--primary)]"
                        checked={rows.length > 0 && selected.size === rows.length}
                        onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                      />
                    </TH>
                  )}
                  <TH>Scadenza</TH>
                  <TH>Cliente</TH>
                  <TH className="hidden md:table-cell">Impianto</TH>
                  <TH className="hidden lg:table-cell">Indirizzo</TH>
                  <TH>Stato</TH>
                  <TH className="hidden sm:table-cell">Tecnico</TH>
                  <TH className="hidden xl:table-cell">Appuntamento</TH>
                </TR>
              </THead>
            ) : null}
            <TBody>
              {g.rows.map((r) => (
                <TR key={r.id} className={selected.has(r.id) ? "bg-accent/40" : undefined}>
                  {canEdit && (
                    <TD className="w-8">
                      <input type="checkbox" aria-label="Seleziona" className="size-4 accent-[var(--primary)]" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                    </TD>
                  )}
                  <TD className="tabular whitespace-nowrap">{formatDate(r.due_date)}</TD>
                  <TD>
                    <Link href={`/app/clienti/${r.customer_id}`} className="font-medium hover:text-primary">
                      {r.customer_name}
                    </Link>
                    {r.customer_phone && (
                      <a href={`tel:${r.customer_phone}`} className="block text-xs text-muted-foreground hover:text-primary">
                        {r.customer_phone}
                      </a>
                    )}
                  </TD>
                  <TD className="hidden md:table-cell">
                    <Link href={`/app/impianti/${r.system_id}`} className="hover:text-primary">
                      {SYSTEM_CATEGORY_LABELS[r.category as SystemCategory]}
                    </Link>
                  </TD>
                  <TD className="hidden text-muted-foreground lg:table-cell">
                    {[r.address, [r.postal_code, r.municipality].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—"}
                  </TD>
                  <TD>
                    <MaintenanceStatusBadge status={r.effective_status} />
                  </TD>
                  <TD className="hidden sm:table-cell">{r.technician_name ?? <span className="text-muted-foreground">—</span>}</TD>
                  <TD className="tabular hidden whitespace-nowrap xl:table-cell">{r.appointment_at ? formatDateTime(r.appointment_at) : "—"}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      ))}
    </>
  );
}
