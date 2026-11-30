/**
 * Safe, schema-agnostic XML parsing for CIRCE exports.
 *
 * Security:
 *  - Documents containing a DOCTYPE / ENTITY declaration are rejected outright (prevents XXE and
 *    entity-expansion "billion laughs" attacks). fast-xml-parser never fetches external resources,
 *    and entity processing is disabled as a second layer.
 *  - Size and depth limits bound CPU/memory use.
 */
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { parseItalianDate } from "@/lib/format";
import type { SystemCategory } from "@/lib/domain";
import {
  ADDRESS_FIELDS,
  GENERATOR_FIELDS,
  RESPONSIBLE_FIELDS,
  SYSTEM_FIELDS,
  type ImportMapping,
} from "./mapping";

export const MAX_XML_BYTES = 10 * 1024 * 1024;
const MAX_DEPTH = 64;

export type XmlNode = { [key: string]: XmlValue };
export type XmlValue = string | XmlNode | XmlValue[];

export class XmlImportError extends Error {
  constructor(message: string, public readonly line?: number) {
    super(message);
  }
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false,
  htmlEntities: false,
  trimValues: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
  textNodeName: "#text",
  allowBooleanAttributes: true,
});

/** Parses XML text into a plain object tree. Throws XmlImportError with an Italian message. */
export function parseXml(input: string | Uint8Array): XmlNode {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  if (bytes.byteLength > MAX_XML_BYTES) throw new XmlImportError("File XML troppo grande (massimo 10 MB).");
  let text = typeof input === "string" ? input : decodeXml(bytes);
  text = text.replace(/^﻿/, "");
  if (/<!DOCTYPE/i.test(text) || /<!ENTITY/i.test(text)) {
    throw new XmlImportError("Il file contiene una dichiarazione DOCTYPE/ENTITY e non può essere importato per motivi di sicurezza.");
  }
  const valid = XMLValidator.validate(text, { allowBooleanAttributes: true });
  if (valid !== true) {
    throw new XmlImportError(`XML non valido: ${translateXmlError(valid.err.msg)} (riga ${valid.err.line})`, valid.err.line);
  }
  const tree = parser.parse(text) as XmlNode;
  if (depthOf(tree) > MAX_DEPTH) throw new XmlImportError("Struttura XML troppo profonda.");
  const roots = Object.keys(tree).filter((k) => !k.startsWith("@") && k !== "#text");
  if (roots.length === 0) throw new XmlImportError("Il file XML non contiene dati.");
  return tree;
}

function decodeXml(bytes: Uint8Array): string {
  // Real UTF-16 files start with a byte-order mark. (CIRCE exports often DECLARE utf-16 but are
  // actually UTF-8/ASCII without a BOM: those are handled as UTF-8 below.)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  // Respect a declared ISO-8859-1 / windows-1252 encoding (common in Italian PA exports).
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const m = /encoding\s*=\s*["']([A-Za-z0-9_-]+)["']/i.exec(head);
  const enc = m?.[1]?.toLowerCase();
  if (enc && ["iso-8859-1", "latin1", "windows-1252", "cp1252", "iso-8859-15"].includes(enc)) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function translateXmlError(msg: string): string {
  if (/closing tag/i.test(msg)) return "tag di chiusura non corrispondente";
  if (/unclosed/i.test(msg)) return "tag non chiuso";
  if (/attribute/i.test(msg)) return "attributo non valido";
  return msg;
}

function depthOf(v: XmlValue, d = 0): number {
  if (d > MAX_DEPTH) return d;
  if (Array.isArray(v)) return Math.max(d, ...v.map((x) => depthOf(x, d)));
  if (v && typeof v === "object") return Math.max(d, ...Object.values(v).map((x) => depthOf(x, d + 1)));
  return d;
}

/* ─── Path evaluation ────────────────────────────────────────────────────── */

function textOf(v: XmlValue | undefined): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") return v.trim() || null;
  if (Array.isArray(v)) return textOf(v[0]);
  if (typeof v === "object" && "#text" in v) return textOf(v["#text"]);
  return null;
}

function childrenNamed(node: XmlValue, name: string): XmlValue[] {
  if (Array.isArray(node)) return node.flatMap((n) => childrenNamed(n, name));
  if (!node || typeof node !== "object") return [];
  const lower = name.toLowerCase();
  const out: XmlValue[] = [];
  for (const [k, v] of Object.entries(node)) {
    if (k.toLowerCase() === lower) {
      if (Array.isArray(v)) out.push(...v);
      else out.push(v);
    }
  }
  return out;
}

function descendantsNamed(node: XmlValue, name: string, acc: XmlValue[] = [], depth = 0): XmlValue[] {
  if (depth > MAX_DEPTH) return acc;
  if (Array.isArray(node)) {
    node.forEach((n) => descendantsNamed(n, name, acc, depth + 1));
    return acc;
  }
  if (!node || typeof node !== "object") return acc;
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith("@") || k === "#text") continue;
    if (k.toLowerCase() === lower) {
      if (Array.isArray(v)) acc.push(...v);
      else acc.push(v);
    }
    descendantsNamed(v, name, acc, depth + 1);
  }
  return acc;
}

