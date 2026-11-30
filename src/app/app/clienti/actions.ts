"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { ADMIN_ROLES, STAFF_ROLES } from "@/lib/domain";
import { customerSchema, propertySchema, uuid } from "@/lib/validation";

function fd(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function createCustomer(formData: FormData): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = customerSchema.parse(fd(formData));
    const supabase = await createClient();
    const customer = check(
      await supabase
        .from("customers")
        .insert({
          ...input,
          organization_id: ctx.org.id,
          created_by: ctx.userId,
          privacy_ack_at: formData.get("privacy_ack") === "on" ? new Date().toISOString() : null,
        })
        .select("id")
        .single(),
    );

    // Consent history
    const consents: { consent_type: string; granted: boolean }[] = [];
    if (formData.get("privacy_ack") === "on") consents.push({ consent_type: "privacy_notice", granted: true });
    consents.push({ consent_type: "service_communications", granted: !input.service_comms_opt_out });
    if (formData.get("marketing_consent") === "on") consents.push({ consent_type: "marketing", granted: true });
    check(
      await supabase.from("consent_records").insert(
        consents.map((c) => ({
          ...c,
          organization_id: ctx.org.id,
          customer_id: customer.id,
          channel: "paper",
          source: "Inserimento manuale",
          recorded_by: ctx.userId,
        })),
      ),
    );
    if (formData.get("marketing_consent") === "on") {
      check(await supabase.from("customers").update({ marketing_consent: true }).eq("id", customer.id));
    }

    // Optional first property = the customer's address
    if (input.address && formData.get("create_property") === "on") {
      check(
        await supabase.from("properties").insert({
          organization_id: ctx.org.id,
          customer_id: customer.id,
          label: "Indirizzo principale",
          address: input.address,
          postal_code: input.postal_code,
          municipality: input.municipality,
          province: input.province,
        }),
      );
    }
    return { ok: true as const, data: { id: customer.id as string }, message: "Cliente creato" };
  });
}

export async function updateCustomer(id: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: STAFF_ROLES, write: true });
    const input = customerSchema.parse(fd(formData));
    const supabase = await createClient();
    const res = check(await supabase.from("customers").update(input).eq("id", uuid.parse(id)).select("id"));
    if (!res?.length) throw new ActionError("Cliente non trovato.");
    return { ok: true as const, message: "Cliente aggiornato" };
  });
}

export async function setCustomerArchived(id: string, archived: boolean): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: STAFF_ROLES });
    const supabase = await createClient();
    check(
      await supabase
        .from("customers")
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq("id", uuid.parse(id)),
    );
    return { ok: true as const, message: archived ? "Cliente archiviato" : "Cliente ripristinato" };
  });
}

export async function recordConsent(customerId: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES });
    const input = z
      .object({
        consent_type: z.enum(["privacy_notice", "service_communications", "marketing"]),
        granted: z.enum(["true", "false"]).transform((v) => v === "true"),
        channel: z.enum(["email", "sms", "whatsapp", "phone", "paper", "web"]),
        notes: z.string().max(500).optional(),
      })
      .parse(fd(formData));
    const supabase = await createClient();
    const id = uuid.parse(customerId);
    check(
      await supabase.from("consent_records").insert({
        organization_id: ctx.org.id,
        customer_id: id,
        consent_type: input.consent_type,
        granted: input.granted,
        channel: input.channel,
        notes: input.notes || null,
        source: "Registrato dall'operatore",
        recorded_by: ctx.userId,
      }),
    );
    // Keep the denormalised flags in sync with the latest consent.
    if (input.consent_type === "marketing") {
      check(await supabase.from("customers").update({ marketing_consent: input.granted }).eq("id", id));
    } else if (input.consent_type === "service_communications") {
      check(await supabase.from("customers").update({ service_comms_opt_out: !input.granted }).eq("id", id));
    } else if (input.granted) {
      check(await supabase.from("customers").update({ privacy_ack_at: new Date().toISOString() }).eq("id", id));
    }
    return { ok: true as const, message: "Consenso registrato" };
  });
}

export async function addProperty(customerId: string, formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, write: true });
    const input = propertySchema.parse(fd(formData));
    const supabase = await createClient();
    check(await supabase.from("properties").insert({ ...input, organization_id: ctx.org.id, customer_id: uuid.parse(customerId) }));
    return { ok: true as const, message: "Immobile aggiunto" };
  });
}

export async function deleteProperty(id: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    await authorize({ roles: ADMIN_ROLES });
    const supabase = await createClient();
    check(await supabase.from("properties").delete().eq("id", uuid.parse(id)));
    return { ok: true as const, message: "Immobile eliminato" };
  });
}

/**
 * GDPR erasure. "anonymize" keeps maintenance history (useful for the system's technical record)
 * but removes all personal data; "delete" removes the customer and everything linked.
 * Uploaded files are removed from storage in both cases.
 */
export async function eraseCustomer(id: string, mode: "anonymize" | "delete"): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const customerId = uuid.parse(id);
    const supabase = await createClient();

    const { data: docs } = await supabase
      .from("documents")
      .select("id, storage_path")
      .eq("organization_id", ctx.org.id)
      .eq("customer_id", customerId);
    if (docs?.length) {
      await supabase.storage.from("documents").remove(docs.map((d) => d.storage_path));
      check(await supabase.from("documents").delete().in("id", docs.map((d) => d.id)));
    }

    if (mode === "delete") {
      check(await supabase.from("customers").delete().eq("id", customerId).eq("organization_id", ctx.org.id));
      return { ok: true as const, message: "Cliente e dati collegati eliminati definitivamente" };
    }

    const anon = {
      first_name: null,
      last_name: "Cliente anonimizzato",
      company_name: null,
      tax_code: null,
      vat_number: null,
      phone: null,
      mobile: null,
      email: null,
      pec: null,
      address: null,
      notes: null,
      internal_notes: null,
      pref_email: false,
      pref_sms: false,
      pref_whatsapp: false,
      pref_phone: false,
      service_comms_opt_out: true,
      marketing_consent: false,
      archived_at: new Date().toISOString(),
    };
    check(await supabase.from("customers").update(anon).eq("id", customerId).eq("organization_id", ctx.org.id));
    check(
      await supabase
        .from("properties")
        .update({ address: "Indirizzo rimosso", label: null, notes: null, latitude: null, longitude: null })
        .eq("customer_id", customerId),
    );
    // Communication logs contain recipients and message bodies: purge them (service role, scoped to org).
    if (isAdminConfigured()) {
      await createAdminClient()
        .from("communication_logs")
        .update({ recipient: "rimosso", body: null, subject: null })
        .eq("organization_id", ctx.org.id)
        .eq("customer_id", customerId);
    }
    check(
      await supabase
        .from("appointments")
        .update({ requester_name: null, requester_phone: null, requester_email: null, address: null, notes: null })
        .eq("customer_id", customerId),
    );
    return { ok: true as const, message: "Dati personali anonimizzati" };
  });
}
