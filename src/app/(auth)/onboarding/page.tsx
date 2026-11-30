import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui/primitives";
import { getContext, getUser } from "@/lib/auth";
import { createOrganization } from "../actions";

export const metadata: Metadata = { title: "Configura la tua azienda" };

export default async function OnboardingPage() {
  if (!(await getUser())) redirect("/login");
  if (await getContext()) redirect("/app");
  return (
    <Card className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">Configura la tua azienda</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Bastano pochi dati: potrai completare il profilo aziendale in seguito dalle impostazioni.
      </p>
      <ActionForm action={createOrganization} className="mt-5 grid gap-4">
        <Field label="Ragione sociale" htmlFor="name" required>
          <Input id="name" name="name" placeholder="Es. Termoidraulica Rossi S.r.l." required />
        </Field>
        <Field label="Partita IVA" htmlFor="vat_number">
          <Input id="vat_number" name="vat_number" inputMode="numeric" maxLength={11} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Telefono" htmlFor="phone">
            <Input id="phone" name="phone" type="tel" />
          </Field>
          <Field label="Comune" htmlFor="municipality">
            <Input id="municipality" name="municipality" />
          </Field>
        </div>
        <SubmitButton className="w-full">Inizia i 14 giorni di prova</SubmitButton>
      </ActionForm>
    </Card>
  );
}
