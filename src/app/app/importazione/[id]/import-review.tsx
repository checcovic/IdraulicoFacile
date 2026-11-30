"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, CopyX, Loader2, PlayCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, NativeSelect, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlays";
import { StatCard } from "@/components/shared";
import { formatDate } from "@/lib/format";
import { SYSTEM_CATEGORY_LABELS } from "@/lib/domain";
import {
  ADDRESS_FIELDS, FIELD_LABELS, GENERATOR_FIELDS, INSPECTION_FIELDS, MAINTENANCE_FIELDS, RESPONSIBLE_FIELDS, SYSTEM_FIELDS, type ImportMapping,
} from "@/lib/circe/mapping";
import type { ImportSummary, Decision } from "@/lib/circe/service";
import type { RecordMatch } from "@/lib/circe/match";
import { commitImportBatch, reparseImport } from "../actions";

type Filter = "all" | "new" | "duplicate" | "error";

const CUSTOMER_REASON: Record<string, string> = {
  codice_fiscale: "codice fiscale",
  partita_iva: "partita IVA",
  impianto_esistente: "impianto già registrato",
  email: "stessa email",
  nome_comune: "stesso nome e comune",
};

function fmtValue(field: string, v: string | number | null) {
  if (v === null || v === "") return "—";
  if (/date/.test(field) && typeof v === "string") return formatDate(v);
  if (field === "category") return SYSTEM_CATEGORY_LABELS[v as keyof typeof SYSTEM_CATEGORY_LABELS] ?? String(v);
  return String(v);
}

