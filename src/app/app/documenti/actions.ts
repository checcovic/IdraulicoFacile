"use server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { ADMIN_ROLES, ALLOWED_DOCUMENT_MIME, MAX_DOCUMENT_BYTES, ROLES } from "@/lib/domain";
import { documentMetaSchema, uuid } from "@/lib/validation";
import { safeFileName, sniffFileType } from "@/lib/files";

export async function uploadDocuments(formData: FormData): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: [...ROLES], feature: "documents", write: true });
    const meta = documentMetaSchema.parse({
      category: formData.get("category"),
      customer_id: formData.get("customer_id"),
      system_id: formData.get("system_id"),
      property_id: formData.get("property_id"),
    });
    const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) throw new ActionError("Seleziona almeno un file.");
    if (files.length > 10) throw new ActionError("Puoi caricare al massimo 10 file alla volta.");

    const supabase = await createClient();
    // If only a system was given, inherit its customer so documents show up in the customer profile.
    let customerId = meta.customer_id ?? null;
    if (!customerId && meta.system_id) {
      const { data } = await supabase.from("systems").select("customer_id").eq("id", meta.system_id).single();
      customerId = data?.customer_id ?? null;
    }

    for (const file of files) {
      if (file.size > MAX_DOCUMENT_BYTES) throw new ActionError(`${file.name}: supera il limite di 25 MB.`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const sniffed = sniffFileType(bytes.subarray(0, 64));
      if (!sniffed || !(ALLOWED_DOCUMENT_MIME as readonly string[]).includes(sniffed)) {
        throw new ActionError(`${file.name}: formato non consentito. Sono ammessi PDF, XML e immagini (JPG, PNG, WEBP, HEIC).`);
      }
      const path = `${ctx.org.id}/${randomUUID()}-${safeFileName(file.name)}`;
      const up = await supabase.storage.from("documents").upload(path, bytes, { contentType: sniffed, upsert: false });
      if (up.error) throw up.error;
      const ins = await supabase.from("documents").insert({
        organization_id: ctx.org.id,
        customer_id: customerId,
        system_id: meta.system_id ?? null,
        property_id: meta.property_id ?? null,
        category: meta.category,
        file_name: file.name.slice(0, 200),
        storage_path: path,
        mime_type: sniffed,
        size_bytes: file.size,
        uploaded_by: ctx.userId,
      });
      if (ins.error) {
        await supabase.storage.from("documents").remove([path]);
        throw ins.error;
      }
    }
    return { ok: true as const, message: files.length === 1 ? "Documento caricato" : `${files.length} documenti caricati` };
  });
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const supabase = await createClient();
    const doc = check(
      await supabase.from("documents").select("id, storage_path").eq("id", uuid.parse(id)).eq("organization_id", ctx.org.id).single(),
    );
    const rm = await supabase.storage.from("documents").remove([doc.storage_path]);
    if (rm.error) throw rm.error;
    check(await supabase.from("documents").delete().eq("id", doc.id));
    return { ok: true as const, message: "Documento eliminato" };
  });
}
