import "server-only";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, normalizeLocale, translate, type Locale, type MessageKey } from "@/lib/i18n";

export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  return normalizeLocale(store.get(LOCALE_COOKIE)?.value);
}

export async function getT() {
  const locale = await getLocale();
  return (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars);
}
