# ServiceDue

Gestionale SaaS multi-azienda per la manutenzione di impianti termici e di climatizzazione, pensato per installatori, termoidraulici e centri assistenza italiani.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · componenti in stile shadcn/ui (Radix) · Lucide · Supabase (Postgres, Auth, Storage, RLS) · Stripe · Resend · Recharts · compatibile Vercel.

---

## Stato delle funzionalità

| Area | Stato |
|---|---|
| Registrazione, verifica email, login, recupero password, onboarding azienda | ✅ |
| Multi-tenant con Row Level Security (isolamento verificato da test) | ✅ |
| Ruoli: titolare, amministratore, ufficio, tecnico + inviti | ✅ |
| Dashboard con metriche e grafici calcolati dal database | ✅ |
| Clienti: CRUD, ricerca, archivio, export CSV/Excel, immobili multipli, consensi, export GDPR, anonimizzazione/eliminazione | ✅ |
| Impianti: 8 categorie, generatori multipli, documenti, controlli di efficienza separati dalla manutenzione | ✅ |
| **Importazione XML CIRCE**: XML/ZIP multipli, drag & drop, avanzamento, validazione, anteprima, duplicati (salta/aggiorna/rivedi), mappatura configurabile, storico, errori, export | ✅ |
| Manutenzioni: stati, filtri (date, comune, CAP, zona, tipologia, tecnico), assegnazione massiva, completamento con calcolo della scadenza successiva, export | ✅ |
| Calendario giorno/settimana/mese, drag & drop, colori per tecnico, blocco sovrapposizioni (vincolo DB) | ✅ |
| Link pubblico di prenotazione | ✅ |
| Promemoria email (Resend): calendario configurabile, modelli con variabili, log, retry, anti-duplicato, consensi | ✅ |
| Vista mobile tecnico (appuntamenti, chiamata, navigazione, chiusura intervento con foto) | ✅ |
| Documenti (PDF/XML/immagini) con URL firmati | ✅ |
| Report (ricavi mensili/annuali, tecnici, fidelizzazione, tipologie, opportunità) + export | ✅ |
| Abbonamenti Stripe (Checkout, Customer Portal, webhook firmato, limiti di piano lato server **e** DB) | ✅ |
| Impostazioni azienda, periodicità, listino, orari, promemoria, notifiche, conservazione dati, registro attività | ✅ |
| Landing page italiana, privacy e termini (segnaposto da far redigere a un legale) | ✅ |
| Interfaccia inglese | ⚠️ parziale: menu, intestazioni e dashboard. Il resto è in italiano |
| WhatsApp Business / SMS | ⏳ interfaccia pronta, canali **disattivati** finché non si collega un fornitore (Fase 3) |
| Vista mappa e ottimizzazione percorsi | ⏳ Fase 3 (oggi: raggruppamento per zona/comune/CAP, piano Business) |
| Altri catasti regionali | ⏳ Fase 3 (il parser è già agnostico rispetto al tracciato) |

Ogni pulsante visibile esegue un'azione reale; dove una funzione non è disponibile (piano, configurazione mancante) è indicato esplicitamente nell'interfaccia.

---

## Architettura

```
src/
  app/
    (marketing)/          landing, privacy, termini
    (auth)/               login, registrazione, recupero password, onboarding, inviti
    app/                  area riservata (dashboard e sezioni)
    prenota/[slug]/       pagina pubblica di prenotazione
    api/                  upload CIRCE, export, documenti firmati, Stripe, cron
  lib/
    auth.ts               contesto utente/azienda/ruolo/piano + authorize()
    circe/                parser XML sicuro, mappatura, ZIP, duplicati, servizio di import
    reminders/            regole di invio, modelli, worker
    maintenance.ts        regole di scadenza (pure, testate)
    plans.ts              piani e funzionalità
    supabase/             client server/browser/service-role
supabase/
  migrations/             schema, funzioni e trigger, RLS + storage
  seed.sql                dati dimostrativi FITTIZI (solo sviluppo)
tests/                    unit test + test del database (Postgres reale in WASM)
```

