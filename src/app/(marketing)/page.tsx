import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  ArrowRight, BellRing, CalendarDays, Check, FileCheck2, FileUp, Flame, GitCompareArrows, MapPinned, ShieldCheck, Smartphone, Users, Wrench, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PLANS, FEATURE_LABELS, type Feature, type PlanTier } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: "ServiceDue — Non perdere più una manutenzione" },
  description:
    "Gestisci clienti, impianti, scadenze e tecnici in un'unica piattaforma. Importazione XML dal catasto CIRCE, promemoria automatici e calendario interventi.",
};

const FEATURES = [
  { icon: Users, title: "Clienti e immobili", text: "Anagrafiche complete con codice fiscale, P. IVA, PEC, più immobili e impianti per cliente, storico interventi e consensi privacy." },
  { icon: Flame, title: "Impianti", text: "Caldaie, pompe di calore, climatizzatori, ibridi, biomassa e solare termico, con generatori, matricole, refrigeranti e documenti." },
  { icon: Wrench, title: "Scadenze sotto controllo", text: "Periodicità configurabile per impianto, tipologia o azienda. Manutenzione ordinaria e controlli di efficienza gestiti separatamente." },
  { icon: BellRing, title: "Promemoria ai clienti", text: "Email automatiche 30 e 7 giorni prima, il giorno stesso e dopo la scadenza, con modelli modificabili e link di prenotazione." },
  { icon: CalendarDays, title: "Calendario interventi", text: "Vista giorno, settimana e mese, trascinamento degli appuntamenti, colori per tecnico e blocco delle sovrapposizioni." },
  { icon: Smartphone, title: "App per i tecnici", text: "Ogni tecnico vede dallo smartphone i propri appuntamenti, chiama il cliente, avvia la navigazione e chiude l'intervento con foto." },
  { icon: MapPinned, title: "Organizzazione per zona", text: "Filtra e raggruppa le scadenze per comune, CAP o zona per pianificare giri di interventi più brevi." },
  { icon: FileCheck2, title: "Documenti", text: "Libretti di impianto, rapporti, dichiarazioni di conformità e foto archiviati in modo sicuro e collegati a cliente e impianto." },
];

const BENEFITS = [
  "Sai sempre quali manutenzioni scadono questo mese e quali sono già scadute.",
  "I clienti ricevono il promemoria al momento giusto e prenotano da soli.",
  "L'ufficio pianifica, i tecnici chiudono gli interventi dal cantiere.",
  "Lo storico di ogni impianto è in un solo posto, non in fogli Excel sparsi.",
  "Esporti elenchi e report in Excel o CSV quando ti servono.",
];

const COMPARE: Feature[] = [
  "customers", "maintenance", "calendar", "email_reminders", "circe_import", "automated_reminders", "technicians", "reports", "documents",
  "advanced_reports", "geographic", "branding", "priority_support",
];

const FAQ = [
  {
    q: "Devo inserire la carta di credito per la prova?",
    a: "No. La prova gratuita dura 14 giorni e include le funzioni del piano Professional. Alla fine scegli se attivare un piano.",
  },
  {
    q: "Come funziona l'importazione dal catasto CIRCE?",
    a: "Carichi i file XML (anche in un archivio ZIP) esportati da CIRCE. ServiceDue li valida, ti mostra un'anteprima, segnala i duplicati e ti chiede cosa fare prima di salvare. La mappatura dei campi è configurabile sui tuoi file reali, perché i tracciati possono cambiare nel tempo.",
  },
  {
    q: "La periodicità della manutenzione è sempre annuale?",
    a: "No. Imposti la periodicità per singolo impianto, per tipologia o come valore aziendale, secondo le istruzioni del costruttore e le norme applicabili. I controlli di efficienza energetica sono gestiti a parte.",
  },
  {
    q: "Posso inviare promemoria via WhatsApp o SMS?",
    a: "Al momento i promemoria vengono inviati via email. WhatsApp Business e SMS potranno essere attivati collegando un fornitore; i costi dei messaggi sono sempre separati dall'abbonamento.",
  },
  {
    q: "I dati della mia azienda sono separati da quelli degli altri?",
    a: "Sì. Ogni azienda ha un proprio spazio isolato a livello di database: nessun utente può vedere i dati di un'altra azienda.",
  },
  {
    q: "ServiceDue mi rende conforme al GDPR?",
    a: "ServiceDue offre strumenti come registro dei consensi, esportazione e cancellazione dei dati, politiche di conservazione e registro delle attività. La conformità dipende però anche dalle tue procedure: ti consigliamo di verificarle con il tuo consulente privacy.",
  },
];

