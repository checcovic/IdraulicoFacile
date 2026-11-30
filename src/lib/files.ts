/** File-type sniffing from magic bytes: never trust the browser-provided MIME type or extension. */

export type SniffedType = "application/pdf" | "application/xml" | "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "application/zip";

export function sniffFileType(bytes: Uint8Array): SniffedType | null {
  const b = bytes;
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (["heic", "heix", "mif1", "msf1", "hevc"].includes(brand)) return "image/heic";
  }
  if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06)) return "application/zip";
  // XML in UTF-16 (byte-order mark followed by "<")
  if ((starts(0xff, 0xfe) && b[2] === 0x3c && b[3] === 0x00) || (starts(0xfe, 0xff) && b[2] === 0x00 && b[3] === 0x3c)) {
    return "application/xml";
  }
  // XML: optional UTF-8 BOM / whitespace, then "<?xml" or a root element "<"
  let i = 0;
  if (starts(0xef, 0xbb, 0xbf)) i = 3;
  while (i < b.length && i < 64 && (b[i] === 0x20 || b[i] === 0x0a || b[i] === 0x0d || b[i] === 0x09)) i++;
  if (b[i] === 0x3c) {
    const head = new TextDecoder().decode(b.slice(i, i + 5));
    if (head === "<?xml" || /^<[A-Za-z_]/.test(head)) return "application/xml";
  }
  return null;
}

/** Safe storage object name: ASCII, no path separators, bounded length, extension preserved. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(-100);
  return cleaned || "file";
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