**Sicurezza multi-tenant, su due livelli**

1. **Database** – ogni tabella ha `organization_id` e policy RLS (`is_org_member`, `is_org_staff`, `is_org_admin`, ruoli tecnico). Trigger impediscono riferimenti incrociati tra aziende e la modifica di `organization_id`. I limiti di piano (impianti, utenti) sono applicati da trigger. La sovrapposizione degli appuntamenti di un tecnico è impedita da un vincolo `EXCLUDE`.
2. **Server** – ogni server action passa da `authorize({ roles, feature, write })` e valida l'input con zod. Il client service-role è usato solo in webhook, cron e prenotazione pubblica, sempre filtrando per `organization_id`.

**Stati delle manutenzioni** – nel DB sono memorizzati `programmata`, `da_contattare`, `completata`, `annullata`; `in_scadenza` e `scaduta` sono calcolati dalla vista `maintenance_overview` in base alla data (fuso Europe/Rome), quindi non diventano mai obsoleti.

**Periodicità** – ordine di risoluzione: periodicità dell'impianto → periodicità della tipologia (impostazioni) → valore predefinito aziendale. Nessuna periodicità è presentata come obbligo di legge. Se lo storico di un impianto è sconosciuto, la scadenza viene impostata a oggi con stato *Da contattare* invece di inventare una data.

---

## Installazione in locale

