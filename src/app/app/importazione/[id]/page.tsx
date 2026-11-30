import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, Trash2 } from "lucide-react";
import { requireContext, can, isAdmin, isStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { normalizeMapping } from "@/lib/circe/mapping";
import type { ImportSummary } from "@/lib/circe/service";
import { Button } from "@/components/ui/button";
import { PageHeader, UpgradeNotice } from "@/components/shared";
import { ActionButton } from "@/components/action-form";
import { ImportReview } from "./import-review";
import { deleteImportJob } from "../actions";

export const metadata: Metadata = { title: "Anteprima importazione" };

export default async function ImportJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  if (!can(ctx, "circe_import")) return <UpgradeNotice feature="circe_import" />;
  if (!isStaff(ctx)) notFound();
  const supabase = await createClient();
  const { data: job } = await supabase.from("import_jobs").select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!job) notFound();
  const { data: errors } = await supabase
    .from("import_errors")
    .select("id, file_name, record_ref, severity, message")
    .eq("import_job_id", id)
    .order("created_at")
    .limit(1000);

  const summary = job.summary as ImportSummary;
  return (
    <>
      <PageHeader
        title="Importazione CIRCE"
        description={`${formatDateTime(job.created_at)} · ${(job.file_names as string[]).length} file · mappatura: ${summary.mappingName}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/api/export/importazione/${id}?format=xlsx`}><Download /> Report Excel</a>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/api/export/importazione/${id}?format=csv`}><Download /> Report CSV</a>
            </Button>
            {isAdmin(ctx) && (
              <ActionButton
                variant="ghost"
                action={deleteImportJob.bind(null, id)}
                redirectTo="/app/importazione"
                confirm="Eliminare questa importazione dallo storico? I dati già importati non verranno toccati."
              >
                <Trash2 /> Elimina
              </ActionButton>
            )}
          </>
        }
      />
      <ImportReview
        jobId={id}
        status={job.status}
        summary={summary}
        mapping={normalizeMapping(job.mapping)}
        counts={{ created: job.created_count, updated: job.updated_count, skipped: job.skipped_count, errors: job.error_count }}
        errors={errors ?? []}
        canSaveMapping={isAdmin(ctx)}
      />
    </>
  );
}
