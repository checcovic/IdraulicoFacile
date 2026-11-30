"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Flame, Loader2, Plus, Search, User, Wrench, CalendarDays } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/overlays";
import { globalSearch, type SearchHit } from "@/app/app/shell-actions";

const QUICK_ACTIONS = [
  { label: "Nuovo cliente", href: "/app/clienti/nuovo", icon: Plus },
  { label: "Nuovo impianto", href: "/app/impianti/nuovo", icon: Plus },
  { label: "Manutenzioni scadute", href: "/app/manutenzioni?stato=scaduta", icon: Wrench },
  { label: "Calendario", href: "/app/calendario", icon: CalendarDays },
];

export function CommandSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    setLoading(true);
    const handle = setTimeout(async () => {
      try {
        setHits(await globalSearch(query));
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => clearTimeout(handle);
  }, [query]);

  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[20%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Ricerca globale</DialogTitle>
        <Command shouldFilter={false} className="flex flex-col">
          <div className="flex items-center gap-2 border-b px-4">
            {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Search className="size-4 text-muted-foreground" />}
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Cerca per nome, codice fiscale, comune, codice CIRCE, matricola…"
              className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <Command.List className="max-h-80 overflow-y-auto p-2">
            {query.trim().length >= 2 && !loading && hits.length === 0 && (
              <Command.Empty className="py-8 text-center text-sm text-muted-foreground">Nessun risultato</Command.Empty>
            )}
            {hits.length > 0 && (
              <Command.Group heading="Risultati" className="text-xs text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                {hits.map((h) => (
                  <Command.Item
                    key={`${h.type}-${h.id}`}
                    value={`${h.type}-${h.id}`}
                    onSelect={() => go(h.href)}
                    className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-accent"
                  >
                    {h.type === "customer" ? <User className="size-4 text-muted-foreground" /> : <Flame className="size-4 text-muted-foreground" />}
                    <span className="min-w-0">
                      <span className="block truncate">{h.title}</span>
                      {h.subtitle && <span className="block truncate text-xs text-muted-foreground">{h.subtitle}</span>}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {query.trim().length < 2 && (
              <Command.Group heading="Azioni rapide" className="text-xs text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                {QUICK_ACTIONS.map((a) => (
                  <Command.Item
                    key={a.href}
                    value={a.href}
                    onSelect={() => go(a.href)}
                    className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-accent"
                  >
                    <a.icon className="size-4 text-muted-foreground" />
                    {a.label}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
