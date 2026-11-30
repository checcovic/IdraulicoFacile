import type { Metadata } from "next";

export const metadata: Metadata = { title: "Informativa privacy" };

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <div className="mb-8 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
        <strong>Segnaposto.</strong> Questo testo è un modello da completare e far verificare da un consulente legale/privacy prima della messa in
        produzione. Non costituisce un&apos;informativa valida.
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">Informativa privacy</h1>
      <div className="mt-6 grid gap-4 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">1. Titolare del trattamento</h2>
        <p>[Ragione sociale, indirizzo, P. IVA e contatti del fornitore del servizio ServiceDue]. Eventuale DPO: [contatto].</p>
        <h2 className="text-base font-semibold text-foreground">2. Ruoli</h2>
        <p>
          Per i dati dei clienti finali inseriti dalle aziende utilizzatrici, l&apos;azienda utilizzatrice è titolare del trattamento e il fornitore di
          ServiceDue agisce come responsabile ai sensi dell&apos;art. 28 GDPR, sulla base di un accordo sul trattamento dei dati [da allegare].
        </p>
        <h2 className="text-base font-semibold text-foreground">3. Dati trattati e finalità</h2>
        <p>[Dati di registrazione, dati di fatturazione, dati di utilizzo; finalità e basi giuridiche per ciascuna categoria.]</p>
        <h2 className="text-base font-semibold text-foreground">4. Sub-responsabili</h2>
        <p>[Elenco: es. hosting e database (Supabase), hosting applicativo (Vercel), pagamenti (Stripe), invio email (Resend), con indicazione delle sedi e delle garanzie per eventuali trasferimenti extra-UE.]</p>
        <h2 className="text-base font-semibold text-foreground">5. Conservazione</h2>
        <p>[Tempi di conservazione per categoria di dati.]</p>
        <h2 className="text-base font-semibold text-foreground">6. Diritti degli interessati</h2>
        <p>[Accesso, rettifica, cancellazione, limitazione, portabilità, opposizione, reclamo al Garante; modalità di esercizio.]</p>
      </div>
    </article>
  );
}
