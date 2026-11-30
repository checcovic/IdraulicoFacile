"use server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { runAction, type ActionResult } from "@/lib/actions";
import { ActionError } from "@/lib/auth";
import { bookingRequestSchema } from "@/lib/validation";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { addDays, romeLocalToUtc, romeToday } from "@/lib/format";

/** Public booking request. Uses the service role with strict validation, honeypot and rate limiting. */
export async function createBookingRequest(slug: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    if (!isAdminConfigured()) throw new ActionError("Prenotazione online non disponibile.");
    if (!/^[a-z0-9-]{3,48}$/.test(slug)) throw new ActionError("Pagina non valida.");
    const input = bookingRequestSchema.parse(Object.fromEntries(formData.entries()));
    if (input.website) return { ok: true as const, message: "Richiesta inviata" }; // honeypot: silently ignore bots

    const ip = await clientIp();
    if (!(await rateLimit("booking", `${ip}|${slug}`, 5, 3600))) throw new ActionError("Hai inviato troppe richieste. Riprova più tardi o telefona.");

    const today = romeToday();
    if (input.preferred_date < addDays(today, 1) || input.preferred_date > addDays(today, 180)) {
      throw new ActionError("Scegli una data a partire da domani ed entro 6 mesi.");
    }
    const admin = createAdminClient();
    const { data: org } = await admin.from("organizations").select("id, booking_enabled").eq("slug", slug).maybeSingle();
    if (!org || !org.booking_enabled) throw new ActionError("La prenotazione online non è attiva per questa azienda.");
    const { data: settings } = await admin.from("organization_settings").select("default_appointment_minutes").eq("organization_id", org.id).single();

    const start = romeLocalToUtc(input.preferred_date, input.preferred_time === "mattina" ? "09:00" : "14:00");
    const end = new Date(start.getTime() + (settings?.default_appointment_minutes ?? 60) * 60_000);
    const { error } = await admin.from("appointments").insert({
      organization_id: org.id,
      title: "Richiesta di prenotazione",
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status: "richiesto",
      is_booking_request: true,
      requester_name: input.name,
      requester_phone: input.phone,
      requester_email: input.email ?? null,
      address: `${input.address}, ${input.municipality}`,
      notes: [`Fascia preferita: ${input.preferred_time}`, input.message].filter(Boolean).join("\n"),
    });
    if (error) throw error;
    return { ok: true as const, message: "Richiesta inviata. Sarai ricontattato per la conferma." };
  });
}
