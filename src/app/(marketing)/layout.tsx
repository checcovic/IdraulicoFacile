import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" aria-label="ServiceDue">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-5 text-sm text-muted-foreground md:flex">
            <a href="/#funzionalita" className="hover:text-foreground">Funzionalità</a>
            <a href="/#circe" className="hover:text-foreground">Importazione CIRCE</a>
            <a href="/#prezzi" className="hover:text-foreground">Prezzi</a>
            <a href="/#faq" className="hover:text-foreground">Domande</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link href="/login">Accedi</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/registrati">Inizia la prova gratuita</Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-6">
          <Logo className="text-foreground" />
          <span>Gestionale per la manutenzione di impianti termici e di climatizzazione.</span>
          <nav className="flex gap-4 sm:ml-auto">
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/termini" className="hover:text-foreground">Termini e condizioni</Link>
            <Link href="/login" className="hover:text-foreground">Accedi</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
