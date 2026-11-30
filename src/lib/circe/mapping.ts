/**
 * CIRCE import mapping.
 *
 * ServiceDue does NOT hard-code the CIRCE XML schema. A mapping tells the parser where to find
 * each value. Paths are relative to the record element, use "/" between element local names
 * (namespace prefixes are ignored, matching is case-insensitive), "@name" selects an attribute,
 * and a leading "//" searches all descendants. For every field you can list several candidate
 * paths: the first one that yields a value wins.
 *
 * The DEFAULT mapping below is a set of educated guesses based on common Italian naming used in
 * heating-registry exports. It must be verified (and adjusted from the mapping screen) against
 * real XML samples exported from CIRCE.
 */

export const SYSTEM_FIELDS = [
  "circe_code",
  "regional_code",
  "category",
  "manufacturer",
  "model",
  "serial_number",
  "installation_date",
  "thermal_power_kw",
  "fuel_type",
  "last_maintenance_date",
  "next_maintenance_date",
] as const;
export const RESPONSIBLE_FIELDS = [
  "first_name",
  "last_name",
  "company_name",
  "tax_code",
  "vat_number",
  "email",
  "pec",
  "phone",
] as const;
export const ADDRESS_FIELDS = ["address", "street_number", "postal_code", "municipality", "province"] as const;
export const GENERATOR_FIELDS = ["category", "manufacturer", "model", "serial_number", "installation_date", "thermal_power_kw", "fuel_type"] as const;
export const MAINTENANCE_FIELDS = ["date", "notes"] as const;
export const INSPECTION_FIELDS = ["date", "next_date", "result", "report_code"] as const;

export type SystemField = (typeof SYSTEM_FIELDS)[number];
export type ResponsibleField = (typeof RESPONSIBLE_FIELDS)[number];
export type AddressField = (typeof ADDRESS_FIELDS)[number];
export type GeneratorField = (typeof GENERATOR_FIELDS)[number];

export interface ImportMapping {
  version: 1;
  /** Path (from the document root) of the repeating element that represents one system. Empty = auto-detect. */
  recordPath: string;
  system: Record<SystemField, string[]>;
  responsible: Record<ResponsibleField, string[]>;
  address: Record<AddressField, string[]>;
  generators: { path: string; fields: Record<GeneratorField, string[]> };
  maintenance: { path: string; fields: Record<(typeof MAINTENANCE_FIELDS)[number], string[]> };
  inspections: { path: string; sectionLabel: string; fields: Record<(typeof INSPECTION_FIELDS)[number], string[]> };
}

export const FIELD_LABELS: Record<string, string> = {
  circe_code: "Codice impianto CIRCE",
  regional_code: "Codice catasto regionale",
  category: "Categoria generatore / impianto",
  manufacturer: "Marca (costruttore)",
  model: "Modello",
  serial_number: "Matricola",
  installation_date: "Data di installazione",
  thermal_power_kw: "Potenza termica (kW)",
  fuel_type: "Combustibile",
  last_maintenance_date: "Data ultima manutenzione",
  next_maintenance_date: "Data prossima manutenzione",
  first_name: "Nome responsabile",
  last_name: "Cognome responsabile",
  company_name: "Ragione sociale responsabile",
  tax_code: "Codice fiscale responsabile",
  vat_number: "Partita IVA responsabile",
  email: "Email responsabile",
  pec: "PEC responsabile",
  phone: "Telefono responsabile",
  address: "Indirizzo impianto",
  street_number: "Numero civico",
  postal_code: "CAP",
  municipality: "Comune",
  province: "Provincia",
  date: "Data",
  next_date: "Data prossimo controllo",
  notes: "Note",
  result: "Esito",
  report_code: "Numero rapporto",
};

