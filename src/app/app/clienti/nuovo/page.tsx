import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireContext, isStaff } from "@/lib/auth";
import { PageHeader } from "@/components/shared";
import { CustomerForm } from "../customer-form";
import { createCustomer } from "../actions";

export const metadata: Metadata = { title: "Nuovo cliente" };

export default async function NewCustomerPage() {
  const ctx = await requireContext();
  if (!isStaff(ctx)) redirect("/app/clienti");
  return (
    <>
      <PageHeader title="Nuovo cliente" description="I campi obbligatori sono il cognome oppure la ragione sociale." />
      <CustomerForm action={createCustomer} isNew redirectTo="/app/clienti/{id}" />
    </>
  );
}