/** Like selectAll, but accepts several alternative paths separated by commas and concatenates the results. */
export function selectMany(node: XmlValue, paths: string): XmlValue[] {
  return paths
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => selectAll(node, p));
}

/** Returns all nodes/values matched by a path (see mapping.ts for syntax). */
export function selectAll(node: XmlValue, path: string): XmlValue[] {
  const p = path.trim();
  if (!p) return [node];
  let current: XmlValue[] = [node];
  let rest = p;
  if (rest.startsWith("//")) {
    const [first, ...others] = rest.slice(2).split("/").filter(Boolean);
    if (!first) return [];
    if (first.startsWith("@")) {
      current = descendantsAttr(node, first.slice(1));
    } else {
      current = descendantsNamed(node, first);
    }
    rest = others.join("/");
  }
  for (const seg of rest.split("/").filter(Boolean)) {
    if (seg.startsWith("@")) {
      const attr = `@${seg.slice(1).toLowerCase()}`;
      current = current.flatMap((n) => {
        if (!n || typeof n !== "object" || Array.isArray(n)) return [];
        const hit = Object.entries(n).find(([k]) => k.toLowerCase() === attr);
        return hit ? [hit[1]] : [];
      });
    } else {
      current = current.flatMap((n) => childrenNamed(n, seg));
    }
  }
  return current;
}

function descendantsAttr(node: XmlValue, attr: string, acc: XmlValue[] = [], depth = 0): XmlValue[] {
  if (depth > MAX_DEPTH) return acc;
  if (Array.isArray(node)) {
    node.forEach((n) => descendantsAttr(n, attr, acc, depth + 1));
    return acc;
  }
  if (!node || typeof node !== "object") return acc;
  const key = `@${attr.toLowerCase()}`;
  for (const [k, v] of Object.entries(node)) {
    if (k.toLowerCase() === key) acc.push(v);
    else if (!k.startsWith("@")) descendantsAttr(v, attr, acc, depth + 1);
  }
  return acc;
}

/** First non-empty text value among candidate paths. */
export function pick(node: XmlValue, candidates: string[]): string | null {
  for (const c of candidates) {
    for (const v of selectAll(node, c)) {
      const t = textOf(v);
      if (t) return t;
    }
  }
  return null;
}

/* ─── Path discovery (for the mapping editor) ───────────────────────────── */

export interface DiscoveredPath {
  path: string;
  count: number;
  samples: string[];
}

export function discoverPaths(tree: XmlNode, limit = 400): DiscoveredPath[] {
  const map = new Map<string, DiscoveredPath>();
  const walk = (v: XmlValue, path: string, depth: number) => {
    if (depth > MAX_DEPTH || map.size > limit * 2) return;
    if (Array.isArray(v)) {
      v.forEach((x) => walk(x, path, depth));
      return;
    }
    if (v && typeof v === "object") {
      for (const [k, child] of Object.entries(v)) {
        if (k === "#text") {
          record(path, child);
          continue;
        }
        walk(child, path ? `${path}/${k}` : k, depth + 1);
      }
      return;
    }
    record(path, v);
  };
  const record = (path: string, v: XmlValue) => {
    const t = textOf(v);
    if (!t) return;
    const e = map.get(path) ?? { path, count: 0, samples: [] };
    e.count++;
    if (e.samples.length < 3 && !e.samples.includes(t)) e.samples.push(t.slice(0, 80));
    map.set(path, e);
  };
  walk(tree, "", 0);
  return [...map.values()].sort((a, b) => a.path.localeCompare(b.path)).slice(0, limit);
}

/* ─── Normalisation ─────────────────────────────────────────────────────── */

export function parseDecimal(v: string | null): number | null {
  if (!v) return null;
  const cleaned = v.replace(/[^\d,.-]/g, "");
  if (!cleaned) return null;
  // "1.234,5" → 1234.5 ; "24,5" → 24.5 ; "24.5" → 24.5
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 && n < 1_000_000 ? n : null;
}

