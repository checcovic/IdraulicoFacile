"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileArchive, FileCode2, Loader2, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/primitives";
import { formatBytes } from "@/lib/files";
import { cn } from "@/lib/utils";

export function UploadZone({ mappings }: { mappings: { id: string; name: string; is_default: boolean }[] }) {
  const router = useRouter();
  const [files, setFiles] = React.useState<File[]>([]);
  const [dragging, setDragging] = React.useState(false);
  const [progress, setProgress] = React.useState<number | null>(null);
  const [phase, setPhase] = React.useState<"idle" | "upload" | "analyze">("idle");
  const [mappingId, setMappingId] = React.useState(mappings.find((m) => m.is_default)?.id ?? "");
  const input = React.useRef<HTMLInputElement>(null);

  const add = (list: FileList | null) => {
    if (!list) return;
    const accepted = Array.from(list).filter((f) => /\.(xml|zip)$/i.test(f.name));
    if (accepted.length < list.length) toast.warning("Alcuni file sono stati ignorati: sono accettati solo .xml e .zip");
    setFiles((prev) => [...prev, ...accepted].slice(0, 50));
  };

  const upload = () => {
    if (!files.length) return;
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    if (mappingId) fd.set("mapping_id", mappingId);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/import/upload");
    setPhase("upload");
    setProgress(0);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
      if (e.loaded === e.total) setPhase("analyze");
    };
    xhr.onload = () => {
      setPhase("idle");
      setProgress(null);
      let body: { jobId?: string; error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.jobId) {
        toast.success("File analizzati: controlla l'anteprima prima di importare");
        router.push(`/app/importazione/${body.jobId}`);
      } else {
        toast.error(body.error ?? "Caricamento non riuscito");
      }
    };
    xhr.onerror = () => {
      setPhase("idle");
      setProgress(null);
      toast.error("Errore di rete durante il caricamento");
    };
    xhr.send(fd);
  };

  const busy = phase !== "idle";
  const total = files.reduce((s, f) => s + f.size, 0);

  return (
    <div className="grid gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(e.dataTransfer.files);
        }}
        onClick={() => !busy && input.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors",
          dragging ? "border-primary bg-accent" : "border-border hover:border-foreground/20 hover:bg-muted/40",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <UploadCloud className="mb-3 size-8 text-muted-foreground" />
        <p className="text-sm font-medium">Trascina qui i file XML esportati da CIRCE o un archivio ZIP</p>
        <p className="mt-1 text-xs text-muted-foreground">Oppure fai clic per selezionarli · fino a 50 file, 10 MB per XML, 50 MB per ZIP</p>
        <input ref={input} type="file" accept=".xml,.zip,application/xml,text/xml,application/zip" multiple hidden onChange={(e) => add(e.target.files)} />
      </div>

      {files.length > 0 && (
        <div className="rounded-lg border">
          <ul className="max-h-56 divide-y overflow-y-auto">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                {/\.zip$/i.test(f.name) ? <FileArchive className="size-4 text-muted-foreground" /> : <FileCode2 className="size-4 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                {!busy && (
                  <button aria-label="Rimuovi" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-foreground">
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3 border-t p-3 sm:flex-row sm:items-center">
            <span className="text-xs text-muted-foreground">
              {files.length} file · {formatBytes(total)}
            </span>
            <NativeSelect value={mappingId} onChange={(e) => setMappingId(e.target.value)} className="h-8 sm:ml-auto sm:w-64" aria-label="Mappatura">
              <option value="">Mappatura predefinita di sistema</option>
              {mappings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.is_default ? " (predefinita)" : ""}
                </option>
              ))}
            </NativeSelect>
            <Button onClick={upload} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {phase === "upload" ? `Caricamento ${progress ?? 0}%` : phase === "analyze" ? "Analisi e validazione…" : "Analizza file"}
            </Button>
          </div>
          {progress !== null && (
            <div className="h-1 bg-muted">
              <div className="h-full bg-primary transition-[width]" style={{ width: `${phase === "analyze" ? 100 : progress}%` }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
