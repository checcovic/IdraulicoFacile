"use client";
import * as React from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { SubmitButton } from "@/components/action-form";

type Result = { ok: true; message?: string } | { ok: false; error: string };

export function BookingForm({ action, children }: { action: (fd: FormData) => Promise<Result>; children: React.ReactNode }) {
  const [done, setDone] = React.useState<string | null>(null);
  if (done) {
    return (
      <div className="flex flex-col items-center py-8 text-center">
        <CheckCircle2 className="mb-3 size-10 text-[color:var(--success)]" />
        <p className="font-medium">Richiesta inviata</p>
        <p className="mt-1 text-sm text-muted-foreground">{done}</p>
      </div>
    );
  }
  return (
    <form
      className="relative grid gap-4"
      action={async (fd) => {
        const res = await action(fd);
        if (!res.ok) toast.error(res.error);
        else setDone(res.message ?? "Sarai ricontattato per la conferma.");
      }}
    >
      {children}
      <SubmitButton className="w-full">Invia richiesta</SubmitButton>
    </form>
  );
}
