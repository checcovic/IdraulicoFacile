import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, Checkbox, Field, Input } from "@/components/ui/primitives";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Inizia la prova gratuita" };

export default function SignUpPage() {
  return (
    <Card className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">Inizia la prova gratuita</h1>
      <p className="mt-1 text-sm text-muted-foreground">14 giorni di prova. Nessuna carta di credito richiesta.</p>
      <ActionForm action={signUp} className="mt-5 grid gap-4" resetOnSuccess>
        <Field label="Nome e cognome" htmlFor="full_name">
          <Input id="full_name" name="full_name" autoComplete="name" required />
        </Field>
        <Field label="Email di lavoro" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" hint="Almeno 10 caratteri, con lettere e numeri.">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <Checkbox
          name="terms"
          required
          label={
            <span className="text-[13px] text-muted-foreground">
              Accetto i{" "}
              <Link href="/termini" className="text-primary hover:underline" target="_blank">
                Termini e condizioni
              </Link>{" "}
              e dichiaro di aver letto l&apos;
              <Link href="/privacy" className="text-primary hover:underline" target="_blank">
                Informativa privacy
              </Link>
              .
            </span>
          }
        />
        <SubmitButton className="w-full">Crea account</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        Hai già un account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Accedi
        </Link>
      </p>
    </Card>
  );
}
