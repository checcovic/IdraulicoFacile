import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireContext, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shared";
import { SystemForm } from "../../system-form";
import { updateSystem } from "../../actions";

export const metadata: Metadata = { title: "Modifica impianto" };

export default async function EditSystemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  if (!isStaff(ctx)) redirect(`/app/impianti/${id}`);
  const supabase = await createClient();
  const { data: system } = await supabase.from("systems").select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!system) notFound();
  const { data: properties } = await supabase.from("properties").select("id, label, address, municipality").eq("customer_id", system.customer_id);
  return (
    <>
      <PageHeader title="Modifica impianto" />
      <SystemForm
        action={updateSystem.bind(null, id)}
        customerId={system.customer_id}
        properties={properties ?? []}
        defaults={system}
        redirectTo={`/app/impianti/${id}`}
        orgDefaultInterval={ctx.settings.default_maintenance_interval_months}
      />
    </>
  );
}
