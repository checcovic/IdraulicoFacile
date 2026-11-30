import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { authorize, ActionError } from "@/lib/auth";
import { friendlyError } from "@/lib/actions";
import { STAFF_ROLES } from "@/lib/domain";
import { rateLimit } from "@/lib/rate-limit";
import { safeFileName, sniffFileType } from "@/lib/files";
import { extractXmlFromZip, ZipImportError } from "@/lib/circe/zip";
import { MAX_XML_BYTES } from "@/lib/circe/parser";
import { loadMapping, matchAgainstDb, parseFiles, type ImportSummary } from "@/lib/circe/service";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILES = 50;
const MAX_REQUEST_BYTES = 60 * 1024 * 1024;

/** Receives XML/ZIP files, stores the XML originals, parses them and creates an import job in "parsed" state. */
export async function POST(request: NextRequest) {
  try {
    const ctx = await authorize({ roles: STAFF_ROLES, feature: "circe_import", write: true });
    if (!(await rateLimit("import", ctx.userId, 20, 3600))) throw new ActionError("Troppe importazioni in poco tempo. Riprova più tardi.");
    const length = Number(request.headers.get("content-length") || 0);
    if (length > MAX_REQUEST_BYTES) throw new ActionError("Caricamento troppo grande (massimo 60 MB per volta).");

    const form = await request.formData();
    const uploads = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (uploads.length === 0) throw new ActionError("Nessun file ricevuto.");
    if (uploads.length > MAX_FILES) throw new ActionError(`Puoi caricare al massimo ${MAX_FILES} file per volta.`);

    const xmlFiles: { name: string; data: Uint8Array }[] = [];
    const fileErrors: { name: string; error: string }[] = [];
    for (const file of uploads) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = sniffFileType(bytes.subarray(0, 64));
      if (type === "application/zip") {
        try {
          const { files } = await extractXmlFromZip(bytes);
          if (files.length === 0) fileErrors.push({ name: file.name, error: "L'archivio non contiene file XML" });
          xmlFiles.push(...files);
        } catch (e) {
          fileErrors.push({ name: file.name, error: e instanceof ZipImportError ? e.message : "Archivio non leggibile" });
        }
      } else if (type === "application/xml") {
        if (bytes.byteLength > MAX_XML_BYTES) fileErrors.push({ name: file.name, error: "File XML troppo grande (massimo 10 MB)" });
        else xmlFiles.push({ name: file.name, data: bytes });
      } else {
        fileErrors.push({ name: file.name, error: "Formato non supportato: carica file XML o archivi ZIP" });
      }
    }
    if (xmlFiles.length > 500) throw new ActionError("Troppi file XML in un'unica importazione (massimo 500).");

    const supabase = await createClient();
    const mappingId = String(form.get("mapping_id") || "") || null;
    const mapping = await loadMapping(supabase, ctx.org.id, mappingId);
    const parsed = parseFiles(xmlFiles, mapping.mapping);
    const { matches, customerNames } = await matchAgainstDb(supabase, ctx.org.id, parsed.records);

    const jobId = randomUUID();
    // Keep the original XML so the job can be re-parsed with a corrected mapping.
    const stored: string[] = [];
    for (const [i, f] of xmlFiles.entries()) {
      const path = `${ctx.org.id}/imports/${jobId}/${String(i).padStart(3, "0")}-${safeFileName(f.name)}`;
      const up = await supabase.storage.from("documents").upload(path, f.data, { contentType: "application/xml", upsert: false });
      if (up.error) throw up.error;
      stored.push(path);
    }

    const summary: ImportSummary & { storedFiles: string[] } = {
      mappingId: mapping.id,
      mappingName: mapping.name,
      files: [...parsed.files, ...fileErrors.map((e) => ({ name: e.name, records: 0, error: e.error }))],
      records: parsed.records,
      matches,
      discovered: parsed.discovered,
      customerNames,
      processed: 0,
      storedFiles: stored,
    };
    const errorCount = matches.filter((m) => m.status === "error").length + summary.files.filter((f) => f.error).length;
    const { error } = await supabase.from("import_jobs").insert({
      id: jobId,
      organization_id: ctx.org.id,
      created_by: ctx.userId,
      source: "circe",
      file_names: uploads.map((u) => u.name.slice(0, 200)),
      status: "parsed",
      total_records: parsed.records.length,
      error_count: errorCount,
      mapping: mapping.mapping,
      summary,
    });
    if (error) throw error;

    const errRows = [
      ...summary.files.filter((f) => f.error).map((f) => ({ file_name: f.name, record_ref: null, message: f.error!, severity: "error" })),
      ...parsed.records.flatMap((r) => [
        ...r.errors.map((m) => ({ file_name: r.fileName, record_ref: r.ref, message: m, severity: "error" })),
        ...r.warnings.map((m) => ({ file_name: r.fileName, record_ref: r.ref, message: m, severity: "warning" })),
      ]),
    ].slice(0, 5000);
    if (errRows.length) {
      await supabase.from("import_errors").insert(errRows.map((e) => ({ ...e, organization_id: ctx.org.id, import_job_id: jobId })));
    }
    return NextResponse.json({ jobId });
  } catch (e) {
    return NextResponse.json({ error: friendlyError(e) }, { status: 400 });
  }
}
