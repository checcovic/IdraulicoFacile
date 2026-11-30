/** Calendar range helpers (pure; dates are Rome calendar dates as YYYY-MM-DD). */
import { addDays } from "@/lib/format";

export type CalendarView = "mese" | "settimana" | "giorno";

/** ISO weekday 1 (Mon) … 7 (Sun) for a YYYY-MM-DD date. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function startOfWeek(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

export function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function daysInMonth(date: string): number {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Visible days for a view (month view pads to full weeks). */
export function visibleDays(view: CalendarView, anchor: string): string[] {
  if (view === "giorno") return [anchor];
  if (view === "settimana") {
    const start = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const first = startOfMonth(anchor);
  const gridStart = startOfWeek(first);
  const last = addDays(first, daysInMonth(anchor) - 1);
  const gridEnd = addDays(startOfWeek(last), 6);
  const out: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) out.push(d);
  return out;
}

export function shiftAnchor(view: CalendarView, anchor: string, dir: 1 | -1): string {
  if (view === "giorno") return addDays(anchor, dir);
  if (view === "settimana") return addDays(anchor, 7 * dir);
  const [y, m] = anchor.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + dir, 1));
  return target.toISOString().slice(0, 10);
}

/** Assigns side-by-side columns to overlapping intervals (greedy). */
export function layoutOverlaps<T extends { start: number; end: number }>(items: T[]): (T & { col: number; cols: number })[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const result: (T & { col: number; cols: number })[] = [];
  let cluster: (T & { col: number; cols: number })[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    cluster.forEach((c) => (c.cols = cols));
    result.push(...cluster);
    cluster = [];
  };
  for (const it of sorted) {
    if (it.start >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((c) => c.end > it.start).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...it, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  if (cluster.length) flush();
  return result;
}