export function inferCategory(raw: string | null, fuel?: string | null): SystemCategory {
  const s = `${raw ?? ""} ${fuel ?? ""}`.toLowerCase();
  if (/ibrid/.test(s)) return "sistema_ibrido";
  if (/pompa\s*di\s*calore|\bpdc\b|heat\s*pump|geotermic/.test(s)) return "pompa_di_calore";
  if (/condizionat|climatizz|split|refrigerat/.test(s)) return "climatizzatore";
  if (/solare|collettor/.test(s)) return "solare_termico";
  if (/biomass|pellet|legna|cippato|bricchett/.test(s)) return "caldaia_biomassa";
  if (/condensaz/.test(s)) return "caldaia_condensazione";
  if (/caldaia|generatore\s*a\s*combustione|gas|metano|gpl|gasolio/.test(s)) return "caldaia_gas";
  return "altro";
}

export interface ImportGenerator {
  category: string | null;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  installation_date: string | null;
  thermal_power_kw: number | null;
  fuel_type: string | null;
}

export interface ImportRecord {
  ref: string; // "file.xml#1"
  fileName: string;
  index: number;
  system: {
    circe_code: string | null;
    regional_code: string | null;
    category: SystemCategory;
    category_raw: string | null;
    manufacturer: string | null;
    model: string | null;
    serial_number: string | null;
    installation_date: string | null;
    thermal_power_kw: number | null;
    fuel_type: string | null;
    last_maintenance_date: string | null;
    next_maintenance_date: string | null;
  };
  responsible: Record<(typeof RESPONSIBLE_FIELDS)[number], string | null>;
  address: { address: string | null; postal_code: string | null; municipality: string | null; province: string | null };
  generators: ImportGenerator[];
  maintenance: { date: string; notes: string | null }[];
  inspections: { date: string | null; next_date: string | null; result: string | null; report_code: string | null; section: string }[];
  warnings: string[];
  errors: string[];
}

function dateOrWarn(value: string | null, label: string, warnings: string[]): string | null {
  if (!value) return null;
  const d = parseItalianDate(value);
  if (!d) warnings.push(`${label}: data non riconosciuta "${value.slice(0, 30)}"`);
  return d;
}

/** Finds the repeating "system" element when the mapping does not specify one. */
export function autoDetectRecordPath(tree: XmlNode, mapping: ImportMapping): string {
  const rootKey = Object.keys(tree).find((k) => !k.startsWith("@") && k !== "#text");
  if (!rootKey) return "";
  const root = tree[rootKey];
  if (root && typeof root === "object" && !Array.isArray(root)) {
    for (const [k, v] of Object.entries(root)) {
      if (k.startsWith("@") || k === "#text") continue;
      const items = Array.isArray(v) ? v : [v];
      if (items.length >= 1 && items.every((it) => it && typeof it === "object")) {
        const withCode = items.filter((it) => pick(it, mapping.system.circe_code) || pick(it, mapping.system.serial_number));
        if (Array.isArray(v) && withCode.length >= 2) return `${rootKey}/${k}`;
      }
    }
  }
  return rootKey;
}

