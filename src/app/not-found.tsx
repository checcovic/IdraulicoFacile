import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-medium text-primary">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Pagina non trovata</h1>
      <p className="mt-2 text-sm text-muted-foreground">La risorsa non esiste oppure non hai i permessi per vederla.</p>
      <Button asChild className="mt-6">
        <Link href="/app">Torna alla dashboard</Link>
      </Button>
    </div>
  );
}