/*
 * Default mapping for the CIRCE "LibrettoImpianto" XML export (one system per file), verified
 * against a real export. Structure (element names only):
 *   LibrettoImpianto/CodCatastoImpianto
 *   LibrettoImpianto/SchedaIdentificativa/ResponsabileImpianto/{Nome,Cognome,CodiceFiscale}
 *   LibrettoImpianto/SchedaIdentificativa/UbicazioneDestinazioneEdificio/{Indirizzo,NumeroCivico,Comune,Provincia}
 *   LibrettoImpianto/Generatori/GruppiTermici_Caldaie/GruppoTermico/SituazioneIniziale/{Fabbricante,Modello,Matricola,...}
 *   LibrettoImpianto/RisultatiVerifichePeriodiche/VerificheGruppiTermici_Caldaie/GruppoTermico/Verifiche/VerificaGruppoTermico/@data
 *       → section 11.1 (periodic checks of each heat generator): used as maintenance history
 *   LibrettoImpianto/RisultatiVerifichePeriodiche/VerificheGruppiTermici_Caldaie/InterventiControlloManutenzione/OperazioniEseguite/OperazioneEseguita/@data
 *       → control/maintenance operations performed: also maintenance history
 *   LibrettoImpianto/InterventiControlloEfficienzaEnergetica/Controllo/@data
 *       → energy efficiency checks: kept separate (inspections)
 * The older generic guesses are kept as fallbacks for other export formats.
 */
const SI = "Generatori/GruppiTermici_Caldaie/GruppoTermico/SituazioneIniziale";
const RESP = "SchedaIdentificativa/ResponsabileImpianto";
const UBIC = "SchedaIdentificativa/UbicazioneDestinazioneEdificio";

export const DEFAULT_MAPPING: ImportMapping = {
  version: 1,
  recordPath: "",
  system: {
    circe_code: ["CodCatastoImpianto", "//CodCatastoImpianto", "//CodiceImpianto", "//CodiceCatasto", "@codiceImpianto"],
    regional_code: ["//CodiceRegionale", "//CodiceTarga", "//Targa"],
    category: [`${SI}/Tipo`, "//SituazioneIniziale/Tipo", "//TipologiaGeneratore", "//Tipologia"],
    manufacturer: [`${SI}/Fabbricante`, "//SituazioneIniziale/Fabbricante", "//Generatore/Marca", "//Marca", "//Costruttore"],
    model: [`${SI}/Modello`, "//SituazioneIniziale/Modello", "//Generatore/Modello"],
    serial_number: [`${SI}/Matricola`, "//SituazioneIniziale/Matricola", "//Generatore/Matricola", "//NumeroMatricola"],
    installation_date: [`${SI}/@dataInstallazione`, "//SituazioneIniziale/@dataInstallazione", "//DataInstallazione"],
    thermal_power_kw: [`${SI}/PotenzaTermicaUtile`, "//SituazioneIniziale/PotenzaTermicaUtile", "//PotenzaTermicaNominale", "//PotenzaTermica"],
    fuel_type: [`${SI}/Combustibile`, "//SituazioneIniziale/Combustibile", "//Generatore/Combustibile"],
    // Derived from the latest maintenance-history date when not given explicitly.
    last_maintenance_date: ["//DataUltimaManutenzione"],
    next_maintenance_date: ["//DataProssimaManutenzione"],
  },
  responsible: {
    first_name: [`${RESP}/Nome`, "//Responsabile/Nome"],
    last_name: [`${RESP}/Cognome`, "//Responsabile/Cognome"],
    company_name: [`${RESP}/RagioneSociale`, `${RESP}/Denominazione`, "//Responsabile/RagioneSociale"],
    tax_code: [`${RESP}/CodiceFiscale`, "//Responsabile/CodiceFiscale"],
    vat_number: [`${RESP}/PartitaIva`, `${RESP}/PartitaIVA`, "//Responsabile/PartitaIva"],
    email: [`${RESP}/Email`, `${RESP}/Mail`, "//Responsabile/Email"],
    pec: [`${RESP}/PEC`, `${RESP}/Pec`],
    phone: [`${RESP}/Telefono`, `${RESP}/Cellulare`],
  },
  address: {
    address: [`${UBIC}/Indirizzo`, "//Ubicazione/Indirizzo"],
    street_number: [`${UBIC}/NumeroCivico`, "//Ubicazione/Civico"],
    postal_code: [`${UBIC}/CAP`, `${UBIC}/Cap`, "//Ubicazione/CAP"],
    municipality: [`${UBIC}/Comune`, "//Ubicazione/Comune"],
    province: [`${UBIC}/Provincia`, "//Ubicazione/Provincia"],
  },
  generators: {
    path: "Generatori/GruppiTermici_Caldaie/GruppoTermico, //Generatore",
    fields: {
      category: ["SituazioneIniziale/Tipo", "Tipologia"],
      manufacturer: ["SituazioneIniziale/Fabbricante", "Marca", "Costruttore"],
      model: ["SituazioneIniziale/Modello", "Modello"],
      serial_number: ["SituazioneIniziale/Matricola", "Matricola"],
      installation_date: ["SituazioneIniziale/@dataInstallazione", "DataInstallazione"],
      thermal_power_kw: ["SituazioneIniziale/PotenzaTermicaUtile", "PotenzaTermicaUtile", "PotenzaTermica"],
      fuel_type: ["SituazioneIniziale/Combustibile", "Combustibile"],
    },
  },
  maintenance: {
    path:
      "RisultatiVerifichePeriodiche/VerificheGruppiTermici_Caldaie/GruppoTermico/Verifiche/VerificaGruppoTermico, " +
      "RisultatiVerifichePeriodiche/VerificheGruppiTermici_Caldaie/InterventiControlloManutenzione/OperazioniEseguite/OperazioneEseguita, " +
      "//Manutenzione",
    fields: { date: ["@data", "Data", "DataIntervento"], notes: ["Annotazioni", "Note"] },
  },
  inspections: {
    path: "InterventiControlloEfficienzaEnergetica/Controllo, //ControlloEfficienza",
    sectionLabel: "Controllo di efficienza energetica",
    fields: {
      date: ["@data", "DataControllo", "Data"],
      next_date: ["@dataProssimoControllo", "DataProssimoControllo"],
      result: ["Esito"],
      report_code: ["NumeroRapporto", "CodiceRapporto"],
    },
  },
};

