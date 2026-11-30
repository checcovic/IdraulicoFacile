import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui/primitives";
import { requestPasswordReset } from "../actions";

export const metadata: Metadata = { title: "Recupera password" };

export default function ForgotPasswordPage() {
  return (
    <Card className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">Recupera la password</h1>
      <p className="mt-1 text-sm text-muted-foreground">Ti invieremo un link per impostarne una nuova.</p>
      <ActionForm action={requestPasswordReset} className="mt-5 grid gap-4" resetOnSuccess>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <SubmitButton className="w-full">Invia link</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-center text-sm">
        <Link href="/login" className="text-primary hover:underline">
          Torna all&apos;accesso
        </Link>
      </p>
    </Card>
  );
}
