/**
 * Defensive ZIP extraction for CIRCE uploads.
 *  - only *.xml entries are extracted; directories, nested archives and macOS metadata are ignored;
 *  - path traversal ("../", absolute paths) is rejected;
 *  - limits on archive size, entry count, per-file and total uncompressed size, and compression
 *    ratio (zip-bomb protection). Decompression is streamed and stopped as soon as a limit is hit.
 */
import JSZip from "jszip";
import { MAX_XML_BYTES } from "./parser";

export const ZIP_LIMITS = {
  maxArchiveBytes: 50 * 1024 * 1024,
  maxEntries: 500,
  maxTotalUncompressed: 200 * 1024 * 1024,
  maxFileUncompressed: MAX_XML_BYTES,
  maxRatio: 100,
};

export class ZipImportError extends Error {}

export interface ExtractedFile {
  name: string;
  data: Uint8Array;
}

function isUnsafePath(name: string): boolean {
  return name.includes("..") || name.startsWith("/") || name.startsWith("\\") || /^[A-Za-z]:/.test(name) || name.includes("\0");
}

export async function extractXmlFromZip(bytes: Uint8Array, limits = ZIP_LIMITS): Promise<{ files: ExtractedFile[]; skipped: string[] }> {
  if (bytes.byteLength > limits.maxArchiveBytes) throw new ZipImportError("Archivio ZIP troppo grande (massimo 50 MB).");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  } catch {
    throw new ZipImportError("Archivio ZIP non valido o danneggiato.");
  }
  const entries = Object.values(zip.files);
  if (entries.length > limits.maxEntries) throw new ZipImportError(`L'archivio contiene troppi file (massimo ${limits.maxEntries}).`);

  const files: ExtractedFile[] = [];
  const skipped: string[] = [];
  let total = 0;

  for (const entry of entries) {
    if (entry.dir) continue;
    const name = entry.name;
    // JSZip normalises "../" in names; the original (unsafe) name is kept separately.
    const original = (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName ?? name;
    if (isUnsafePath(name) || isUnsafePath(original)) {
      throw new ZipImportError(`Percorso non consentito nell'archivio: ${original.slice(0, 80)}`);
    }
    const base = name.split("/").pop() ?? name;
    if (name.startsWith("__MACOSX/") || base.startsWith("._") || !/\.xml$/i.test(base)) {
      skipped.push(name);
      continue;
    }
    // Declared sizes from the central directory (internal JSZip field) for an early ratio check.
    const meta = (entry as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
    if (meta?.uncompressedSize && meta.uncompressedSize > limits.maxFileUncompressed) {
      throw new ZipImportError(`${base}: file XML troppo grande (massimo 10 MB).`);
    }
    if (meta?.uncompressedSize && meta.compressedSize && meta.uncompressedSize / Math.max(1, meta.compressedSize) > limits.maxRatio) {
      throw new ZipImportError(`${base}: rapporto di compressione anomalo, archivio rifiutato.`);
    }
    const data = await streamWithLimit(entry, limits.maxFileUncompressed, base);
    total += data.byteLength;
    if (total > limits.maxTotalUncompressed) throw new ZipImportError("Contenuto dell'archivio troppo grande una volta decompresso.");
    files.push({ name: base, data });
  }
  return { files, skipped };
}

interface StreamHelper {
  on(event: "data", cb: (chunk: Uint8Array) => void): StreamHelper;
  on(event: "error", cb: (e: Error) => void): StreamHelper;
  on(event: "end", cb: () => void): StreamHelper;
  pause(): StreamHelper;
  resume(): StreamHelper;
}

function streamWithLimit(entry: JSZip.JSZipObject, limit: number, label: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    let done = false;
    // internalStream is public JSZip API (StreamHelper) but missing from its type definitions.
    const stream = (entry as unknown as { internalStream(type: "uint8array"): StreamHelper }).internalStream("uint8array");
    stream
      .on("data", (chunk: Uint8Array) => {
        if (done) return;
        size += chunk.byteLength;
        if (size > limit) {
          done = true;
          stream.pause();
          reject(new ZipImportError(`${label}: file XML troppo grande una volta decompresso.`));
          return;
        }
        chunks.push(chunk);
      })
      .on("error", (e: Error) => {
        if (!done) {
          done = true;
          reject(new ZipImportError(`${label}: impossibile decomprimere (${e.message}).`));
        }
      })
      .on("end", () => {
        if (done) return;
        done = true;
        const out = new Uint8Array(size);
        let offset = 0;
        for (const c of chunks) {
          out.set(c, offset);
          offset += c.byteLength;
        }
        resolve(out);
      })
      .resume();
  });
}
