/** Italian/European formatting helpers. All dates are rendered in Europe/Rome. */
export const TIMEZONE = "Europe/Rome";

const dateFmt = new Intl.DateTimeFormat("it-IT", { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("it-IT", {
  timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const timeFmt = new Intl.DateTimeFormat("it-IT", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" });
const eurFmt = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
const eurFmt0 = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat("it-IT");

/** Parse "YYYY-MM-DD" as a calendar date (no timezone shift). */
function parseDateOnly(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
}

/** DD/MM/YYYY. Accepts "YYYY-MM-DD" (calendar date) or ISO timestamps. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  if (typeof value === "string") {
    const d = parseDateOnly(value);
    if (d) {
      const [y, mo, da] = value.split("-");
      return `${da}/${mo}/${y}`;
    }
    const t = new Date(value);
    return Number.isNaN(t.getTime()) ? "—" : dateFmt.format(t);
  }
  return dateFmt.format(value);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(d.getTime()) ? "—" : dateTimeFmt.format(d).replace(",", "");
}

export function formatTime(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return timeFmt.format(d);
}

export function formatEUR(value: number | string | null | undefined, opts: { decimals?: boolean } = {}): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "—";
  return (opts.decimals === false ? eurFmt0 : eurFmt).format(n);
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return numFmt.format(value);
}

/** Today's calendar date in Rome as YYYY-MM-DD. */
export function romeToday(now: Date = new Date()): string {
  return romeDateString(now);
}

export function romeDateString(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Offset in minutes of Europe/Rome from UTC at the given instant (60 or 120). */
export function romeOffsetMinutes(d: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUTC - Math.floor(d.getTime() / 60000) * 60000) / 60000);
}

/** Convert a Rome wall-clock "YYYY-MM-DD" + "HH:MM" into a UTC Date. DST-safe. */
export function romeLocalToUtc(date: string, time: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  const offset1 = romeOffsetMinutes(guess);
  const candidate = new Date(guess.getTime() - offset1 * 60000);
  const offset2 = romeOffsetMinutes(candidate);
  return offset1 === offset2 ? candidate : new Date(guess.getTime() - offset2 * 60000);
}

/** Rome wall-clock HH:MM for an instant. */
export function romeTimeString(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

export function addDays(date: string, days: number): string {
  const d = parseDateOnly(date)!;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  const da = parseDateOnly(a)!;
  const db = parseDateOnly(b)!;
  return Math.round((da.getTime() - db.getTime()) / 86_400_000);
}

/** Parse Italian DD/MM/YYYY (or ISO) into YYYY-MM-DD. Returns null if invalid. */
export function parseItalianDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = String(input).trim();
  let y: number, m: number, d: number;
  let match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (match) {
    d = +match[1]; m = +match[2]; y = +match[3];
  } else if ((match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s))) {
    y = +match[1]; m = +match[2]; d = +match[3];
  } else {
    return null;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export const MONTHS_IT = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];
export const MONTHS_IT_LONG = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre",
];
export const WEEKDAYS_IT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
