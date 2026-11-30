import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { addDays, romeToday } from "@/lib/format";
import { Card, Checkbox, Field, Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import { Logo } from "@/components/logo";
import { BookingForm } from "./booking-form";
import { createBookingRequest } from "./actions";

export const metadata: Metadata = { title: "Prenota la manutenzione", robots: { index: false } };

export default async function BookingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isAdminConfigured() || !/^[a-z0-9-]{3,48}$/.test(slug)) notFound();
  const admin = createAdminClient();
  const { data: org } = await admin.from("organizations").select("id, name, phone, email, booking_enabled, brand_color").eq("slug", slug).maybeSingle();
  if (!org) notFound();
  const { data: settings } = await admin.from("organization_settings").select("booking_message").eq("organization_id", org.id).maybeSingle();
  const today = romeToday();

  return (
    <div className="min-h-dvh bg-muted/30" style={org.brand_color ? ({ "--primary": org.brand_color } as React.CSSProperties) : undefined}>
      <main className="mx-auto max-w-lg px-4 py-10">
        <h1 className="text-xl font-semibold tracking-tight">{org.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Richiedi un appuntamento per la manutenzione del tuo impianto.</p>
        {org.phone && (
          <a href={`tel:${org.phone}`} className="mt-3 inline-flex items-center gap-2 text-sm text-primary">
            <Phone className="size-4" /> {org.phone}
          </a>
        )}
        <Card className="mt-6 p-5">
          {!org.booking_enabled ? (
            <p className="text-sm text-muted-foreground">La prenotazione online non è al momento attiva. Contatta direttamente l&apos;azienda.</p>
          ) : (
            <BookingForm action={createBookingRequest.bind(null, slug)}>
              {settings?.booking_message && <p className="rounded-md bg-accent p-3 text-sm text-accent-foreground">{settings.booking_message}</p>}
              <Field label="Nome e cognome" htmlFor="name" required><Input id="name" name="name" autoComplete="name" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Telefono" htmlFor="phone" required><Input id="phone" name="phone" type="tel" autoComplete="tel" required /></Field>
                <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" /></Field>
              </div>
              <Field label="Indirizzo dell'impianto" htmlFor="address" required><Input id="address" name="address" autoComplete="street-address" required /></Field>
              <Field label="Comune" htmlFor="municipality" required><Input id="municipality" name="municipality" autoComplete="address-level2" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Data preferita" htmlFor="preferred_date" required>
                  <Input id="preferred_date" name="preferred_date" type="date" min={addDays(today, 1)} max={addDays(today, 180)} required />
                </Field>
                <Field label="Fascia oraria" htmlFor="preferred_time">
                  <NativeSelect id="preferred_time" name="preferred_time" defaultValue="mattina">
                    <option value="mattina">Mattina</option>
                    <option value="pomeriggio">Pomeriggio</option>
                  </NativeSelect>
                </Field>
              </div>
              <Field label="Note (tipo di impianto, accesso, citofono…)" htmlFor="message"><Textarea id="message" name="message" maxLength={1000} /></Field>
              <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
                <label>Sito web<input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
              <Checkbox
                name="privacy"
                required
                label={
                  <span className="text-[13px] text-muted-foreground">
                    Ho letto l&apos;informativa: i miei dati saranno usati da {org.name} solo per gestire questa richiesta.{" "}
                    <Link href="/privacy" target="_blank" className="text-primary hover:underline">Informativa privacy</Link>
                  </span>
                }
              />
            </BookingForm>
          )}
        </Card>
        <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          Servizio offerto con <Logo className="text-xs [&_svg]:size-4" />
        </p>
      </main>
    </div>
  );
}
