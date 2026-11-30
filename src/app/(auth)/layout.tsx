import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="px-6 py-5">
        <Link href="/" aria-label="ServiceDue — home">
          <Logo />
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:pt-16">
        <div className="w-full max-w-sm">
          {!configured && (
            <div className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
              Supabase non è configurato. Imposta <code>NEXT_PUBLIC_SUPABASE_URL</code> e{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (vedi README).
            </div>
          )}
          {children}
        </div>
      </main>
      <footer className="px-6 py-6 text-center text-xs text-muted-foreground">
        <Link href="/privacy" className="hover:underline">Privacy</Link>
        <span className="mx-2">·</span>
        <Link href="/termini" className="hover:underline">Termini e condizioni</Link>
      </footer>
    </div>
  );
}
