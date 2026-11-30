import type { Metadata } from "next";
import { requireContext, can, isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DOCUMENT_CATEGORIES, DOCUMENT_CATEGORY_LABELS } from "@/lib/domain";
import { customerDisplayName, escapeIlike } from "@/lib/utils";
import { formatBytes } from "@/lib/files";
import { Card } from "@/components/ui/primitives";
import { PageHeader, Pagination, UpgradeNotice } from "@/components/shared";
import { FilterBar, FilterSelect, buildQuery } from "@/components/filter-bar";
import { DocumentList, DocumentUploader } from "@/components/documents";

export const metadata: Metadata = { title: "Documenti" };
const PAGE_SIZE = 30;

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; categoria?: string; page?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  if (!can(ctx, "documents")) return <UpgradeNotice feature="documents" />;
  const supabase = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);

  let q = supabase
    .from("documents")
    .select("id, file_name, category, mime_type, size_bytes, created_at, customers(first_name, last_name, company_name), systems(category, manufacturer)", { count: "exact" })
    .eq("organization_id", ctx.org.id);
  if (sp.categoria && (DOCUMENT_CATEGORIES as readonly string[]).includes(sp.categoria)) q = q.eq("category", sp.categoria);
  const term = escapeIlike(sp.q ?? "");
  if (term) q = q.ilike("file_name", `%${term}%`);
  const [{ data: docs, count }, { data: usage }] = await Promise.all([
    q.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.from("documents").select("size_bytes").eq("organization_id", ctx.org.id).limit(100000),
  ]);
  const totalBytes = (usage ?? []).reduce((s, d) => s + Number(d.size_bytes), 0);

  return (
    <>
      <PageHeader
        title="Documenti"
        description={`${count ?? 0} documenti · ${formatBytes(totalBytes)} utilizzati. Libretti, rapporti, dichiarazioni di conformità, manuali, foto e garanzie.`}
        actions={<DocumentUploader label="Carica" />}
      />
      <Card>
        <FilterBar action="/app/documenti" q={sp.q} placeholder="Nome del file…">
          <FilterSelect name="categoria" value={sp.categoria} placeholder="Tutte le categorie" options={DOCUMENT_CATEGORIES.map((c) => ({ value: c, label: DOCUMENT_CATEGORY_LABELS[c] }))} className="sm:w-56" />
        </FilterBar>
        <DocumentList
          canDelete={isAdmin(ctx)}
          documents={(docs ?? []).map((d) => {
            const c = d.customers as unknown as Parameters<typeof customerDisplayName>[0] | null;
            const s = d.systems as unknown as { manufacturer: string | null } | null;
            return { ...d, context: [c ? customerDisplayName(c) : null, s?.manufacturer].filter(Boolean).join(" · ") || undefined };
          })}
        />
        <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} hrefFor={(p) => `/app/documenti${buildQuery({ q: sp.q, categoria: sp.categoria, page: p })}`} />
      </Card>
    </>
  );
}