export function ImportReview({
  jobId,
  status,
  summary,
  mapping,
  counts,
  errors,
  canSaveMapping,
}: {
  jobId: string;
  status: string;
  summary: ImportSummary;
  mapping: ImportMapping;
  counts: { created: number; updated: number; skipped: number; errors: number };
  errors: { id: string; file_name: string | null; record_ref: string | null; severity: string; message: string }[];
  canSaveMapping: boolean;
}) {
  const router = useRouter();
  const { records, matches } = summary;
  const [filter, setFilter] = React.useState<Filter>("all");
  const [decisions, setDecisions] = React.useState<Record<string, Decision>>({});
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState<{ processed: number; total: number } | null>(null);
  const editable = status === "parsed";
  const resumable = status === "importing";

  const stats = React.useMemo(
    () => ({
      new: matches.filter((m) => m.status === "new").length,
      duplicate: matches.filter((m) => m.status === "duplicate").length,
      error: matches.filter((m) => m.status === "error" || m.status === "in_file_duplicate").length,
    }),
    [matches],
  );

  const decisionFor = (m: RecordMatch): Decision => decisions[m.ref] ?? (m.status === "new" ? { action: "create" } : { action: "skip" });
  const setDecision = (ref: string, d: Partial<Decision>, m: RecordMatch) =>
    setDecisions((prev) => ({ ...prev, [ref]: { ...decisionFor(m), ...prev[ref], ...d } }));

  const rows = records
    .map((r, i) => ({ r, m: matches[i] }))
    .filter(({ m }) => filter === "all" || (filter === "error" ? m.status === "error" || m.status === "in_file_duplicate" : m.status === filter));

  const toImport = matches.filter((m) => decisionFor(m).action !== "skip" && (m.status === "new" || m.status === "duplicate")).length;

  const run = async () => {
    let start = summary.processed;
    setProgress({ processed: start, total: records.length });
    try {
      while (true) {
        const res = await commitImportBatch(jobId, decisions, start, 25);
        if (!res.ok) {
          toast.error(res.error);
          break;
        }
        start = res.data!.processed;
        setProgress({ processed: start, total: res.data!.total });
        if (res.data!.done) {
          toast.success("Importazione completata");
          break;
        }
      }
    } finally {
      setProgress(null);
      router.refresh();
    }
  };

  return (
    <Tabs defaultValue="anteprima">
      <TabsList>
        <TabsTrigger value="anteprima">Anteprima ({records.length})</TabsTrigger>
        <TabsTrigger value="mappatura">Mappatura campi</TabsTrigger>
        <TabsTrigger value="file">File ({summary.files.length})</TabsTrigger>
        <TabsTrigger value="errori">Errori e avvisi ({errors.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="anteprima" className="grid gap-4">
        {status === "completed" ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Impianti creati" value={counts.created} icon={CheckCircle2} />
            <StatCard label="Impianti aggiornati" value={counts.updated} icon={Sparkles} />
            <StatCard label="Saltati" value={counts.skipped} icon={CopyX} />
            <StatCard label="Errori" value={counts.errors} icon={AlertTriangle} tone={counts.errors ? "danger" : "default"} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Impianti nei file" value={records.length} />
            <StatCard label="Nuovi" value={stats.new} icon={CheckCircle2} />
            <StatCard label="Già presenti" value={stats.duplicate} icon={CopyX} tone="warning" />
            <StatCard label="Con errori" value={stats.error} icon={AlertTriangle} tone={stats.error ? "danger" : "default"} />
          </div>
        )}

        {(editable || resumable) && (
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="flex-1 text-sm">
              {resumable ? (
                <p>Importazione interrotta: {summary.processed} di {records.length} record elaborati. Puoi riprendere da dove si era fermata.</p>
              ) : (
                <p>
                  <strong>Anteprima: nessun dato è ancora stato salvato.</strong> Verranno importati <strong>{toImport}</strong> impianti. I duplicati sono impostati su <em>Salta</em>: scegli
                  &quot;Aggiorna&quot; o &quot;Rivedi&quot; per applicare le differenze.
                </p>
              )}
              {progress && (
                <div className="mt-2">
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary transition-[width]" style={{ width: `${(progress.processed / Math.max(1, progress.total)) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground tabular">
                    {progress.processed} / {progress.total}
                  </p>
                </div>
              )}
            </div>
            <Button onClick={run} disabled={!!progress || (editable && toImport === 0)}>
              {progress ? <Loader2 className="animate-spin" /> : <PlayCircle />}
              {resumable ? "Riprendi importazione" : "Conferma e importa"}
            </Button>
          </Card>
        )}

        <Card>
          <div className="flex flex-wrap items-center gap-1 border-b p-2">
            {(
              [
                ["all", `Tutti (${records.length})`],
                ["new", `Nuovi (${stats.new})`],
                ["duplicate", `Già presenti (${stats.duplicate})`],
                ["error", `Errori (${stats.error})`],
              ] as [Filter, string][]
            ).map(([f, label]) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-md px-2.5 py-1 text-[13px] ${filter === f ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted"}`}
              >
                {label}
              </button>
            ))}
            {editable && stats.duplicate > 0 && (
              <span className="ml-auto flex items-center gap-1 text-[13px] text-muted-foreground">
                Già presenti:
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDecisions((prev) => {
                      const next = { ...prev };
                      for (const m of matches) if (m.status === "duplicate" && m.diffs.length) next[m.ref] = { action: "update" };
                      return next;
                    })
                  }
                >
                  Aggiorna tutti
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setDecisions((prev) => {
                      const next = { ...prev };
                      for (const m of matches) if (m.status === "duplicate") next[m.ref] = { action: "skip" };
                      return next;
                    })
                  }
                >
                  Salta tutti
                </Button>
              </span>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">Nessun record in questa categoria.</p>
          ) : (
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH className="w-6" />
                  <TH>Impianto</TH>
                  <TH>Responsabile</TH>
                  <TH className="hidden lg:table-cell">Ubicazione</TH>
                  <TH>Stato</TH>
                  <TH>Cliente</TH>
                  <TH>Azione</TH>
                </TR>
              </THead>
              <TBody>
                {rows.slice(0, 500).map(({ r, m }) => {
                  const d = decisionFor(m);
                  const open = expanded === r.ref;
                  const respName = r.responsible.company_name || [r.responsible.first_name, r.responsible.last_name].filter(Boolean).join(" ") || r.responsible.tax_code || "—";
                  return (
                    <React.Fragment key={r.ref}>
                      <TR>
                        <TD className="w-6">
                          <button onClick={() => setExpanded(open ? null : r.ref)} aria-label="Dettagli" className="text-muted-foreground hover:text-foreground">
                            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                          </button>
                        </TD>
                        <TD>
                          <p className="font-mono text-xs">{r.system.circe_code ?? r.system.serial_number ?? "—"}</p>
                          <p className="text-xs text-muted-foreground">
                            {SYSTEM_CATEGORY_LABELS[r.system.category]}
                            {r.generators.length > 1 ? ` · ${r.generators.length} generatori` : ""}
                          </p>
                        </TD>
                        <TD>
                          <p>{respName}</p>
                          {r.responsible.tax_code && <p className="font-mono text-xs text-muted-foreground">{r.responsible.tax_code}</p>}
                        </TD>
                        <TD className="hidden text-muted-foreground lg:table-cell">{[r.address.address, r.address.municipality].filter(Boolean).join(", ") || "—"}</TD>
                        <TD>
                          {m.status === "new" && <Badge tone="green">Nuovo</Badge>}
                          {m.status === "duplicate" && <Badge tone="amber">Già presente{m.diffs.length ? ` · ${m.diffs.length} differenze` : ""}</Badge>}
                          {m.status === "error" && <Badge tone="red">Errore</Badge>}
                          {m.status === "in_file_duplicate" && <Badge tone="red">Doppio nei file</Badge>}
                          {r.warnings.length > 0 && m.status !== "error" && (
                            <span className="ml-1 text-xs text-[color:var(--warning)]" title={r.warnings.join("\n")}>
                              {r.warnings.length} avvisi
                            </span>
                          )}
                        </TD>
                        <TD className="text-[13px]">
                          {m.status === "duplicate" || m.status === "error" || m.status === "in_file_duplicate" ? (
                            m.customer.kind === "existing" ? (
                              <Link href={`/app/clienti/${m.customer.id}`} className="text-primary hover:underline">
                                {summary.customerNames[m.customer.id] ?? "Cliente"}
                              </Link>
                            ) : (
                              "—"
                            )
                          ) : m.customer.kind === "existing" ? (
                            <span>
                              <Link href={`/app/clienti/${m.customer.id}`} className="text-primary hover:underline">
                                {summary.customerNames[m.customer.id] ?? "Cliente"}
                              </Link>
                              <span className="block text-xs text-muted-foreground">collegato per {CUSTOMER_REASON[m.customer.reason]}</span>
                            </span>
                          ) : m.customer.kind === "suggested" ? (
                            <label className="flex items-start gap-1.5">
                              <input
                                type="checkbox"
                                disabled={!editable}
                                className="mt-0.5 accent-[var(--primary)]"
                                checked={d.customerId === m.customer.id}
                                onChange={(e) => setDecision(r.ref, { customerId: e.target.checked ? (m.customer as { id: string }).id : undefined }, m)}
                              />
                              <span>
                                Usa {summary.customerNames[m.customer.id] ?? "cliente esistente"}
                                <span className="block text-xs text-muted-foreground">suggerito: {CUSTOMER_REASON[m.customer.reason]}</span>
                              </span>
                            </label>
                          ) : (
                            <span className="text-muted-foreground">Nuovo cliente</span>
                          )}
                        </TD>
                        <TD>
                          {m.status === "duplicate" ? (
                            <NativeSelect
                              value={d.action === "update" ? (d.fields ? "review" : "update") : "skip"}
                              disabled={!editable}
                              className="h-8 w-32"
                              onChange={(e) => {
                                const v = e.target.value;
                                if (v === "skip") setDecision(r.ref, { action: "skip", fields: undefined }, m);
                                if (v === "update") setDecision(r.ref, { action: "update", fields: undefined }, m);
                                if (v === "review") {
                                  setDecision(r.ref, { action: "update", fields: [] }, m);
                                  setExpanded(r.ref);
                                }
                              }}
                            >
                              <option value="skip">Salta</option>
                              <option value="update" disabled={m.diffs.length === 0}>Aggiorna</option>
                              <option value="review" disabled={m.diffs.length === 0}>Rivedi</option>
                            </NativeSelect>
                          ) : m.status === "new" ? (
                            <NativeSelect
                              value={d.action}
                              disabled={!editable}
                              className="h-8 w-32"
                              onChange={(e) => setDecision(r.ref, { action: e.target.value as "create" | "skip" }, m)}
                            >
                              <option value="create">Importa</option>
                              <option value="skip">Salta</option>
                            </NativeSelect>
                          ) : (
                            <span className="text-xs text-muted-foreground">Non importabile</span>
                          )}
                        </TD>
                      </TR>
                      {open && (
                        <TR className="bg-muted/30 hover:bg-muted/30">
                          <TD colSpan={7} className="p-4">
                            {m.status === "duplicate" && m.diffs.length > 0 && (
                              <div className="mb-4">
                                <p className="mb-2 text-[13px] font-medium">Differenze rispetto all&apos;impianto esistente</p>
                                <table className="text-sm">
                                  <thead>
                                    <tr className="text-xs text-muted-foreground">
                                      <th className="pr-4 text-left font-normal">Applica</th>
                                      <th className="pr-4 text-left font-normal">Campo</th>
                                      <th className="pr-4 text-left font-normal">Valore attuale</th>
                                      <th className="text-left font-normal">Valore nel file</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {m.diffs.map((df) => {
                                      const checked = d.action === "update" && (!d.fields || d.fields.includes(df.field));
                                      return (
                                        <tr key={df.field}>
                                          <td className="py-1 pr-4">
                                            <input
                                              type="checkbox"
                                              disabled={!editable}
                                              className="accent-[var(--primary)]"
                                              checked={checked}
                                              onChange={(e) => {
                                                const current = d.action === "update" ? d.fields ?? m.diffs.map((x) => x.field) : [];
                                                const next = e.target.checked ? [...new Set([...current, df.field])] : current.filter((f) => f !== df.field);
                                                setDecision(r.ref, { action: next.length ? "update" : "skip", fields: next.length ? next : undefined }, m);
                                              }}
                                            />
                                          </td>
                                          <td className="py-1 pr-4">{FIELD_LABELS[df.field] ?? df.field}</td>
                                          <td className="py-1 pr-4 text-muted-foreground line-through decoration-muted-foreground/40">{fmtValue(df.field, df.current)}</td>
                                          <td className="py-1 font-medium">{fmtValue(df.field, df.incoming)}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            <div className="grid gap-4 text-[13px] md:grid-cols-3">
                              <div>
                                <p className="mb-1 font-medium">Impianto</p>
                                <p>Marca/modello: {[r.system.manufacturer, r.system.model].filter(Boolean).join(" ") || "—"}</p>
                                <p>Matricola: {r.system.serial_number ?? "—"}</p>
                                <p>Installazione: {formatDate(r.system.installation_date)}</p>
                                <p>Potenza: {r.system.thermal_power_kw ?? "—"} kW · {r.system.fuel_type ?? "—"}</p>
                                {r.system.category_raw && <p className="text-muted-foreground">Categoria nel file: {r.system.category_raw}</p>}
                              </div>
                              <div>
                                <p className="mb-1 font-medium">Storico</p>
                                <p>Manutenzioni: {r.maintenance.length ? r.maintenance.map((x) => formatDate(x.date)).join(", ") : "—"}</p>
                                <p>
                                  Controlli efficienza:{" "}
                                  {r.inspections.length ? r.inspections.map((x) => `${formatDate(x.date)}${x.result ? ` (${x.result})` : ""}`).join(", ") : "—"}
                                </p>
                                <p>Generatori: {r.generators.map((g) => [g.manufacturer, g.serial_number].filter(Boolean).join(" ")).join("; ") || "—"}</p>
                              </div>
                              <div>
                                <p className="mb-1 font-medium">Segnalazioni</p>
                                {[...r.errors, ...r.warnings].length === 0 ? (
                                  <p className="text-muted-foreground">Nessuna</p>
                                ) : (
                                  <ul className="list-disc pl-4">
                                    {r.errors.map((e) => (
                                      <li key={e} className="text-destructive">{e}</li>
                                    ))}
                                    {r.warnings.map((w) => (
                                      <li key={w} className="text-[color:var(--warning)]">{w}</li>
                                    ))}
                                  </ul>
                                )}
                                <p className="mt-2 text-xs text-muted-foreground">{r.ref}</p>
                              </div>
                            </div>
                          </TD>
                        </TR>
                      )}
                    </React.Fragment>
                  );
                })}
              </TBody>
            </Table>
          )}
          {rows.length > 500 && <p className="border-t p-3 text-center text-xs text-muted-foreground">Mostrati i primi 500 record: le decisioni predefinite valgono per tutti.</p>}
        </Card>
      </TabsContent>

      <TabsContent value="mappatura">
        <MappingEditor jobId={jobId} mapping={mapping} discovered={summary.discovered} editable={editable} canSave={canSaveMapping} />
      </TabsContent>

      <TabsContent value="file">
        <Card>
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>File</TH>
                <TH className="text-right">Impianti trovati</TH>
                <TH>Esito</TH>
              </TR>
            </THead>
            <TBody>
              {summary.files.map((f, i) => (
                <TR key={`${f.name}-${i}`}>
                  <TD>{f.name}</TD>
                  <TD className="tabular text-right">{f.records}</TD>
                  <TD>{f.error ? <span className="text-destructive">{f.error}</span> : <Badge tone="green">Valido</Badge>}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      </TabsContent>

      <TabsContent value="errori">
        <Card>
          {errors.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">Nessun errore o avviso.</p>
          ) : (
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH>Tipo</TH>
                  <TH>Riferimento</TH>
                  <TH>Messaggio</TH>
                </TR>
              </THead>
              <TBody>
                {errors.map((e) => (
                  <TR key={e.id}>
                    <TD>{e.severity === "error" ? <Badge tone="red">Errore</Badge> : <Badge tone="amber">Avviso</Badge>}</TD>
                    <TD className="font-mono text-xs">{e.record_ref ?? e.file_name}</TD>
                    <TD>{e.message}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </TabsContent>
    </Tabs>
  );
}

function MappingEditor({
  jobId,
  mapping,
  discovered,
  editable,
  canSave,
}: {
  jobId: string;
  mapping: ImportMapping;
  discovered: ImportSummary["discovered"];
  editable: boolean;
  canSave: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<ImportMapping>(mapping);
  const [name, setName] = React.useState("");
  const [pending, start] = React.useTransition();
  const [search, setSearch] = React.useState("");

  const suggestions = React.useMemo(() => {
    const s = new Set<string>();
    for (const d of discovered) {
      const parts = d.path.split("/").filter((p) => !p.startsWith("@"));
      const leaf = d.path.split("/").pop()!;
      s.add(`//${leaf}`);
      if (parts.length >= 2) s.add(`//${parts.slice(-2).join("/")}`);
      if (leaf.startsWith("@") && parts.length >= 1) s.add(`//${parts[parts.length - 1]}/${leaf}`);
    }
    return [...s].sort();
  }, [discovered]);

  const toText = (arr: string[]) => arr.join(", ");
  const fromText = (t: string) => t.split(",").map((x) => x.trim()).filter(Boolean);

  const fieldRow = (group: "system" | "responsible" | "address", field: string) => (
    <Field key={`${group}.${field}`} label={FIELD_LABELS[field] ?? field}>
      <Input
        list="mapping-suggestions"
        disabled={!editable}
        value={toText((draft[group] as Record<string, string[]>)[field])}
        onChange={(e) => setDraft((d) => ({ ...d, [group]: { ...d[group], [field]: fromText(e.target.value) } }))}
        className="font-mono text-xs"
      />
    </Field>
  );

  const nestedRow = (group: "generators" | "maintenance" | "inspections", field: string) => (
    <Field key={`${group}.${field}`} label={FIELD_LABELS[field] ?? field}>
      <Input
        disabled={!editable}
        value={toText((draft[group].fields as Record<string, string[]>)[field])}
        onChange={(e) => setDraft((d) => ({ ...d, [group]: { ...d[group], fields: { ...d[group].fields, [field]: fromText(e.target.value) } } }))}
        className="font-mono text-xs"
      />
    </Field>
  );

  const apply = (save: boolean) =>
    start(async () => {
      const res = await reparseImport(jobId, JSON.stringify(draft), save ? name : undefined);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(res.message ?? "Mappatura applicata");
        router.refresh();
      }
    });

  const filtered = discovered.filter((d) => !search || d.path.toLowerCase().includes(search.toLowerCase()) || d.samples.some((s) => s.toLowerCase().includes(search.toLowerCase())));

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <div className="grid content-start gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Come indicare i percorsi</CardTitle>
            <CardDescription>
              Per ogni dato puoi indicare più percorsi separati da virgola: viene usato il primo che contiene un valore. I nomi degli elementi
              ignorano maiuscole e prefissi di namespace. <code>//Nome</code> cerca l&apos;elemento a qualsiasi profondità; <code>Padre/Figlio</code>{" "}
              è relativo all&apos;elemento impianto; <code>@attributo</code> legge un attributo.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Elemento che rappresenta un impianto" hint="Percorso dalla radice, es. Esportazione/Impianto. Vuoto = rilevamento automatico.">
              <Input disabled={!editable} value={draft.recordPath} onChange={(e) => setDraft((d) => ({ ...d, recordPath: e.target.value }))} className="font-mono text-xs" />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Impianto</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">{SYSTEM_FIELDS.map((f) => fieldRow("system", f))}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Responsabile e ubicazione</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {RESPONSIBLE_FIELDS.map((f) => fieldRow("responsible", f))}
            {ADDRESS_FIELDS.map((f) => fieldRow("address", f))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Elementi ripetuti</CardTitle>
            <CardDescription>Generatori, interventi di manutenzione e controlli di efficienza. I campi sono relativi all&apos;elemento ripetuto.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Elemento generatore">
                <Input disabled={!editable} value={draft.generators.path} onChange={(e) => setDraft((d) => ({ ...d, generators: { ...d.generators, path: e.target.value } }))} className="font-mono text-xs" />
              </Field>
              <div />
              {GENERATOR_FIELDS.map((f) => nestedRow("generators", f))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Elemento manutenzione">
                <Input disabled={!editable} value={draft.maintenance.path} onChange={(e) => setDraft((d) => ({ ...d, maintenance: { ...d.maintenance, path: e.target.value } }))} className="font-mono text-xs" />
              </Field>
              <div />
              {MAINTENANCE_FIELDS.map((f) => nestedRow("maintenance", f))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Elemento controllo di efficienza">
                <Input disabled={!editable} value={draft.inspections.path} onChange={(e) => setDraft((d) => ({ ...d, inspections: { ...d.inspections, path: e.target.value } }))} className="font-mono text-xs" />
              </Field>
              <Field label="Sezione del libretto" hint="Etichetta salvata con i controlli importati (es. 11.1.1).">
                <Input disabled={!editable} value={draft.inspections.sectionLabel} onChange={(e) => setDraft((d) => ({ ...d, inspections: { ...d.inspections, sectionLabel: e.target.value } }))} />
              </Field>
              {INSPECTION_FIELDS.map((f) => nestedRow("inspections", f))}
            </div>
          </CardContent>
        </Card>
        {editable ? (
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
            <Button variant="outline" disabled={pending} onClick={() => apply(false)}>
              {pending && <Loader2 className="animate-spin" />} Applica e aggiorna anteprima
            </Button>
            {canSave && (
              <>
                <Field label="Nome mappatura" className="sm:ml-auto sm:w-64">
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. CIRCE 2026" />
                </Field>
                <Button disabled={pending || name.trim().length < 2} onClick={() => apply(true)}>
                  Applica e salva come predefinita
                </Button>
              </>
            )}
          </Card>
        ) : (
          <p className="text-sm text-muted-foreground">L&apos;importazione è già stata avviata: la mappatura non è più modificabile.</p>
        )}
        <datalist id="mapping-suggestions">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
      <Card className="h-fit xl:sticky xl:top-20">
        <CardHeader>
          <CardTitle>Struttura rilevata nei file</CardTitle>
          <CardDescription>Percorsi trovati con valori di esempio letti dai tuoi file.</CardDescription>
          <Input placeholder="Filtra…" value={search} onChange={(e) => setSearch(e.target.value)} className="mt-2" />
        </CardHeader>
        <div className="max-h-[70vh] overflow-y-auto border-t">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Nessun percorso.</p>
          ) : (
            <ul className="divide-y">
              {filtered.map((d) => (
                <li key={d.path} className="px-4 py-2">
                  <p className="break-all font-mono text-[11px]">{d.path}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {d.samples.join(" · ")} {d.count > 1 ? `(×${d.count})` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
