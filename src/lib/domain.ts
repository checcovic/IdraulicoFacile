/** Domain constants and labels shared by server and client. */

export const SYSTEM_CATEGORIES = [
  "caldaia_gas",
  "caldaia_condensazione",
  "pompa_di_calore",
  "climatizzatore",
  "sistema_ibrido",
  "caldaia_biomassa",
  "solare_termico",
  "altro",
] as const;
export type SystemCategory = (typeof SYSTEM_CATEGORIES)[number];

export const SYSTEM_CATEGORY_LABELS: Record<SystemCategory, string> = {
  caldaia_gas: "Caldaia a gas",
  caldaia_condensazione: "Caldaia a condensazione",
  pompa_di_calore: "Pompa di calore",
  climatizzatore: "Climatizzatore",
  sistema_ibrido: "Sistema ibrido",
  caldaia_biomassa: "Caldaia a biomassa",
  solare_termico: "Solare termico",
  altro: "Altro impianto termico",
};

export const MAINTENANCE_STATUSES = ["programmata", "in_scadenza", "scaduta", "completata", "annullata", "da_contattare"] as const;
export type EffectiveMaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];
export type StoredMaintenanceStatus = "programmata" | "da_contattare" | "completata" | "annullata";

export const MAINTENANCE_STATUS_LABELS: Record<EffectiveMaintenanceStatus, string> = {
  programmata: "Programmata",
  in_scadenza: "In scadenza",
  scaduta: "Scaduta",
  completata: "Completata",
  annullata: "Annullata",
  da_contattare: "Da contattare",
};

export const APPOINTMENT_STATUSES = ["richiesto", "confermato", "in_corso", "completato", "annullato"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  richiesto: "Richiesto",
  confermato: "Confermato",
  in_corso: "In corso",
  completato: "Completato",
  annullato: "Annullato",
};

export const ROLES = ["owner", "admin", "office", "technician"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  owner: "Titolare",
  admin: "Amministratore",
  office: "Ufficio",
  technician: "Tecnico",
};
export const STAFF_ROLES: Role[] = ["owner", "admin", "office"];
export const ADMIN_ROLES: Role[] = ["owner", "admin"];

export const DOCUMENT_CATEGORIES = [
  "libretto_impianto",
  "rapporto_manutenzione",
  "rapporto_efficienza",
  "dichiarazione_conformita",
  "manuale_installazione",
  "foto",
  "garanzia",
  "altro",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  libretto_impianto: "Libretto di impianto",
  rapporto_manutenzione: "Rapporto di manutenzione",
  rapporto_efficienza: "Rapporto di efficienza energetica",
  dichiarazione_conformita: "Dichiarazione di conformità",
  manuale_installazione: "Manuale di installazione",
  foto: "Fotografia",
  garanzia: "Garanzia",
  altro: "Altro",
};
export const ALLOWED_DOCUMENT_MIME = [
  "application/pdf",
  "application/xml",
  "text/xml",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
] as const;
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

export const COMM_STATUS_LABELS: Record<string, string> = {
  queued: "In coda",
  sent: "Inviato",
  delivered: "Consegnato",
  failed: "Non riuscito",
  skipped: "Non inviato",
  bounced: "Rimbalzato",
};

export const PROVINCES_HINT = "Sigla di 2 lettere (es. TV, VE, PD)";
