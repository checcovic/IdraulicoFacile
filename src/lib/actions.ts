import "server-only";
import { ZodError } from "zod";
import { ActionError } from "@/lib/auth";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

const DB_ERRORS: Record<string, string> = {
  PLAN_LIMIT_SYSTEMS: "Hai raggiunto il numero massimo di impianti previsto dal tuo piano.",
  PLAN_LIMIT_USERS: "Hai raggiunto il numero massimo di utenti previsto dal tuo piano.",
  SUBSCRIPTION_INACTIVE: "Il periodo di prova è terminato o l'abbonamento non è attivo.",
  CROSS_TENANT_REFERENCE: "Riferimento non valido.",
  LAST_OWNER: "L'organizzazione deve avere almeno un titolare.",
  FORBIDDEN: "Non hai i permessi per questa operazione.",
  ALREADY_CLOSED: "Questa manutenzione è già chiusa.",
  INVALID_DATE: "Data non valida.",
  INVITATION_INVALID: "Invito non valido o scaduto.",
  INVITATION_EMAIL_MISMATCH: "L'invito è destinato a un altro indirizzo email.",
  TOO_MANY_ORGANIZATIONS: "Hai già creato il numero massimo di aziende.",
  appointments_no_technician_overlap: "Il tecnico ha già un appuntamento in questa fascia oraria.",
  maintenance_one_open_per_system: "Esiste già una scadenza aperta per questo impianto.",
  systems_circe_code_uniq: "Esiste già un impianto con questo codice CIRCE.",
  organizations_slug_key: "Questo indirizzo è già in uso: scegline un altro.",
  NOT_AUTHENTICATED: "Sessione scaduta. Accedi di nuovo.",
  PGRST202: "Il database online non è aggiornato: ricarica lo schema API in Supabase.",
  PGRST205: "Il database online non è aggiornato: ricarica lo schema API in Supabase.",
  "row-level security": "Non hai i permessi per questa operazione.",
};

export function friendlyError(err: unknown): string {
  if (err instanceof ActionError) return err.message;
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return first ? `${first.path.join(".") ? first.path.join(".") + ": " : ""}${first.message}` : "Dati non validi.";
  }
  const text =
    typeof err === "object" && err !== null
      ? [
          (err as { message?: string }).message,
          (err as { details?: string }).details,
          (err as { hint?: string }).hint,
          (err as { code?: string }).code,
        ]
          .filter(Boolean)
          .join(" ")
      : String(err);
  for (const [needle, message] of Object.entries(DB_ERRORS)) {
    if (text.includes(needle)) return message;
  }
  console.error("[action]", err);
  // A short technical reference (Postgres/PostgREST error code) helps support without exposing data.
  const code = typeof err === "object" && err !== null ? (err as { code?: string }).code : undefined;
  const ref = code && /^[A-Z0-9]{3,10}$/.test(code) ? ` (codice ${code})` : "";
  return `Si è verificato un errore imprevisto${ref}. Riprova.`;
}

/** Wraps a server action body so it always returns a serialisable ActionResult. */
export async function runAction<T>(fn: () => Promise<T | ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const result = await fn();
    if (result && typeof result === "object" && "ok" in (result as object)) return result as ActionResult<T>;
    return { ok: true, data: result as T };
  } catch (err) {
    // Let Next.js redirects/notFound propagate.
    if (err && typeof err === "object" && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_")) {
      throw err;
    }
    return { ok: false, error: friendlyError(err) };
  }
}

/**
 * Throw when a Supabase call failed. `.single()` already errors when no row matches; for
 * mutations without `.select()` the (null) return value is simply not used.
 */
export function check<T>(res: { data: T; error: unknown }): NonNullable<T> {
  if (res.error) throw res.error;
  return res.data as NonNullable<T>;
}
