"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Eye, FileImage, FileText, FileCode2, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect } from "@/components/ui/primitives";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/overlays";
import { ActionButton } from "@/components/action-form";
import { EmptyState } from "@/components/shared";
import { DOCUMENT_CATEGORIES, DOCUMENT_CATEGORY_LABELS, type DocumentCategory } from "@/lib/domain";
import { formatBytes } from "@/lib/files";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteDocument, uploadDocuments } from "@/app/app/documenti/actions";

export function DocumentUploader({
  customerId,
  systemId,
  systems,
  defaultCategory = "altro",
  label = "Carica documenti",
}: {
  customerId?: string;
  systemId?: string;
  systems?: { id: string; label: string }[];
  defaultCategory?: DocumentCategory;
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [files, setFiles] = React.useState<File[]>([]);
  const [dragging, setDragging] = React.useState(false);
  const [pending, start] = React.useTransition();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setFiles((prev) => [...prev, ...Array.from(list)].slice(0, 10));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setFiles([]);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Upload /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Carica documenti</DialogTitle>
          <DialogDescription>PDF, XML o immagini (JPG, PNG, WEBP, HEIC). Massimo 25 MB per file, 10 file per volta.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            fd.delete("files");
            files.forEach((f) => fd.append("files", f));
            start(async () => {
              const res = await uploadDocuments(fd);
              if (!res.ok) {
                toast.error(res.error);
                return;
              }
              toast.success(res.message ?? "Caricato");
              setOpen(false);
              setFiles([]);
              router.refresh();
            });
          }}
        >
          {customerId && <input type="hidden" name="customer_id" value={customerId} />}
          {systemId && <input type="hidden" name="system_id" value={systemId} />}
          <Field label="Categoria" htmlFor="doc_category">
            <NativeSelect id="doc_category" name="category" defaultValue={defaultCategory}>
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {DOCUMENT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {!systemId && systems && systems.length > 0 && (
            <Field label="Impianto (facoltativo)" htmlFor="doc_system">
              <NativeSelect id="doc_system" name="system_id" defaultValue="">
                <option value="">Nessun impianto specifico</option>
                {systems.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center text-sm transition-colors",
              dragging ? "border-primary bg-accent" : "hover:bg-muted/50",
            )}
          >
            <Upload className="mb-2 size-5 text-muted-foreground" />
            <span>Trascina qui i file oppure fai clic per sceglierli</span>
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              accept=".pdf,.xml,.jpg,.jpeg,.png,.webp,.heic,application/pdf,text/xml,application/xml,image/*"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>
          {files.length > 0 && (
            <ul className="grid gap-1 text-sm">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2.5 py-1.5">
                  <span className="truncate">{f.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Annulla
            </Button>
            <Button type="submit" disabled={pending || files.length === 0}>
              {pending && <Loader2 className="animate-spin" />}
              Carica {files.length > 0 ? `(${files.length})` : ""}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface DocumentRow {
  id: string;
  file_name: string;
  category: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  context?: string;
}

export function DocumentList({ documents, canDelete }: { documents: DocumentRow[]; canDelete: boolean }) {
  if (documents.length === 0) return <EmptyState icon={FileText} title="Nessun documento" className="py-10" />;
  return (
    <ul className="divide-y border-t">
      {documents.map((d) => {
        const Icon = d.mime_type.startsWith("image/") ? FileImage : d.mime_type.includes("xml") ? FileCode2 : FileText;
        return (
          <li key={d.id} className="flex items-center gap-3 px-5 py-2.5">
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{d.file_name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {[DOCUMENT_CATEGORY_LABELS[d.category as DocumentCategory], d.context, formatBytes(d.size_bytes), formatDate(d.created_at)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <Button variant="ghost" size="icon-sm" asChild aria-label="Apri">
              <a href={`/api/documents/${d.id}`} target="_blank" rel="noopener noreferrer">
                <Eye />
              </a>
            </Button>
            <Button variant="ghost" size="icon-sm" asChild aria-label="Scarica">
              <a href={`/api/documents/${d.id}?download=1`}>
                <Download />
              </a>
            </Button>
            {canDelete && (
              <ActionButton variant="ghost" size="icon-sm" aria-label="Elimina" action={deleteDocument.bind(null, d.id)} confirm={`Eliminare "${d.file_name}"?`}>
                <Trash2 />
              </ActionButton>
            )}
          </li>
        );
      })}
    </ul>
  );
}
