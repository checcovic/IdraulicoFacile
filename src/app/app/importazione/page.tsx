import Link from "next/link";
import type { Metadata } from "next";
import { FileUp, History, ShieldCheck, Star, Trash2 } from "lucide-react";
import { requireContext, can, isAdmin, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from "@/components/ui/primitives";
import { EmptyState, PageHeader, UpgradeNotice } from "@/components/shared";
import { ActionButton } from "@/components/action-form";
import { UploadZone } from "./upload-zone";
import { deleteMapping, setDefaultMapping } from "./actions";

export const metadata: Metadata = { title: "Importazione CIRCE" };

const STATUS: Record<string, { label: string; tone: "blue" | "amber" | "green" | "red" }> = {
  parsed: { label: "Anteprima", tone: "amber" },
  importing: { label: "In corso", tone: "blue" },
  completed: { label: "Completata", tone: "green" },
  failed: { label: "Non riuscita", tone: "red" },
};

export default async function ImportPage() {
  const ctx = await requireContext();
  if (!can(ctx, "circe_import")) return <UpgradeNotice feature="circe_import" />;
  if (!isStaff(ctx)) return <EmptyState icon={FileUp} title="Funzione riservata all'ufficio" />;
  const supabase = await createClient();
  const [{ data: jobs }, { data: mappings }] = await Promise.all([
    supabase
      .from("import_jobs")
      .select("id, created_at, status, file_names, total_records, created_count, updated_count, skipped_count, error_count")
      .eq("organization_id", ctx.org.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("import_mappings").select("id, name, is_default, created_at").eq("organization_id", ctx.org.id).order("created_at", { ascending: false }),
  ]);

  return (
    <>
      <PageHeader
        title="Importazione CIRCE"
        description="Importa gli impianti dai file XML esportati dal catasto regionale degli impianti termici del Veneto (CIRCE)."
      />
      {(jobs ?? []).filter((j) => j.status === "parsed" || j.status === "importing").length > 0 && (
        <div className="mb-4 rounded-lg border border-warning/50 bg-warning/10 p-4 text-sm">
          <p className="font-medium">Hai importazioni non ancora confermate</p>
          <p className="mt-0.5 text-muted-foreground">I dati vengono salvati nell&apos;archivio solo dopo aver cliccato &quot;Conferma e importa&quot;.</p>
          <ul className="mt-2 grid gap-1">
            {(jobs ?? [])
              .filter((j) => j.status === "parsed" || j.status === "importing")
              .map((j) => (
                <li key={j.id}>
                  <Link href={`/app/importazione/${j.id}`} className="font-medium text-primary hover:underline">
                    {formatDateTime(j.created_at)} · {j.total_records} impianti · {j.status === "importing" ? "da riprendere" : "da confermare"} →
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Nuova importazione</CardTitle>
            <CardDescription>
              I file vengono validati e mostrati in anteprima: nulla viene salvato finché non confermi. I duplicati non vengono mai sovrascritti
              senza la tua scelta.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <UploadZone mappings={(mappings ?? []) as { id: string; name: string; is_default: boolean }[]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Come funziona</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm text-muted-foreground">
            <p>
              <strong className="text-foreground">1. Carica</strong> uno o più file XML, oppure un archivio ZIP.
            </p>
            <p>
              <strong className="text-foreground">2. Verifica la mappatura.</strong> Il tracciato CIRCE può variare: nella scheda
              &quot;Mappatura campi&quot; indichi dove si trova ogni dato, partendo dai valori reali letti dai tuoi file.
            </p>
            <p>
              <strong className="text-foreground">3. Decidi i duplicati</strong>: salta, aggiorna o rivedi campo per campo.
            </p>
            <p>
              <strong className="text-foreground">4. Importa.</strong> I clienti vengono collegati automaticamente solo se coincidono codice
              fiscale o partita IVA.
            </p>
            <p className="flex items-start gap-2 rounded-md bg-muted/60 p-2.5 text-xs">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              Le entità esterne XML sono disattivate e gli archivi ZIP sono controllati contro percorsi e dimensioni anomale.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="size-4" /> Storico importazioni
          </CardTitle>
        </CardHeader>
        {(jobs ?? []).length === 0 ? (
          <EmptyState icon={FileUp} title="Nessuna importazione eseguita" className="py-10" />
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>Data</TH>
                <TH>File</TH>
                <TH>Stato</TH>
                <TH className="text-right">Impianti</TH>
                <TH className="text-right">Creati</TH>
                <TH className="text-right">Aggiornati</TH>
                <TH className="text-right">Saltati</TH>
                <TH className="text-right">Errori</TH>
              </TR>
            </THead>
            <TBody>
              {(jobs ?? []).map((j) => (
                <TR key={j.id}>
                  <TD className="tabular whitespace-nowrap">
                    <Link href={`/app/importazione/${j.id}`} className="font-medium hover:text-primary">
                      {formatDateTime(j.created_at)}
                    </Link>
                  </TD>
                  <TD className="max-w-xs truncate text-muted-foreground">{(j.file_names as string[]).join(", ")}</TD>
                  <TD>
                    <Badge tone={STATUS[j.status]?.tone ?? "blue"}>{STATUS[j.status]?.label ?? j.status}</Badge>
                  </TD>
                  <TD className="tabular text-right">{j.total_records}</TD>
                  <TD className="tabular text-right">{j.created_count}</TD>
                  <TD className="tabular text-right">{j.updated_count}</TD>
                  <TD className="tabular text-right">{j.skipped_count}</TD>
                  <TD className="tabular text-right">{j.error_count}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {(mappings ?? []).length > 0 && (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Mappature salvate</CardTitle>
            <CardDescription>Create dall&apos;anteprima di un&apos;importazione. La mappatura predefinita viene usata per i nuovi caricamenti.</CardDescription>
          </CardHeader>
          <ul className="divide-y border-t">
            {(mappings ?? []).map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className="flex-1">{m.name}</span>
                {m.is_default ? (
                  <Badge tone="blue">Predefinita</Badge>
                ) : (
                  isAdmin(ctx) && (
                    <ActionButton size="sm" variant="ghost" action={setDefaultMapping.bind(null, m.id)}>
                      <Star /> Rendi predefinita
                    </ActionButton>
                  )
                )}
                {isAdmin(ctx) && (
                  <ActionButton size="icon-sm" variant="ghost" aria-label="Elimina" action={deleteMapping.bind(null, m.id)} confirm="Eliminare questa mappatura?">
                    <Trash2 />
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
