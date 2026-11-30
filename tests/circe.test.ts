import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { DEFAULT_MAPPING, normalizeMapping } from "@/lib/circe/mapping";
import { discoverPaths, extractRecords, inferCategory, parseDecimal, parseXml, processXmlFile, selectAll } from "@/lib/circe/parser";
import { extractXmlFromZip, ZipImportError } from "@/lib/circe/zip";
import { matchRecords, type ExistingCustomer, type ExistingSystem } from "@/lib/circe/match";
import { sniffFileType } from "@/lib/files";

const sample = readFileSync(path.resolve(__dirname, "fixtures/circe-esempio-fittizio.xml"), "utf8");

describe("safe XML parsing", () => {
  it("parses namespaced XML and strips prefixes", () => {
    const tree = parseXml(sample);
    expect(selectAll(tree, "//Impianto")).toHaveLength(3);
    expect(selectAll(tree, "//Impianto/@codiceImpianto")).toEqual(["VEN0000001"]);
  });

  it("rejects DOCTYPE / external entity declarations (XXE)", () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><a>&xxe;</a>`;
    expect(() => parseXml(xxe)).toThrow(/DOCTYPE/);
  });

  it("rejects entity-expansion bombs", () => {
    const bomb = `<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><lolz>&lol2;</lolz>`;
    expect(() => parseXml(bomb)).toThrow();
  });

  it("reports malformed XML with a line number", () => {
    expect(() => parseXml("<a>\n<b></a>")).toThrow(/riga/);
  });

  it("decodes ISO-8859-1 encoded files", () => {
    const latin1 = new Uint8Array([
      ...new TextEncoder().encode('<?xml version="1.0" encoding="ISO-8859-1"?><r><Comune>Citt'),
      0xe0,
      ...new TextEncoder().encode("</Comune></r>"),
    ]);
    const tree = parseXml(latin1);
    expect(selectAll(tree, "//Comune")).toEqual(["Città"]);
  });
});

describe("record extraction with the default mapping", () => {
  const { records, error } = processXmlFile("esempio.xml", sample, DEFAULT_MAPPING);

  it("auto-detects the repeating system element", () => {
    expect(error).toBeUndefined();
    expect(records).toHaveLength(3);
  });

  it("extracts system, responsible and address fields", () => {
    const r = records[0];
    expect(r.system.circe_code).toBe("VEN0000001");
    expect(r.system.category).toBe("caldaia_condensazione");
    expect(r.system.manufacturer).toBe("Termoalfa");
    expect(r.system.serial_number).toBe("SN-0001");
    expect(r.system.installation_date).toBe("2018-03-15");
    expect(r.system.thermal_power_kw).toBe(24.5);
    expect(r.responsible.tax_code).toBe("RSSMRA85T10A562S");
    expect(r.responsible.email).toBe("mario.esempio@esempio.test");
    expect(r.address).toEqual({ address: "Via delle Prove 12", postal_code: "31100", municipality: "Treviso", province: "TV" });
  });

  it("handles multiple generators, maintenance history and inspections", () => {
    const r = records[0];
    expect(r.generators).toHaveLength(2);
    expect(r.generators[1].manufacturer).toBe("Sole Prova");
    expect(r.maintenance.map((m) => m.date)).toEqual(["2024-10-10", "2025-10-08"]);
    expect(r.system.last_maintenance_date).toBe("2025-10-08");
    expect(r.inspections[0]).toMatchObject({ date: "2025-10-08", result: "Conforme", report_code: "R-2025-001" });
  });

  it("collects warnings for invalid values instead of inventing data", () => {
    const r = records[1];
    expect(r.system.installation_date).toBeNull();
    expect(r.warnings.join(" ")).toMatch(/31\/02\/2020/);
    expect(r.address.postal_code).toBeNull();
    expect(r.system.category).toBe("pompa_di_calore");
    expect(r.errors).toHaveLength(0);
  });

  it("flags records that cannot be identified", () => {
    expect(records[2].errors.length).toBeGreaterThan(0);
  });

  it("supports a custom mapping configured from real samples", () => {
    const xml = `<Export><Riga><Cod>X1</Cod><Prop><CF>RSSMRA85T10A562S</CF><Cogn>Rossi</Cogn></Prop><Gen tipo="Caldaia"><Brand>Acme</Brand></Gen></Riga><Riga><Cod>X2</Cod><Prop><Cogn>Bianchi</Cogn></Prop></Riga></Export>`;
    const mapping = normalizeMapping({
      recordPath: "Export/Riga",
      system: { circe_code: ["Cod"], manufacturer: ["Gen/Brand"], category: ["Gen/@tipo"] },
      responsible: { tax_code: ["Prop/CF"], last_name: ["Prop/Cogn"] },
    });
    const recs = extractRecords(parseXml(xml), mapping, "custom.xml");
    expect(recs.map((r) => r.system.circe_code)).toEqual(["X1", "X2"]);
    expect(recs[0].system.manufacturer).toBe("Acme");
    expect(recs[0].system.category).toBe("caldaia_gas");
  });

  it("discovers paths with sample values for the mapping editor", () => {
    const paths = discoverPaths(parseXml(sample));
    const p = paths.find((x) => x.path.endsWith("Impianto/Generatore/Marca"));
    expect(p?.samples).toContain("Termoalfa");
  });
});

describe("real CIRCE LibrettoImpianto structure (fictional values)", () => {
  const libretto = readFileSync(path.resolve(__dirname, "fixtures/circe-libretto-fittizio.xml"));
  const { records, error } = processXmlFile("libretto.xml", new Uint8Array(libretto), DEFAULT_MAPPING);
  const r = records[0];

  it("reads one system per file, including attribute values", () => {
    expect(error).toBeUndefined();
    expect(records).toHaveLength(1);
    expect(r.system).toMatchObject({
      circe_code: "999000000001",
      category: "caldaia_condensazione",
      manufacturer: "Termoalfa",
      serial_number: "SN-FITT-1",
      installation_date: "2012-12-01",
      thermal_power_kw: 24.5,
    });
    expect(r.responsible).toMatchObject({ first_name: "Mario", last_name: "Esempio", tax_code: "RSSMRA85T10A562S" });
    expect(r.address).toMatchObject({ address: "Via Esempio 7", municipality: "Portogruaro", province: "VE" });
    expect(r.errors).toEqual([]);
  });

  it("uses section 11.1 periodic checks and operations as maintenance history, without duplicates", () => {
    expect(r.maintenance.map((m) => m.date)).toEqual(["2024-10-15", "2025-10-18"]);
    expect(r.system.last_maintenance_date).toBe("2025-10-18");
    expect(r.generators).toHaveLength(1);
  });

  it("keeps energy efficiency checks separate", () => {
    expect(r.inspections.map((i) => i.date)).toEqual(["2024-10-15", "2025-10-18"]);
  });

  it("does not mistake signature names (Firma/Nome) for the responsible person", () => {
    expect(r.responsible.first_name).toBe("Mario");
  });
});

describe("normalisation helpers", () => {
  it("parses Italian decimals", () => {
    expect(parseDecimal("24,5")).toBe(24.5);
    expect(parseDecimal("1.234,5 kW")).toBe(1234.5);
    expect(parseDecimal("abc")).toBeNull();
  });
  it("infers categories conservatively", () => {
    expect(inferCategory("Generatore a combustione", "Pellet")).toBe("caldaia_biomassa");
    expect(inferCategory("Macchina frigorifera", null)).toBe("altro");
    expect(inferCategory("Split", null)).toBe("climatizzatore");
  });
});

describe("duplicate detection and customer matching", () => {
  const { records } = processXmlFile("esempio.xml", sample, DEFAULT_MAPPING);
  const systems: ExistingSystem[] = [
    {
      id: "s1", customer_id: "c1", circe_code: "ven0000001", regional_code: null, serial_number: "SN-0001", manufacturer: "Termoalfa",
      model: "Condens 20", category: "caldaia_condensazione", installation_date: "2018-03-15", thermal_power_kw: 24.5, fuel_type: "Gas naturale", last_maintenance_date: null,
    },
  ];
  const customers: ExistingCustomer[] = [
    { id: "c1", first_name: "Mario", last_name: "Esempio", company_name: null, tax_code: "RSSMRA85T10A562S", vat_number: null, email: null, municipality: "Treviso" },
    { id: "c2", first_name: null, last_name: null, company_name: "Condominio Esempio", tax_code: null, vat_number: null, email: null, municipality: "Mestre" },
  ];
  const matches = matchRecords(records, systems, customers);

  it("detects existing systems by CIRCE code and lists only real differences", () => {
    expect(matches[0].status).toBe("duplicate");
    expect(matches[0].existingSystemId).toBe("s1");
    expect(matches[0].diffs.map((d) => d.field).sort()).toEqual(["last_maintenance_date", "model"]);
  });

  it("links customers automatically only on reliable keys", () => {
    expect(matches[0].customer).toEqual({ kind: "existing", id: "c1", reason: "codice_fiscale" });
    // Name + municipality is only a suggestion
    expect(matches[1].customer).toEqual({ kind: "suggested", id: "c2", reason: "nome_comune" });
  });

  it("marks unidentifiable records as errors", () => {
    expect(matches[2].status).toBe("error");
  });

  it("detects duplicates inside the same upload", () => {
    const twice = matchRecords([records[1], { ...records[1], ref: "b#1" }], [], []);
    expect(twice.map((m) => m.status)).toEqual(["new", "in_file_duplicate"]);
  });
});

describe("ZIP safety", () => {
  it("extracts only XML files", async () => {
    const zip = new JSZip();
    zip.file("dati/a.xml", sample);
    zip.file("leggimi.txt", "x");
    zip.file("__MACOSX/._a.xml", "x");
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    expect(sniffFileType(bytes)).toBe("application/zip");
    const { files, skipped } = await extractXmlFromZip(bytes);
    expect(files.map((f) => f.name)).toEqual(["a.xml"]);
    expect(skipped).toContain("leggimi.txt");
  });

  it("rejects path traversal entries", async () => {
    const zip = new JSZip();
    zip.file("../../evil.xml", "<a/>");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    await expect(extractXmlFromZip(bytes)).rejects.toBeInstanceOf(ZipImportError);
  });

  it("rejects highly compressed payloads (zip bomb)", async () => {
    const zip = new JSZip();
    zip.file("bomb.xml", `<a>${"A".repeat(5_000_000)}</a>`);
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 9 } });
    await expect(extractXmlFromZip(bytes)).rejects.toThrow(/compressione|grande/);
  });

  it("enforces the decompressed size limit while streaming", async () => {
    const zip = new JSZip();
    zip.file("big.xml", `<a>${"B".repeat(3000)}</a>`);
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
    await expect(extractXmlFromZip(bytes, { maxArchiveBytes: 1e9, maxEntries: 10, maxTotalUncompressed: 1e9, maxFileUncompressed: 1000, maxRatio: 1e9 })).rejects.toThrow(/grande/);
  });
});