/** Applies a mapping to a parsed document, producing normalised records. */
export function extractRecords(tree: XmlNode, mapping: ImportMapping, fileName: string): ImportRecord[] {
  const recordPath = mapping.recordPath.trim() || autoDetectRecordPath(tree, mapping);
  const nodes = selectAll(tree, recordPath).filter((n) => n && typeof n === "object");
  return nodes.map((node, i) => {
    const warnings: string[] = [];
    const errors: string[] = [];
    const sys = Object.fromEntries(SYSTEM_FIELDS.map((f) => [f, pick(node, mapping.system[f])])) as Record<string, string | null>;
    const resp = Object.fromEntries(RESPONSIBLE_FIELDS.map((f) => [f, pick(node, mapping.responsible[f])])) as ImportRecord["responsible"];
    const addr = Object.fromEntries(ADDRESS_FIELDS.map((f) => [f, pick(node, mapping.address[f])])) as Record<string, string | null>;

    const generators: ImportGenerator[] = selectMany(node, mapping.generators.path)
      .filter((g) => g && typeof g === "object")
      .slice(0, 20)
      .map((g) => {
        const raw = Object.fromEntries(GENERATOR_FIELDS.map((f) => [f, pick(g, mapping.generators.fields[f])])) as Record<string, string | null>;
        return {
          category: raw.category,
          manufacturer: raw.manufacturer,
          model: raw.model,
          serial_number: raw.serial_number,
          installation_date: dateOrWarn(raw.installation_date, "Data installazione generatore", warnings),
          thermal_power_kw: parseDecimal(raw.thermal_power_kw),
          fuel_type: raw.fuel_type,
        };
      });

    const maintenance = selectMany(node, mapping.maintenance.path)
      .slice(0, 100)
      .map((m) => ({
        date: dateOrWarn(pick(m, mapping.maintenance.fields.date), "Data manutenzione", warnings),
        notes: pick(m, mapping.maintenance.fields.notes),
      }))
      .filter((m): m is { date: string; notes: string | null } => !!m.date)
      // the same day can appear both as a periodic check and as an operation performed
      .filter((m, i, all) => all.findIndex((x) => x.date === m.date) === i);

    const inspections = selectMany(node, mapping.inspections.path)
      .slice(0, 100)
      .map((c) => ({
        date: dateOrWarn(pick(c, mapping.inspections.fields.date), "Data controllo", warnings),
        next_date: dateOrWarn(pick(c, mapping.inspections.fields.next_date), "Data prossimo controllo", warnings),
        result: pick(c, mapping.inspections.fields.result),
        report_code: pick(c, mapping.inspections.fields.report_code),
        section: mapping.inspections.sectionLabel,
      }))
      .filter((c) => c.date || c.next_date);

    const primary = generators[0];
    const fuel = sys.fuel_type ?? primary?.fuel_type ?? null;
    const categoryRaw = sys.category ?? primary?.category ?? null;
    const street = [addr.address, addr.street_number].filter(Boolean).join(" ") || null;

    const record: ImportRecord = {
      ref: `${fileName}#${i + 1}`,
      fileName,
      index: i,
      system: {
        circe_code: sys.circe_code?.toUpperCase() ?? null,
        regional_code: sys.regional_code,
        category: inferCategory(categoryRaw, fuel),
        category_raw: categoryRaw,
        manufacturer: sys.manufacturer ?? primary?.manufacturer ?? null,
        model: sys.model ?? primary?.model ?? null,
        serial_number: sys.serial_number ?? primary?.serial_number ?? null,
        installation_date: dateOrWarn(sys.installation_date, "Data installazione", warnings) ?? primary?.installation_date ?? null,
        thermal_power_kw: parseDecimal(sys.thermal_power_kw) ?? primary?.thermal_power_kw ?? null,
        fuel_type: fuel,
        last_maintenance_date: dateOrWarn(sys.last_maintenance_date, "Data ultima manutenzione", warnings),
        next_maintenance_date: dateOrWarn(sys.next_maintenance_date, "Data prossima manutenzione", warnings),
      },
      responsible: {
        ...resp,
        tax_code: resp.tax_code ? resp.tax_code.replace(/\s/g, "").toUpperCase() : null,
        vat_number: resp.vat_number ? resp.vat_number.replace(/\s|^IT/gi, "") : null,
        email: resp.email?.toLowerCase() ?? null,
      },
      address: {
        address: street,
        postal_code: addr.postal_code && /^\d{5}$/.test(addr.postal_code) ? addr.postal_code : null,
        municipality: addr.municipality,
        province: addr.province && /^[A-Za-z]{2}$/.test(addr.province) ? addr.province.toUpperCase() : null,
      },
      generators,
      maintenance,
      inspections,
      warnings,
      errors,
    };

    // Latest maintenance date from history if not given explicitly.
    if (!record.system.last_maintenance_date && maintenance.length) {
      record.system.last_maintenance_date = maintenance.map((m) => m.date).sort().at(-1)!;
    }
    if (addr.postal_code && !record.address.postal_code) warnings.push(`CAP non valido "${addr.postal_code}"`);
    if (!record.system.circe_code && !record.system.serial_number) {
      errors.push("Codice impianto e matricola assenti: impossibile identificare l'impianto");
    }
    if (!resp.last_name && !resp.company_name && !resp.tax_code) {
      errors.push("Responsabile dell'impianto non indicato (cognome, ragione sociale o codice fiscale)");
    }
    if (!street) warnings.push("Indirizzo dell'impianto mancante");
    return record;
  });
}

/** Convenience: parse + extract, capturing file-level errors. */
export function processXmlFile(
  fileName: string,
  content: string | Uint8Array,
  mapping: ImportMapping,
): { records: ImportRecord[]; error?: string; tree?: XmlNode } {
  try {
    const tree = parseXml(content);
    const records = extractRecords(tree, mapping, fileName);
    if (records.length === 0) return { records, tree, error: "Nessun impianto trovato con la mappatura attuale" };
    return { records, tree };
  } catch (e) {
    return { records: [], error: e instanceof XmlImportError ? e.message : "File non leggibile" };
  }
}
