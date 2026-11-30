/** Server-side input validation (zod). Every server action parses FormData through these schemas. */
import { z } from "zod";
import { APPOINTMENT_STATUSES, DOCUMENT_CATEGORIES, SYSTEM_CATEGORIES } from "@/lib/domain";
import { parseItalianDate } from "@/lib/format";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v);

export const optText = (max = 500) => z.preprocess(blankToNull, z.string().max(max).nullable().optional());
export const reqText = (max = 200, msg = "Campo obbligatorio") => z.preprocess(blankToNull, z.string({ required_error: msg, invalid_type_error: msg }).min(1, msg).max(max));

export const optEmail = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? null : v.trim().toLowerCase()) : v),
  z.string().email("Email non valida").max(254).nullable().optional(),
);
export const optPhone = z.preprocess(blankToNull, z.string().regex(/^[+\d][\d\s./-]{5,24}$/, "Numero di telefono non valido").nullable().optional());

/** Codice fiscale: 16-char personal code or 11-digit numeric (companies). Checksum verified for 16-char codes. */
export function isValidCodiceFiscale(cf: string): boolean {
  const s = cf.toUpperCase();
  if (/^\d{11}$/.test(s)) return isValidPartitaIva(s);
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(s)) return false;
  const odd: Record<string, number> = {
    0: 1, 1: 0, 2: 5, 3: 7, 4: 9, 5: 13, 6: 15, 7: 17, 8: 19, 9: 21, A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19,
    J: 21, K: 2, L: 4, M: 18, N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
  };
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    const c = s[i];
    if (i % 2 === 0) sum += odd[c];
    else sum += /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
  }
  return String.fromCharCode(65 + (sum % 26)) === s[15];
}

export function isValidPartitaIva(piva: string): boolean {
  if (!/^\d{11}$/.test(piva)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    let n = Number(piva[i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

export const optCodiceFiscale = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? null : v.replace(/\s/g, "").toUpperCase()) : v),
  z.string().refine(isValidCodiceFiscale, "Codice fiscale non valido").nullable().optional(),
);
export const optPartitaIva = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? null : v.replace(/\s|^IT/gi, "")) : v),
  z.string().refine(isValidPartitaIva, "Partita IVA non valida").nullable().optional(),
);
export const optProvince = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? null : v.trim().toUpperCase()) : v),
  z.string().regex(/^[A-Z]{2}$/, "Provincia: usa la sigla di 2 lettere").nullable().optional(),
);
export const optCap = z.preprocess(blankToNull, z.string().regex(/^\d{5}$/, "CAP non valido").nullable().optional());

/** Accepts YYYY-MM-DD (from <input type=date>) or DD/MM/YYYY. */
export const optDate = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? null : parseItalianDate(v) ?? "INVALID") : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data non valida").nullable().optional(),
);
export const reqDate = z.preprocess(
  (v) => (typeof v === "string" ? parseItalianDate(v) ?? "INVALID" : v),
  z.string({ required_error: "Data obbligatoria" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Data non valida"),
);
export const optNumber = (min = 0, max = 1_000_000) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? null : Number(v.replace(",", "."))) : v),
    z.number({ invalid_type_error: "Numero non valido" }).min(min).max(max).nullable().optional(),
  );
export const optInt = (min = 0, max = 1000) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? null : Number(v)) : v),
    z.number().int("Numero intero richiesto").min(min).max(max).nullable().optional(),
  );
export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
export const uuid = z.string().uuid("Identificativo non valido");
export const optUuid = z.preprocess(blankToNull, z.string().uuid().nullable().optional());

export const customerSchema = z
  .object({
    first_name: optText(80),
    last_name: optText(80),
    company_name: optText(160),
    tax_code: optCodiceFiscale,
    vat_number: optPartitaIva,
    phone: optPhone,
    mobile: optPhone,
    email: optEmail,
    pec: optEmail,
    address: optText(200),
    postal_code: optCap,
    municipality: optText(100),
    province: optProvince,
    notes: optText(4000),
    internal_notes: optText(4000),
    pref_email: checkbox,
    pref_sms: checkbox,
    pref_whatsapp: checkbox,
    pref_phone: checkbox,
    service_comms_opt_out: checkbox,
  })
  .refine((c) => c.last_name || c.company_name, { message: "Inserisci il cognome o la ragione sociale", path: ["last_name"] });
export type CustomerInput = z.infer<typeof customerSchema>;

export const propertySchema = z.object({
  label: optText(80),
  address: reqText(200, "Indirizzo obbligatorio"),
  postal_code: optCap,
  municipality: optText(100),
  province: optProvince,
  area: optText(80),
  latitude: optNumber(-90, 90),
  longitude: optNumber(-180, 180),
  notes: optText(1000),
});

export const systemSchema = z.object({
  customer_id: uuid,
  property_id: optUuid,
  category: z.enum(SYSTEM_CATEGORIES),
  manufacturer: optText(100),
  model: optText(100),
  serial_number: optText(100),
  installation_date: optDate,
  thermal_power_kw: optNumber(0, 100_000),
  fuel_type: optText(60),
  refrigerant_type: optText(40),
  refrigerant_kg: optNumber(0, 10_000),
  regional_code: optText(60),
  circe_code: optText(60),
  last_maintenance_date: optDate,
  next_maintenance_date: optDate,
  maintenance_interval_months: optInt(1, 120),
  interval_basis: optText(200),
  last_efficiency_check: optDate,
  next_efficiency_check: optDate,
  efficiency_interval_months: optInt(1, 120),
  warranty_expires_on: optDate,
  notes: optText(4000),
});
export type SystemInput = z.infer<typeof systemSchema>;

export const completeMaintenanceSchema = z.object({
  record_id: uuid,
  completed_on: reqDate,
  price: optNumber(0, 100_000),
  notes: optText(4000),
  technician_id: optUuid,
  create_next: checkbox,
});

export const appointmentSchema = z.object({
  id: optUuid,
  customer_id: optUuid,
  system_id: optUuid,
  maintenance_record_id: optUuid,
  technician_id: optUuid,
  title: reqText(120),
  date: reqDate,
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Ora non valida"),
  duration_minutes: z.coerce.number().int().min(15).max(600),
  status: z.enum(APPOINTMENT_STATUSES).default("confermato"),
  address: optText(250),
  notes: optText(2000),
});

export const documentMetaSchema = z.object({
  category: z.enum(DOCUMENT_CATEGORIES),
  customer_id: optUuid,
  system_id: optUuid,
  property_id: optUuid,
});

export const technicianSchema = z.object({
  full_name: reqText(120, "Nome obbligatorio"),
  phone: optPhone,
  email: optEmail,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563eb"),
  availability_notes: optText(1000),
  active: checkbox,
});

export const bookingRequestSchema = z.object({
  name: reqText(120, "Inserisci il tuo nome"),
  phone: z.preprocess(blankToNull, z.string({ required_error: "Inserisci un numero di telefono" }).regex(/^[+\d][\d\s./-]{5,24}$/, "Numero di telefono non valido")),
  email: optEmail,
  address: reqText(200, "Inserisci l'indirizzo dell'impianto"),
  municipality: reqText(100, "Inserisci il comune"),
  preferred_date: reqDate,
  preferred_time: z.enum(["mattina", "pomeriggio"]),
  message: optText(1000),
  privacy: z.literal("on", { errorMap: () => ({ message: "È necessario prendere visione dell'informativa privacy" }) }),
  website: z.string().max(0).optional(), // honeypot
});
