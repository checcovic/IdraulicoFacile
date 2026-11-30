"use client";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center text-center">
      <AlertTriangle className="size-8 text-destructive" />
      <h1 className="mt-3 text-lg font-semibold">Si è verificato un errore</h1>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        Non è stato possibile caricare questa pagina. Riprova; se il problema persiste comunica all&apos;assistenza il codice
        {error.digest ? ` ${error.digest}` : " dell'errore"}.
      </p>
      <Button className="mt-5" onClick={reset}>
        Riprova
      </Button>
    </div>
  );
}
