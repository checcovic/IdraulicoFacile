import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui/primitives";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Accedi" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; errore?: string }> }) {
  const sp = await searchParams;
  return (
    <Card className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">Accedi a ServiceDue</h1>
      <p className="mt-1 text-sm text-muted-foreground">Bentornato. Inserisci le tue credenziali.</p>
      {sp.errore === "link" && (
        <p className="mt-4 rounded-md bg-destructive/10 p-2.5 text-sm text-destructive">Il link è scaduto o non è valido.</p>
      )}
      <ActionForm action={signIn} className="mt-5 grid gap-4">
        <input type="hidden" name="next" value={sp.next ?? "/app"} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <div className="-mt-1 text-right">
          <Link href="/password-dimenticata" className="text-[13px] text-primary hover:underline">
            Password dimenticata?
          </Link>
        </div>
        <SubmitButton className="w-full">Accedi</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        Non hai un account?{" "}
        <Link href="/registrati" className="font-medium text-primary hover:underline">
          Inizia la prova gratuita
        </Link>
      </p>
    </Card>
  );
}
