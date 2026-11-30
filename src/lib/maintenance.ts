/**
 * Maintenance scheduling rules (pure functions, shared by server code and tests).
 *
 * IMPORTANT: ServiceDue never assumes a legal interval. The interval for each system is resolved as:
 *   1. the system's own interval (manufacturer instructions / installer's assessment),
 *   2. the organization's interval for that system category,
 *   3. the organization's default interval.
 * The database function complete_maintenance() applies the same order.
 */
import { addDays } from "@/lib/format";
import type { EffectiveMaintenanceStatus, StoredMaintenanceStatus } from "@/lib/domain";

export interface IntervalSettings {
  default_maintenance_interval_months: number;
  interval_by_category: Record<string, number | string | null | undefined>;
}

export function resolveIntervalMonths(
  system: { maintenance_interval_months?: number | null; category: string },
  settings: IntervalSettings,
): number {
  if (system.maintenance_interval_months && system.maintenance_interval_months > 0) return system.maintenance_interval_months;
  const byCat = Number(settings.interval_by_category?.[system.category]);
  if (Number.isFinite(byCat) && byCat > 0) return byCat;
  return settings.default_maintenance_interval_months > 0 ? settings.default_maintenance_interval_months : 12;
}

/** Adds calendar months to a YYYY-MM-DD date, clamping to month end (same as Postgres). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const targetMonthIndex = m - 1 + months;
  const ty = y + Math.floor(targetMonthIndex / 12);
  const tm = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const td = Math.min(d, lastDay);
  return `${ty}-${String(tm + 1).padStart(2, "0")}-${String(td).padStart(2, "0")}`;
}

export function nextDueAfterCompletion(completedOn: string, intervalMonths: number): string {
  return addMonths(completedOn, intervalMonths);
}

/**
 * First deadline for a newly registered system.
 * - explicit next date wins;
 * - otherwise last maintenance + interval;
 * - otherwise installation + interval if still in the future;
 * - otherwise the history is unknown: due today and flagged "da_contattare".
 */
export function initialDeadline(
  input: { next_maintenance_date?: string | null; last_maintenance_date?: string | null; installation_date?: string | null },
  intervalMonths: number,
  today: string,
): { due_date: string; status: StoredMaintenanceStatus } {
  if (input.next_maintenance_date) return { due_date: input.next_maintenance_date, status: "programmata" };
  if (input.last_maintenance_date) return { due_date: addMonths(input.last_maintenance_date, intervalMonths), status: "programmata" };
  if (input.installation_date) {
    const due = addMonths(input.installation_date, intervalMonths);
    if (due >= today) return { due_date: due, status: "programmata" };
  }
  return { due_date: today, status: "da_contattare" };
}

/** Mirrors the SQL view maintenance_overview.effective_status. */
export function effectiveStatus(
  record: { status: StoredMaintenanceStatus; due_date: string },
  today: string,
  dueSoonDays: number,
): EffectiveMaintenanceStatus {
  if (record.status === "completata" || record.status === "annullata") return record.status;
  if (record.due_date < today) return "scaduta";
  if (record.status === "da_contattare") return "da_contattare";
  if (record.due_date <= addDays(today, dueSoonDays)) return "in_scadenza";
  return "programmata";
}
