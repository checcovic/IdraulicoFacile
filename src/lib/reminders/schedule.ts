/** Reminder scheduling rules (pure). */
import { addDays } from "@/lib/format";

export const DEFAULT_OFFSETS = [30, 7, 0, -15];
/** How many days late a reminder may still be sent (tolerates a missed cron run). */
export const CATCH_UP_DAYS = 2;
export const MAX_ATTEMPTS = 3;
const BACKOFF_MINUTES = [60, 6 * 60, 24 * 60];

export interface OpenDeadline {
  id: string;
  due_date: string;
}

/** Reminders that should exist today for the given open deadlines. */
export function dueReminders(deadlines: OpenDeadline[], offsets: number[], today: string): { recordId: string; offset: number; scheduledFor: string }[] {
  const out: { recordId: string; offset: number; scheduledFor: string }[] = [];
  const uniqueOffsets = [...new Set(offsets)].filter((o) => Number.isInteger(o) && o >= -90 && o <= 180);
  for (const d of deadlines) {
    // Only the most relevant reminder per deadline per run (avoid sending "30 days" and "7 days" together after a gap).
    let best: { offset: number; scheduledFor: string } | null = null;
    for (const offset of uniqueOffsets) {
      const scheduledFor = addDays(d.due_date, -offset);
      if (scheduledFor <= today && scheduledFor >= addDays(today, -CATCH_UP_DAYS)) {
        if (!best || scheduledFor > best.scheduledFor) best = { offset, scheduledFor };
      }
    }
    if (best) out.push({ recordId: d.id, ...best });
  }
  return out;
}

export function nextAttemptAt(attempts: number, now: Date = new Date()): Date | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  const minutes = BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)] ?? 60;
  return new Date(now.getTime() + minutes * 60_000);
}

export interface Recipient {
  email: string | null;
  pref_email: boolean;
  service_comms_opt_out: boolean;
  archived_at: string | null;
}

/** Service reminders: sent unless the customer opted out. Marketing would require explicit consent. */
export function emailEligibility(c: Recipient, purpose: "service" | "marketing", marketingConsent = false): { ok: true } | { ok: false; reason: string } {
  if (c.archived_at) return { ok: false, reason: "Cliente archiviato" };
  if (!c.email) return { ok: false, reason: "Email del cliente mancante" };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) return { ok: false, reason: "Email del cliente non valida" };
  if (!c.pref_email) return { ok: false, reason: "Il cliente non desidera essere contattato via email" };
  if (purpose === "service" && c.service_comms_opt_out) return { ok: false, reason: "Il cliente ha rifiutato i promemoria di servizio" };
  if (purpose === "marketing" && !marketingConsent) return { ok: false, reason: "Manca il consenso alle comunicazioni commerciali" };
  return { ok: true };
}
