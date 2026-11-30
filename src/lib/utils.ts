import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function customerDisplayName(c: {
  first_name?: string | null;
  last_name?: string | null;
  company_name?: string | null;
}): string {
  if (c.company_name) return c.company_name;
  return [c.first_name, c.last_name].filter(Boolean).join(" ") || "—";
}

/**
 * Sanitise user input for use inside a PostgREST `ilike`/`or` filter value: removes wildcard and
 * filter-syntax characters so the input can only ever be a literal substring.
 */
export function escapeIlike(input: string): string {
  return input.replace(/[\\%_,()"'*:]/g, " ").replace(/\s+/g, " ").trim();
}

export function appUrl(path = ""): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}