function DashboardPreview() {
  // Illustrative mock-up rendered in HTML. Numbers are sample data, not customer statistics.
  const bars = [8, 12, 9, 14, 11, 16, 13, 18, 15, 12, 17, 20];
  return (
    <div className="relative mx-auto mt-14 max-w-5xl">
      <div className="overflow-hidden rounded-xl border bg-card shadow-2xl shadow-primary/5">
        <div className="flex items-center gap-1.5 border-b bg-muted/40 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="ml-3 text-xs text-muted-foreground">Dashboard · dati di esempio</span>
        </div>
        <div className="grid grid-cols-[160px_1fr] max-sm:grid-cols-1">
          <div className="hidden border-r bg-sidebar p-3 text-xs sm:block">
            {["Dashboard", "Clienti", "Impianti", "Manutenzioni", "Calendario", "Tecnici", "Importazione CIRCE"].map((n, i) => (
              <div key={n} className={cn("mb-0.5 rounded px-2 py-1.5", i === 0 ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground")}>{n}</div>
            ))}
          </div>
          <div className="p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ["Impianti registrati", "1.284"],
                ["In scadenza questo mese", "96"],
                ["Manutenzioni scadute", "23"],
                ["Appuntamenti (14 giorni)", "41"],
              ].map(([l, v], i) => (
                <div key={l} className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground">{l}</p>
                  <p className={cn("mt-1 text-lg font-semibold tabular", i === 2 && "text-destructive")}>{v}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1.4fr_1fr]">
              <div className="rounded-lg border p-3">
                <p className="mb-3 text-[11px] font-medium">Attività di manutenzione mensile</p>
                <div className="flex h-28 items-end gap-1.5">
                  {bars.map((h, i) => (
                    <div key={i} className="flex-1 rounded-t bg-primary/80" style={{ height: `${h * 5}%` }} />
                  ))}
                </div>
              </div>
              <div className="rounded-lg border p-3 text-[11px]">
                <p className="mb-2 font-medium">Scadenze urgenti</p>
                {[
                  ["Rossi M.", "Caldaia a condensazione", "Scaduta"],
                  ["Cond. Aurora", "Sistema ibrido", "In scadenza"],
                  ["Bianchi L.", "Pompa di calore", "In scadenza"],
                  ["Verdi S.", "Climatizzatore", "Da contattare"],
                ].map(([n, t, s]) => (
                  <div key={n} className="flex items-center justify-between border-t py-1.5 first:border-0">
                    <span><span className="font-medium">{n}</span> <span className="text-muted-foreground">· {t}</span></span>
                    <span className={cn("rounded px-1.5 py-0.5", s === "Scaduta" ? "bg-destructive/10 text-destructive" : s === "In scadenza" ? "bg-warning/15" : "bg-accent")}>{s}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">Anteprima illustrativa con dati fittizi.</p>
    </div>
  );
}

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ error_code?: string; code?: string }> }) {
  const sp = await searchParams;
  // Supabase falls back to the Site URL when an email link fails or the redirect URL is not allowed.
  if (sp.error_code) redirect("/login?errore=link");
  if (sp.code) redirect(`/auth/callback?code=${encodeURIComponent(sp.code)}&next=/onboarding`);
  return (
    <>
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklab,var(--primary)_10%,transparent),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24">
          <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground">
            <FileUp className="size-3.5 text-primary" /> Importazione dei file XML del catasto CIRCE inclusa
          </p>
          <h1 className="mx-auto max-w-3xl text-balance text-4xl font-semibold tracking-tight sm:text-5xl">Non perdere più una manutenzione.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-balance text-lg text-muted-foreground">
            Gestisci clienti, impianti, scadenze e tecnici in un&apos;unica piattaforma. ServiceDue ti aiuta a organizzare il lavoro e aumentare le
            manutenzioni ricorrenti.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" asChild>
              <Link href="/registrati">
                Inizia la prova gratuita <ArrowRight />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#funzionalita">Scopri le funzionalità</a>
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">14 giorni gratuiti · nessuna carta di credito richiesta</p>
          <DashboardPreview />
        </div>
      </section>

      <section id="funzionalita" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Tutto quello che serve a chi fa manutenzione</h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">Pensato per termoidraulici, installatori e centri assistenza di impianti termici e di climatizzazione.</p>
        <div className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-background p-6">
              <f.icon className="size-5 text-primary" />
              <h3 className="mt-4 font-medium">{f.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="circe" className="scroll-mt-20 border-y bg-muted/30">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-primary">Importazione CIRCE</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">I tuoi impianti dal catasto regionale, in pochi minuti</h2>
            <p className="mt-4 text-muted-foreground">
              Esporta i file XML dal catasto degli impianti termici della Regione Veneto (CIRCE) e caricali in ServiceDue, singolarmente o in un
              archivio ZIP. Prima di salvare qualsiasi dato vedi un&apos;anteprima completa.
            </p>
            <ul className="mt-6 grid gap-3 text-sm">
              {[
                [FileUp, "Caricamento multiplo con trascinamento, file XML e archivi ZIP"],
                [GitCompareArrows, "Rilevamento dei duplicati: salta, aggiorna o rivedi le differenze campo per campo"],
                [Users, "Collegamento automatico ai clienti esistenti solo quando codice fiscale o P. IVA coincidono"],
                [Wrench, "Generatori multipli, storico manutenzioni e ultimi controlli di efficienza"],
                [ShieldCheck, "Validazione dei file, protezione da XML e archivi malevoli, report degli errori in Excel"],
              ].map(([Icon, t]) => {
                const I = Icon as typeof FileUp;
                return (
                  <li key={t as string} className="flex gap-3">
                    <I className="mt-0.5 size-4 shrink-0 text-primary" /> <span>{t as string}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="rounded-xl border bg-background p-5 shadow-sm">
            <p className="text-sm font-medium">Anteprima importazione</p>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              {[["Nuovi", "green"], ["Già presenti", "amber"], ["Con errori", "red"]].map(([l, c]) => (
                <div key={l} className="rounded-lg border p-3">
                  <span className={cn("mx-auto mb-1.5 block size-2 rounded-full", c === "green" ? "bg-success" : c === "amber" ? "bg-warning" : "bg-destructive")} />
                  {l}
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-lg border text-xs">
              {[
                ["VEN•••01", "Caldaia a condensazione", "Nuovo"],
                ["VEN•••02", "Pompa di calore", "Aggiorna 2 campi"],
                ["VEN•••03", "Sistema ibrido", "Salta"],
              ].map(([c, t, a]) => (
                <div key={c} className="flex items-center justify-between border-b px-3 py-2.5 last:border-0">
                  <span className="font-mono">{c}</span>
                  <span className="text-muted-foreground">{t}</span>
                  <span className="rounded bg-accent px-1.5 py-0.5 text-accent-foreground">{a}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              La mappatura dei campi si configura sui file XML reali: se il tracciato cambia, la adegui senza attendere aggiornamenti.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Più manutenzioni ricorrenti, meno telefonate perse</h2>
            <p className="mt-3 text-muted-foreground">
              Ogni manutenzione completata genera automaticamente la scadenza successiva. Nessun cliente resta indietro.
            </p>
          </div>
          <ul className="grid gap-3">
            {BENEFITS.map((b) => (
              <li key={b} className="flex gap-3 rounded-lg border p-4 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" /> {b}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="prezzi" className="scroll-mt-20 border-t bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Prezzi semplici</h2>
          <p className="mt-2 text-center text-muted-foreground">Prezzi mensili IVA esclusa. Con la fatturazione annuale paghi 10 mesi invece di 12.</p>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {(Object.keys(PLANS) as PlanTier[]).map((t) => {
              const p = PLANS[t];
              return (
                <div key={t} className={cn("flex flex-col rounded-xl border bg-background p-6", t === "professional" && "border-primary shadow-lg shadow-primary/10")}>
                  <p className="font-medium">{p.name}</p>
                  <p className="mt-3">
                    <span className="text-4xl font-semibold tracking-tight">€{p.monthlyPrice}</span>
                    <span className="text-sm text-muted-foreground">/mese</span>
                  </p>
                  <ul className="mt-6 grid flex-1 content-start gap-2 text-sm">
                    {p.highlights.map((h) => (
                      <li key={h} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" /> {h}
                      </li>
                    ))}
                  </ul>
                  <Button className="mt-6" variant={t === "professional" ? "default" : "outline"} asChild>
                    <Link href="/registrati">Inizia la prova gratuita</Link>
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="mt-12 overflow-x-auto rounded-xl border bg-background">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-3 font-medium">Confronto</th>
                  {(Object.keys(PLANS) as PlanTier[]).map((t) => (
                    <th key={t} className="p-3 text-center font-medium">{PLANS[t].name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b">
                  <td className="p-3">Impianti</td>
                  {(Object.keys(PLANS) as PlanTier[]).map((t) => (
                    <td key={t} className="p-3 text-center tabular">{PLANS[t].maxSystems.toLocaleString("it-IT")}</td>
                  ))}
                </tr>
                <tr className="border-b">
                  <td className="p-3">Utenti</td>
                  {(Object.keys(PLANS) as PlanTier[]).map((t) => (
                    <td key={t} className="p-3 text-center tabular">{PLANS[t].maxUsers}</td>
                  ))}
                </tr>
                {COMPARE.map((f) => (
                  <tr key={f} className="border-b last:border-0">
                    <td className="p-3">{FEATURE_LABELS[f]}</td>
                    {(Object.keys(PLANS) as PlanTier[]).map((t) => (
                      <td key={t} className="p-3 text-center">
                        {PLANS[t].features.includes(f) ? <Check className="mx-auto size-4 text-primary" aria-label="Incluso" /> : <X className="mx-auto size-4 text-muted-foreground/50" aria-label="Non incluso" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-center text-xs text-muted-foreground">Messaggi SMS e WhatsApp, quando disponibili, sono addebitati a consumo e separatamente.</p>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-20 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Domande frequenti</h2>
        <div className="mt-8 divide-y rounded-xl border">
          {FAQ.map((f) => (
            <details key={f.q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {f.q}
                <span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-sm text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto max-w-6xl px-4 py-20 text-center sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Prova ServiceDue con i tuoi impianti</h2>
          <p className="mt-2 text-muted-foreground">Importa i file CIRCE o inserisci i primi clienti: in pochi minuti vedi le tue scadenze.</p>
          <Button size="lg" className="mt-6" asChild>
            <Link href="/registrati">Inizia la prova gratuita <ArrowRight /></Link>
          </Button>
        </div>
      </section>
    </>
  );
}
