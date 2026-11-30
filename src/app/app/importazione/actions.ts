"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError } from "@/lib/auth";
import { check, runAction, type ActionResult } from "@/lib/actions";
import { STAFF_ROLES, ADMIN_ROLES } from "@/lib/domain";
import { normalizeMapping } from "@/lib/circe/mapping";
import { commitRecord, defaultDecision, matchAgainstDb, parseFiles, type Decision, type ImportSummary } from "@/lib/circe/service";
import { uuid } from "@/lib/validation";

type StoredSummary = ImportSummary & { storedFiles: string[] };

const decisionSchema = z.object({
  action: z.enum(["create", "skip", "update"]),
  fields: z.array(z.string().max(40)).max(20).optional(),
  customerId: z.string().uuid().nullable().optional(),
});

async function loadJob(jobId: string, orgId: string) {
  const supabase = await createClient();
  const job = check(await supabase.from("import_jobs").select("*").eq("id", uuid.parse(jobId)).eq("organization_id", orgId).single());
  return { supabase, job, summary: job.summary as StoredSummary };
}

/** Re-parses the stored XML files with a new mapping (optionally saving it as the default). */
export async function reparseImport(jobId: string, mappingJson: string, saveAsName?: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, feature: "circe_import", write: true });
    const { supabase, job, summary } = await loadJob(jobId, ctx.org.id);
    if (job.status !== "parsed") throw new ActionError("L'importazione è già stata avviata: non è più possibile cambiare la mappatura.");
    let raw: unknown;
    try {
      raw = JSON.parse(mappingJson);
    } catch {
      throw new ActionError("Mappatura non valida (JSON).");
    }
    if (mappingJson.length > 100_000) throw new ActionError("Mappatura troppo grande.");
    const mapping = normalizeMapping(raw);

    const files: { name: string; data: Uint8Array }[] = [];
    for (const path of summary.storedFiles ?? []) {
      const { data, error } = await supabase.storage.from("documents").download(path);
      if (error || !data) throw new ActionError("Impossibile rileggere i file originali dell'importazione.");
      files.push({ name: path.split("/").pop()!.replace(/^\d{3}-/, ""), data: new Uint8Array(await data.arrayBuffer()) });
    }
    const parsed = parseFiles(files, mapping);
    const { matches, customerNames } = await matchAgainstDb(supabase, ctx.org.id, parsed.records);

    let mappingId = summary.mappingId;
    let mappingName = summary.mappingName;
    if (saveAsName) {
      const name = z.string().trim().min(2).max(80).parse(saveAsName);
      if (!["owner", "admin"].includes(ctx.role)) throw new ActionError("Solo titolari e amministratori possono salvare mappature.");
      check(await supabase.from("import_mappings").update({ is_default: false }).eq("organization_id", ctx.org.id).eq("source", "circe"));
      const saved = check(
        await supabase
          .from("import_mappings")
          .insert({ organization_id: ctx.org.id, name, source: "circe", mapping, is_default: true })
          .select("id")
          .single(),
      );
      mappingId = saved.id;
      mappingName = name;
    } else {
      mappingName = `${summary.mappingName.replace(/ \(modificata\)$/, "")} (modificata)`;
    }

    const newSummary: StoredSummary = {
      ...summary,
      mappingId,
      mappingName,
      files: [...parsed.files, ...summary.files.filter((f) => f.error && !parsed.files.some((p) => p.name === f.name))],
      records: parsed.records,
      matches,
      discovered: parsed.discovered.length ? parsed.discovered : summary.discovered,
      customerNames,
      processed: 0,
    };
    check(
      await supabase
        .from("import_jobs")
        .update({
          mapping,
          summary: newSummary,
          total_records: parsed.records.length,
          error_count: matches.filter((m) => m.status === "error").length,
        })
        .eq("id", job.id),
    );
    check(await supabase.from("import_errors").delete().eq("import_job_id", job.id));
    const errRows = parsed.records.flatMap((r) => [
      ...r.errors.map((m) => ({ file_name: r.fileName, record_ref: r.ref, message: m, severity: "error" })),
      ...r.warnings.map((m) => ({ file_name: r.fileName, record_ref: r.ref, message: m, severity: "warning" })),
    ]);
    if (errRows.length) await supabase.from("import_errors").insert(errRows.slice(0, 5000).map((e) => ({ ...e, organization_id: ctx.org.id, import_job_id: job.id })));
    return { ok: true as const, message: `Mappatura applicata: ${parsed.records.length} impianti rilevati` };
  });
}