Requisiti: Node.js 20+, [Supabase CLI](https://supabase.com/docs/guides/cli) e Docker (per il database locale).

```bash
npm install
cp .env.example .env.local
supabase init            # crea supabase/config.toml (le migrazioni esistenti vengono mantenute)
supabase start           # avvia Postgres/Auth/Storage locali e stampa URL e chiavi
supabase db reset        # applica le migrazioni ed esegue supabase/seed.sql
```

Copia da `supabase start` in `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL` → API URL (es. `http://127.0.0.1:54321`)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` → anon key
- `SUPABASE_SERVICE_ROLE_KEY` → service_role key

```bash
npm run dev               # http://localhost:3000
```

**Accesso demo (solo database locale con seed):** `demo@servicedue.test` / `Demo-ServiceDue-2026!` — azienda fittizia con 42 clienti, ~49 impianti, storico manutenzioni e appuntamenti. Tutti i dati del seed sono inventati.

Le email di Supabase locale (conferma, recupero password) sono visibili in Inbucket: `http://127.0.0.1:54324`.

---

## Configurazione Supabase (cloud)

1. Crea un progetto (consigliata regione UE, es. Francoforte).
2. Applica le migrazioni: `supabase link --project-ref <ref>` e poi `supabase db push`. **Non** eseguire `seed.sql` in produzione.
3. **Authentication → URL Configuration**
   - *Site URL*: `https://tuodominio.it`
   - *Redirect URLs*: `https://tuodominio.it/auth/callback`
4. **Authentication → Providers → Email**: lascia attiva la conferma dell'email.
5. **Authentication → Email templates**: i link puntano già a `{{ .SiteURL }}`/`redirect_to`; personalizza i testi in italiano.
6. **Authentication → SMTP**: configura un SMTP (anche Resend SMTP) per non dipendere dai limiti del mittente predefinito.
7. Lo storage bucket privato `documents` e le relative policy sono creati dalla migrazione `..._rls.sql`.

---

## Variabili d'ambiente

Vedi `.env.example`. Solo le variabili `NEXT_PUBLIC_*` arrivano al browser; `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_*`, `RESEND_API_KEY`, `CRON_SECRET` restano lato server.

| Variabile | Obbligatoria | Note |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | sì | URL pubblico, senza `/` finale |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | sì | |
| `SUPABASE_SERVICE_ROLE_KEY` | sì | webhook, cron, prenotazioni pubbliche, rate limiting |
| `RESEND_API_KEY`, `EMAIL_FROM` | per promemoria e inviti | `EMAIL_FROM` su dominio verificato |
| `CRON_SECRET` | per i job pianificati | stringa casuale ≥ 16 caratteri |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*` | per vendere abbonamenti | |

Senza Stripe/Resend l'app funziona: i pulsanti di acquisto e l'invio email mostrano chiaramente che il servizio non è configurato.

---

## Stripe

1. Crea 3 prodotti (Starter, Professional, Business) con prezzi ricorrenti in EUR: mensile (19/39/79) e annuale (190/390/790), IVA gestita secondo la tua configurazione fiscale (Stripe Tax consigliato).
2. Copia gli ID prezzo nelle 6 variabili `STRIPE_PRICE_*`.
3. **Webhook** → endpoint `https://tuodominio.it/api/stripe/webhook`, eventi:
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`. Copia il *signing secret* in `STRIPE_WEBHOOK_SECRET`.
4. **Customer Portal**: attiva cambio piano (con i 6 prezzi), annullamento e aggiornamento metodo di pagamento.
5. In locale: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

Prova gratuita: 14 giorni senza carta, con funzioni Professional. Se l'utente si abbona prima della fine, i giorni rimanenti vengono mantenuti. A prova scaduta senza abbonamento l'account passa in sola lettura (applicato anche dai trigger del database).

---

## Resend e promemoria

1. Verifica il dominio su Resend e imposta `EMAIL_FROM="Nome <promemoria@tuodominio.it>"`.
2. Le email partono con il nome dell'azienda cliente come mittente visualizzato e la sua email come *reply-to*.
3. Calendario predefinito: 30 e 7 giorni prima, il giorno stesso, 15 giorni dopo (modificabile in *Impostazioni → Promemoria*).
4. Anti-duplicato: vincolo univoco (scadenza, offset, canale). Retry: fino a 3 tentativi (1 h, 6 h, 24 h). Se è già fissato un appuntamento il promemoria non viene inviato.
5. I promemoria sono comunicazioni di **servizio**: non partono se il cliente le ha rifiutate o non vuole essere contattato via email. Le comunicazioni **marketing** richiedono il consenso esplicito registrato.
6. Piano Starter: invio manuale dalla scheda impianto. Professional e Business: invio automatico giornaliero.

### Canali WhatsApp e SMS

`src/lib/channels.ts` definisce l'interfaccia `ChannelProvider`. I canali WhatsApp/SMS sono deliberatamente disattivati: per attivarli implementa `send()` per il tuo fornitore (es. WhatsApp Cloud API con template approvati, o un provider SMS), registra `cost_cents` per ogni messaggio e abilita le relative opzioni nelle impostazioni. I costi dei messaggi sono tracciati in `communication_logs.cost_cents` e mostrati separatamente.

---

## Importazione CIRCE

Il tracciato XML di CIRCE **non è codificato** nell'applicazione. Il parser:

- rifiuta `DOCTYPE`/`ENTITY` (protezione XXE e "billion laughs"), non risolve entità, limita dimensione e profondità;
- ignora i prefissi di namespace e le maiuscole, gestisce ISO-8859-1, campi mancanti, generatori multipli e file malformati (con numero di riga);
- per gli ZIP accetta solo `.xml`, rifiuta percorsi con `..`, limita numero di file, dimensioni decompresse e rapporto di compressione.

**Prima importazione con file reali**

1. Carica 1–2 file reali in *Importazione CIRCE*.
2. Apri la scheda **Mappatura campi**: a destra vedi tutti i percorsi trovati nei file con valori di esempio.
3. Correggi i percorsi (sintassi: `//Elemento` a qualsiasi profondità, `Padre/Figlio` relativo all'impianto, `@attributo`, più alternative separate da virgola).
4. *Applica e salva come predefinita*: tutte le importazioni successive useranno questa mappatura.

La mappatura predefinita (`src/lib/circe/mapping.ts`) contiene solo ipotesi di nomi comuni ed è esplicitamente da verificare. Il file `tests/fixtures/circe-esempio-fittizio.xml` è un esempio **inventato** usato dai test, non un tracciato ufficiale.

Abbinamento clienti: automatico solo su codice fiscale o partita IVA; email o nome+comune sono solo suggerimenti da confermare. I duplicati di impianto (codice CIRCE, codice catasto, marca+matricola) sono impostati su *Salta*: nessun dato esistente viene sovrascritto senza una scelta esplicita.

---

## Job pianificati

Definiti in `vercel.json` (Vercel li chiama con `Authorization: Bearer $CRON_SECRET`):

| Percorso | Quando | Cosa fa |
|---|---|---|
| `/api/cron/reminders` | ogni giorno 07:00 UTC | invia i promemoria e i retry |
| `/api/cron/retention` | domenica 02:30 UTC | applica i periodi di conservazione di registro comunicazioni e registro attività |

Su altre piattaforme chiama gli stessi URL con lo stesso header.

---

## Deploy su Vercel

1. Importa il repository in Vercel (framework Next.js rilevato automaticamente).
2. Imposta tutte le variabili d'ambiente (Production e Preview).
3. Esegui `supabase db push` sul progetto di produzione.
4. Configura dominio, *Site URL* e *Redirect URLs* di Supabase, webhook Stripe e dominio Resend.
5. Verifica dopo il deploy: registrazione → email di conferma → onboarding → creazione cliente/impianto → importazione di un XML → completamento manutenzione → checkout Stripe in modalità test.

Nota: la durata massima delle funzioni dipende dal piano Vercel (il cron dei promemoria dichiara `maxDuration = 300`).

---

## Test

```bash
npm test            # 69 test
npm run typecheck
npm run build
```

- `tests/db/database.test.ts` esegue **le migrazioni e il seed reali** in Postgres (PGlite/WASM) con stub minimi degli schemi `auth` e `storage` e verifica: isolamento RLS tra aziende, rifiuto dei riferimenti incrociati, permessi del ruolo tecnico, completamento manutenzione e scadenza successiva, stati derivati, blocco delle sovrapposizioni, limiti di piano e prova scaduta, rate limiter, audit log.
- `tests/circe.test.ts`: parser, XXE, file malformati, namespace, mappature personalizzate, duplicati, abbinamento clienti, sicurezza ZIP.
- `tests/maintenance.test.ts`, `tests/reminders.test.ts`: regole di scadenza, date e fuso orario, codice fiscale/P. IVA, promemoria, consensi, modelli, export, piani, calendario, file.

Non coperti da test automatici: i flussi che richiedono servizi esterni reali (Supabase Auth, Storage, Stripe, Resend) e l'interfaccia autenticata end-to-end. Vanno verificati con la checklist di deploy sopra.

---

## Sicurezza e GDPR

Implementato: autenticazione Supabase con verifica email, RLS su tutte le tabelle, validazione server-side (zod), rate limiting su login/registrazione/recupero password/prenotazioni/import/export (in Postgres, valido tra istanze serverless), audit log automatico via trigger, upload con verifica dei *magic bytes*, URL firmati di 60 secondi per i documenti, verifica della firma del webhook Stripe, confronto in tempo costante del segreto cron, header di sicurezza HTTP, protezione da formula injection negli export, registro dei consensi append-only, esportazione dei dati del cliente (JSON), anonimizzazione ed eliminazione, periodi di conservazione configurabili.

Queste funzioni **non rendono di per sé conforme al GDPR**: servono informative, basi giuridiche, accordo di nomina a responsabile (art. 28) con le aziende clienti, registro dei trattamenti e valutazione dei sub-responsabili (Supabase, Vercel, Stripe, Resend). Le pagine privacy e termini sono segnaposto da completare con un legale.

---

## Roadmap (Fase 3)

- Integrazione WhatsApp Business Cloud API e SMS con addebito a consumo
- Vista mappa (geocodifica degli immobili) e ottimizzazione dei percorsi
- Altri catasti regionali (CURIT, CIT, …) tramite nuove mappature
- Traduzione inglese completa
- Analisi avanzate e previsioni
