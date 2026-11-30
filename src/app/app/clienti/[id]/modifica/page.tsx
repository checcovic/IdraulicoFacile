import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireContext, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shared";
import { customerDisplayName } from "@/lib/utils";
import { CustomerForm } from "../../customer-form";
import { updateCustomer } from "../../actions";

export const metadata: Metadata = { title: "Modifica cliente" };

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  if (!isStaff(ctx)) redirect(`/app/clienti/${id}`);
  const supabase = await createClient();
  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!customer) notFound();
  return (
    <>
      <PageHeader title={`Modifica ${customerDisplayName(customer)}`} />
      <CustomerForm action={updateCustomer.bind(null, id)} defaults={customer} redirectTo={`/app/clienti/${id}`} />
    </>
  );
}