/**
 * Commits a batch of records. Called repeatedly by the client to show progress.
 * `start` must equal the number of records already processed (prevents double processing).
 */
export async function commitImportBatch(
  jobId: string,
  decisions: Record<string, Decision>,
  start: number,
  size = 25,
): Promise<ActionResult<{ processed: number; total: number; done: boolean }>> {
  return runAction(async () => {
    const ctx = await authorize({ roles: STAFF_ROLES, feature: "circe_import", write: true });
    const { supabase, job, summary } = await loadJob(jobId, ctx.org.id);
    if (job.status === "completed") throw new ActionError("Importazione già completata.");
    if (start !== summary.processed) throw new ActionError("Importazione già in corso in un'altra finestra. Ricarica la pagina.");
    const batchSize = Math.min(Math.max(1, size), 50);

    if (job.status === "parsed") check(await supabase.from("import_jobs").update({ status: "importing" }).eq("id", job.id));

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: { file_name: string; record_ref: string; message: string; severity: string }[] = [];
    const end = Math.min(summary.records.length, start + batchSize);
    for (let i = start; i < end; i++) {
      const record = summary.records[i];
      const match = summary.matches[i];
      const raw = decisions[record.ref];
      const parsed = raw ? decisionSchema.safeParse(raw) : null;
      const decision: Decision = parsed?.success ? parsed.data : defaultDecision(match);
      // A duplicate can only be updated, never created twice.
      if (match.status === "duplicate" && decision.action === "create") decision.action = "skip";
      if (match.status === "new" && decision.action === "update") decision.action = "create";
      try {
        const outcome = await commitRecord(supabase, ctx.org.id, ctx.settings, record, match, decision);
        if (outcome === "created") created++;
        else if (outcome === "updated") updated++;
        else skipped++;
      } catch (e) {
        skipped++;
        const msg = e && typeof e === "object" && "message" in e ? String((e as { message: string }).message) : String(e);
        errors.push({
          file_name: record.fileName,
          record_ref: record.ref,
          message: msg.includes("PLAN_LIMIT_SYSTEMS")
            ? "Limite di impianti del piano raggiunto"
            : msg.includes("systems_circe_code_uniq")
              ? "Codice CIRCE già presente"
              : `Errore durante l'importazione: ${msg.slice(0, 200)}`,
          severity: "error",
        });
      }
    }
    if (errors.length) await supabase.from("import_errors").insert(errors.map((e) => ({ ...e, organization_id: ctx.org.id, import_job_id: job.id })));

    const done = end >= summary.records.length;
    check(
      await supabase
        .from("import_jobs")
        .update({
          summary: { ...summary, processed: end },
          created_count: job.created_count + created,
          updated_count: job.updated_count + updated,
          skipped_count: job.skipped_count + skipped,
          error_count: job.error_count + errors.length,
          status: done ? "completed" : "importing",
          completed_at: done ? new Date().toISOString() : null,
        })
        .eq("id", job.id),
    );
    return { processed: end, total: summary.records.length, done };
  });
}

export async function deleteImportJob(jobId: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const { supabase, job, summary } = await loadJob(jobId, ctx.org.id);
    if (summary.storedFiles?.length) await supabase.storage.from("documents").remove(summary.storedFiles);
    check(await supabase.from("import_jobs").delete().eq("id", job.id));
    return { ok: true as const, message: "Importazione eliminata (i dati già importati restano)" };
  });
}

export async function setDefaultMapping(mappingId: string | null): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const supabase = await createClient();
    check(await supabase.from("import_mappings").update({ is_default: false }).eq("organization_id", ctx.org.id));
    if (mappingId) check(await supabase.from("import_mappings").update({ is_default: true }).eq("id", uuid.parse(mappingId)).eq("organization_id", ctx.org.id));
    return { ok: true as const, message: mappingId ? "Mappatura predefinita aggiornata" : "Ripristinata la mappatura di sistema" };
  });
}

export async function deleteMapping(mappingId: string): Promise<ActionResult> {
  return runAction<undefined>(async () => {
    const ctx = await authorize({ roles: ADMIN_ROLES });
    const supabase = await createClient();
    check(await supabase.from("import_mappings").delete().eq("id", uuid.parse(mappingId)).eq("organization_id", ctx.org.id));
    return { ok: true as const, message: "Mappatura eliminata" };
  });
}
