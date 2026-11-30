import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui/primitives";
import { getUser } from "@/lib/auth";
import { updatePassword } from "../actions";

export const metadata: Metadata = { title: "Nuova password" };

export default async function ResetPasswordPage() {
  // The recovery link signs the user in via /auth/callback before landing here.
  if (!(await getUser())) redirect("/password-dimenticata");
  return (
    <Card className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">Imposta una nuova password</h1>
      <ActionForm action={updatePassword} className="mt-5 grid gap-4">
        <Field label="Nuova password" htmlFor="password" hint="Almeno 10 caratteri, con lettere e numeri.">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <Field label="Conferma password" htmlFor="confirm">
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton className="w-full">Salva password</SubmitButton>
      </ActionForm>
    </Card>
  );
}
