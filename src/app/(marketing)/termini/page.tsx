import type { Metadata } from "next";

export const metadata: Metadata = { title: "Termini e condizioni" };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <div className="mb-8 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
        <strong>Segnaposto.</strong> Condizioni generali da redigere con un legale prima della commercializzazione.
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">Termini e condizioni</h1>
      <div className="mt-6 grid gap-4 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">1. Oggetto del servizio</h2>
        <p>[Descrizione del servizio ServiceDue in modalità SaaS.]</p>
        <h2 className="text-base font-semibold text-foreground">2. Prova gratuita, abbonamenti e rinnovi</h2>
        <p>[Durata della prova (14 giorni), piani, rinnovo automatico, recesso, rimborsi, variazioni di prezzo.]</p>
        <h2 className="text-base font-semibold text-foreground">3. Costi dei messaggi</h2>
        <p>[I messaggi SMS/WhatsApp sono addebitati separatamente a consumo.]</p>
        <h2 className="text-base font-semibold text-foreground">4. Obblighi del cliente</h2>
        <p>[Correttezza dei dati inseriti, basi giuridiche per i dati dei propri clienti, uso lecito delle comunicazioni.]</p>
        <h2 className="text-base font-semibold text-foreground">5. Limitazioni di responsabilità</h2>
        <p>
          [ServiceDue è uno strumento organizzativo: la determinazione delle periodicità di manutenzione e degli obblighi normativi resta in capo
          all&apos;azienda utilizzatrice.]
        </p>
        <h2 className="text-base font-semibold text-foreground">6. Legge applicabile e foro competente</h2>
        <p>[...]</p>
      </div>
    </article>
  );
}
