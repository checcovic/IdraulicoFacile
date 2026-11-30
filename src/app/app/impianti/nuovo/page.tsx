import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { requireContext, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { customerDisplayName, escapeIlike } from "@/lib/utils";
import { Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/shared";
import { FilterBar } from "@/components/filter-bar";
import { SystemForm } from "../system-form";
import { createSystem } from "../actions";

export const metadata: Metadata = { title: "Nuovo impianto" };

export default async function NewSystemPage({ searchParams }: { searchParams: Promise<{ cliente?: string; q?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  if (!isStaff(ctx)) redirect("/app/impianti");
  const supabase = await createClient();

  if (!sp.cliente) {
    const q = escapeIlike(sp.q ?? "");
    let query = supabase
      .from("customers")
      .select("id, first_name, last_name, company_name, municipality")
      .eq("organization_id", ctx.org.id)
      .is("archived_at", null)
      .order("last_name")
      .limit(30);
    if (q) query = query.or(`last_name.ilike.%${q}%,first_name.ilike.%${q}%,company_name.ilike.%${q}%,tax_code.ilike.%${q}%`);
    const { data: customers } = await query;
    return (
      <>
        <PageHeader title="Nuovo impianto" description="Scegli il cliente a cui appartiene l'impianto." />
        <Card className="max-w-2xl">
          <FilterBar action="/app/impianti/nuovo" q={sp.q} placeholder="Cerca cliente…" />
          {(customers ?? []).length === 0 ? (
            <EmptyState
              icon={Users}
              title="Nessun cliente trovato"
              action={
                <Button asChild>
                  <Link href="/app/clienti/nuovo">Crea un nuovo cliente</Link>
                </Button>
              }
            />
          ) : (
            <ul className="divide-y">
              {(customers ?? []).map((c) => (
                <li key={c.id}>
                  <Link href={`/app/impianti/nuovo?cliente=${c.id}`} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-muted/40">
                    <span className="font-medium">{customerDisplayName(c)}</span>
                    <span className="text-muted-foreground">{c.municipality}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </>
    );
  }

  const [{ data: customer }, { data: properties }] = await Promise.all([
    supabase.from("customers").select("id, first_name, last_name, company_name").eq("id", sp.cliente).eq("organization_id", ctx.org.id).maybeSingle(),
    supabase.from("properties").select("id, label, address, municipality").eq("customer_id", sp.cliente).order("created_at"),
  ]);
  if (!customer) redirect("/app/impianti/nuovo");

  return (
    <>
      <PageHeader
        title="Nuovo impianto"
        description={
          <>
            Cliente:{" "}
            <Link href={`/app/clienti/${customer.id}`} className="text-primary hover:underline">
              {customerDisplayName(customer)}
            </Link>
            {(properties ?? []).length === 0 && " · Nessun immobile registrato: puoi aggiungerlo dalla scheda cliente."}
          </>
        }
      />
      <SystemForm
        action={createSystem}
        customerId={customer.id}
        properties={properties ?? []}
        isNew
        redirectTo="/app/impianti/{id}"
        orgDefaultInterval={ctx.settings.default_maintenance_interval_months}
      />
    </>
  );
}