/** Merge a (possibly partial / older) saved mapping over the defaults. */
export function normalizeMapping(input: unknown): ImportMapping {
  const m = (typeof input === "object" && input !== null ? input : {}) as Partial<ImportMapping>;
  const arr = (v: unknown, fallback: string[]) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length <= 200).slice(0, 12) : fallback;
  const group = <K extends string>(src: unknown, def: Record<K, string[]>): Record<K, string[]> => {
    const s = (typeof src === "object" && src !== null ? src : {}) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(def).map(([k, v]) => [k, arr(s[k], v as string[])])) as Record<K, string[]>;
  };
  const str = (v: unknown, fallback: string) => (typeof v === "string" && v.length <= 200 ? v : fallback);
  return {
    version: 1,
    recordPath: str(m.recordPath, DEFAULT_MAPPING.recordPath),
    system: group(m.system, DEFAULT_MAPPING.system),
    responsible: group(m.responsible, DEFAULT_MAPPING.responsible),
    address: group(m.address, DEFAULT_MAPPING.address),
    generators: { path: str(m.generators?.path, DEFAULT_MAPPING.generators.path), fields: group(m.generators?.fields, DEFAULT_MAPPING.generators.fields) },
    maintenance: { path: str(m.maintenance?.path, DEFAULT_MAPPING.maintenance.path), fields: group(m.maintenance?.fields, DEFAULT_MAPPING.maintenance.fields) },
    inspections: {
      path: str(m.inspections?.path, DEFAULT_MAPPING.inspections.path),
      sectionLabel: str(m.inspections?.sectionLabel, DEFAULT_MAPPING.inspections.sectionLabel),
      fields: group(m.inspections?.fields, DEFAULT_MAPPING.inspections.fields),
    },
  };
}
