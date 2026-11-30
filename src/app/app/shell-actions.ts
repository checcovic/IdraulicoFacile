"use server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/auth";
import { customerDisplayName, escapeIlike } from "@/lib/utils";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { SYSTEM_CATEGORY_LABELS, type SystemCategory } from "@/lib/domain";

export interface SearchHit {
  type: "customer" | "system";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

export async function globalSearch(query: string): Promise<SearchHit[]> {
  const ctx = await getContext();
  if (!ctx) return [];
  const q = escapeIlike(String(query).slice(0, 80));
  if (q.length < 2) return [];
  const supabase = await createClient();
  const like = `%${q}%`;

  const [customers, systems] = await Promise.all([
    supabase
      .from("customers")
      .select("id, first_name, last_name, company_name, municipality, tax_code")
      .eq("organization_id", ctx.org.id)
      .is("archived_at", null)
      .or(
        `last_name.ilike.${like},first_name.ilike.${like},company_name.ilike.${like},tax_code.ilike.${like},vat_number.ilike.${like},email.ilike.${like},municipality.ilike.${like},mobile.ilike.${like},phone.ilike.${like}`,
      )
      .limit(8),
    supabase
      .from("systems")
      .select("id, category, manufacturer, model, serial_number, circe_code, customers(first_name, last_name, company_name)")
      .eq("organization_id", ctx.org.id)
      .is("archived_at", null)
      .or(`circe_code.ilike.${like},serial_number.ilike.${like},manufacturer.ilike.${like},model.ilike.${like},regional_code.ilike.${like}`)
      .limit(8),
  ]);

  const hits: SearchHit[] = [];
  for (const c of customers.data ?? []) {
    hits.push({
      type: "customer",
      id: c.id,
      title: customerDisplayName(c),
      subtitle: [c.municipality, c.tax_code].filter(Boolean).join(" · "),
      href: `/app/clienti/${c.id}`,
    });
  }
  for (const s of systems.data ?? []) {
    const owner = s.customers as unknown as { first_name: string | null; last_name: string | null; company_name: string | null } | null;
    hits.push({
      type: "system",
      id: s.id,
      title: [s.manufacturer, s.model].filter(Boolean).join(" ") || SYSTEM_CATEGORY_LABELS[s.category as SystemCategory],
      subtitle: [owner ? customerDisplayName(owner) : null, s.circe_code ? `CIRCE ${s.circe_code}` : s.serial_number]
        .filter(Boolean)
        .join(" · "),
      href: `/app/impianti/${s.id}`,
    });
  }
  return hits;
}

export async function setLocale(locale: "it" | "en") {
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale === "en" ? "en" : "it", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
