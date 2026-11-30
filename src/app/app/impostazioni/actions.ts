"use server";
import { z } from "zod";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError, getUser } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { ADMIN_ROLES, SYSTEM_CATEGORIES } from "@/lib/domain";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { checkbox, optCodiceFiscale, optEmail, optPartitaIva, optPhone, optProvince, optCap, optText } from "@/lib/validation";
import { sniffFileType } from "@/lib/files";

const fd = (f: FormData) => Object.fromEntries(f.entries());

export async function updateCompany(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const input = z
      .object({
        name: z.string().trim().min(2, "Ragione sociale obbligatoria").max(160),
        vat_number: optPartitaIva,
        tax_code: optCodiceFiscale,
        address: optText(200),
        postal_code: optCap,
        municipality: optText(100),
        province: optProvince,
        phone: optPhone,
        email: optEmail,
        pec: optEmail,
        booking_enabled: checkbox,
        brand_color: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional()),
      })
      .parse(fd(formData));
    if (input.brand_color && ctx.plan !== "business") delete input.brand_color; // custom branding: Business only
    const supabase = await createClient();
    check(await supabase.from("organizations").update(input).eq("id", ctx.org.id));
    const bookingMessage = optText(1000).parse(formData.get("booking_message"));
    check(await supabase.from("organization_settings").update({ booking_message: bookingMessage ?? null }).eq("organization_id", ctx.org.id));
    return { ok: true as const, message: "Dati aziendali salvati" };
  });
}

export async function uploadLogo(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES, feature: "branding" });
    const file = formData.get("logo");
    if (!(file instanceof File) || file.size === 0) throw new ActionError("Seleziona un'immagine.");
    if (file.size > 2 * 1024 * 1024) throw new ActionError("Il logo deve pesare al massimo 2 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffFileType(bytes.subarray(0, 64));
    if (type !== "image/png" && type !== "image/jpeg" && type !== "image/webp") throw new ActionError("Formati ammessi: PNG, JPG, WEBP.");
    const supabase = await createClient();
    const path = `${ctx.org.id}/branding/logo-${Date.now()}.${type.split("/")[1]}`;
    const up = await supabase.storage.from("documents").upload(path, bytes, { contentType: type });
    if (up.error) throw up.error;
    if (ctx.org.logo_path) await supabase.storage.from("documents").remove([ctx.org.logo_path]);
    check(await supabase.from("organizations").update({ logo_path: path }).eq("id", ctx.org.id));
    return { ok: true as const, message: "Logo aggiornato" };
  });
}

export async function updateMaintenanceSettings(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const data = fd(formData);
    const base = z
      .object({
        default_maintenance_interval_months: z.coerce.number().int().min(1).max(120),
        due_soon_days: z.coerce.number().int().min(1).max(180),
        default_appointment_minutes: z.coerce.number().int().min(15).max(600),
      })
      .parse(data);
    const interval_by_category: Record<string, number> = {};
    const default_prices: Record<string, number> = {};
    for (const c of SYSTEM_CATEGORIES) {
      const iv = String(data[`interval_${c}`] ?? "").trim();
      if (iv) {
        const n = Number(iv);
        if (!Number.isInteger(n) || n < 1 || n > 120) throw new ActionError("Periodicità per tipologia: valori tra 1 e 120 mesi.");
        interval_by_category[c] = n;
      }
      const pr = String(data[`price_${c}`] ?? "").trim().replace(",", ".");
      if (pr) {
        const n = Number(pr);
        if (!Number.isFinite(n) || n < 0 || n > 100000) throw new ActionError("Prezzo non valido.");
        default_prices[c] = Math.round(n * 100) / 100;
      }
    }
    const working_hours: Record<string, [string, string] | null> = {};
    for (const d of ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]) {
      const on = data[`wh_${d}_on`] === "on";
      const from = String(data[`wh_${d}_from`] ?? "");
      const to = String(data[`wh_${d}_to`] ?? "");
      working_hours[d] = on && /^\d{2}:\d{2}$/.test(from) && /^\d{2}:\d{2}$/.test(to) && from < to ? [from, to] : null;
    }
    const supabase = await createClient();
    check(
      await supabase
        .from("organization_settings")
        .update({ ...base, interval_by_category, default_prices, working_hours })
        .eq("organization_id", ctx.org.id),
    );
    return { ok: true as const, message: "Impostazioni manutenzione salvate" };
  });
}

export async function updateReminderSettings(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const data = fd(formData);
    const offsets = String(data.reminder_offsets ?? "")
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map(Number);
    if (offsets.length === 0 || offsets.length > 8 || offsets.some((o) => !Number.isInteger(o) || o < -90 || o > 180)) {
      throw new ActionError("Calendario promemoria: da 1 a 8 valori interi tra -90 e 180 (giorni).");
    }
    const enabled = data.reminders_enabled === "on";
    const supabase = await createClient();
    check(
      await supabase
        .from("organization_settings")
        .update({
          reminders_enabled: enabled,
          email_enabled: data.email_enabled === "on",
          reminder_offsets: [...new Set(offsets)].sort((a, b) => b - a),
          // WhatsApp and SMS cannot be enabled until a provider integration is active.
          whatsapp_enabled: false,
          sms_enabled: false,
        })
        .eq("organization_id", ctx.org.id),
    );
    return { ok: true as const, message: "Impostazioni promemoria salvate" };
  });
}

export async function updatePreferences(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const data = fd(formData);
    const retention = z
      .object({
        retention_months_communications: z.coerce.number().int().min(1).max(120),
        retention_months_audit: z.coerce.number().int().min(1).max(120),
      })
      .parse(data);
    const notification_prefs = {
      overdue: data.n_overdue === "on",
      booking_requests: data.n_booking_requests === "on",
      failed_messages: data.n_failed_messages === "on",
      imports: data.n_imports === "on",
    };
    const supabase = await createClient();
    check(await supabase.from("organization_settings").update({ ...retention, notification_prefs }).eq("organization_id", ctx.org.id));
    return { ok: true as const, message: "Preferenze salvate" };
  });
}

export async function updateProfile(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const user = await getUser();
    if (!user) throw new ActionError("Sessione scaduta.");
    const input = z
      .object({ full_name: z.string().trim().min(2).max(120), phone: optPhone, locale: z.enum(["it", "en"]) })
      .parse(fd(formData));
    const supabase = await createClient();
    check(await supabase.from("profiles").update(input).eq("id", user.id));
    const store = await cookies();
    store.set(LOCALE_COOKIE, input.locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return { ok: true as const, message: "Profilo aggiornato" };
  });
}
