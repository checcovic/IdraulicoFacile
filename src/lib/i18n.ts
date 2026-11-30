/**
 * Lightweight i18n. Italian is the default and the reference language; English covers the
 * application shell, navigation and dashboard. Untranslated keys fall back to Italian.
 */
export type Locale = "it" | "en";
export const LOCALE_COOKIE = "sd_locale";

const it = {
  "nav.dashboard": "Dashboard",
  "nav.customers": "Clienti",
  "nav.systems": "Impianti",
  "nav.maintenance": "Manutenzioni",
  "nav.calendar": "Calendario",
  "nav.technicians": "Tecnici",
  "nav.communications": "Comunicazioni",
  "nav.import": "Importazione CIRCE",
  "nav.documents": "Documenti",
  "nav.reports": "Report",
  "nav.billing": "Abbonamento",
  "nav.settings": "Impostazioni",
  "nav.myday": "La mia giornata",
  "shell.search": "Cerca clienti, impianti…",
  "shell.notifications": "Notifiche",
  "shell.noNotifications": "Nessuna notifica",
  "shell.logout": "Esci",
  "shell.collapse": "Comprimi menu",
  "shell.expand": "Espandi menu",
  "shell.theme": "Tema",
  "shell.language": "Lingua",
  "shell.trial": "Prova gratuita: {days} giorni rimasti",
  "shell.readonly": "Abbonamento non attivo: accesso in sola lettura",
  "dash.title": "Dashboard",
  "dash.subtitle": "Panoramica operativa della tua azienda",
  "dash.customers": "Clienti",
  "dash.systems": "Impianti registrati",
  "dash.dueMonth": "In scadenza questo mese",
  "dash.overdue": "Manutenzioni scadute",
  "dash.upcoming": "Appuntamenti (14 giorni)",
  "dash.completed": "Completate quest'anno",
  "dash.estimated": "Ricavi stimati (12 mesi)",
  "dash.retention": "Tasso di fidelizzazione",
  "dash.completion": "Tasso di completamento",
  "dash.activity": "Attività di manutenzione mensile",
  "dash.revenue": "Ricavi mensili",
  "dash.types": "Tipologie di impianto",
  "dash.completedVsOverdue": "Completate e scadute",
  "dash.nextAppointments": "Prossimi appuntamenti",
  "dash.urgent": "Scadenze urgenti",
  "common.save": "Salva",
  "common.cancel": "Annulla",
  "common.export": "Esporta",
  "common.new": "Nuovo",
  "common.search": "Cerca",
  "common.empty": "Nessun elemento",
  "common.notEnoughData": "Dati insufficienti",
} as const;

export type MessageKey = keyof typeof it;

const en: Partial<Record<MessageKey, string>> = {
  "nav.dashboard": "Dashboard",
  "nav.customers": "Customers",
  "nav.systems": "Systems",
  "nav.maintenance": "Maintenance",
  "nav.calendar": "Calendar",
  "nav.technicians": "Technicians",
  "nav.communications": "Communications",
  "nav.import": "CIRCE import",
  "nav.documents": "Documents",
  "nav.reports": "Reports",
  "nav.billing": "Subscription",
  "nav.settings": "Settings",
  "nav.myday": "My day",
  "shell.search": "Search customers, systems…",
  "shell.notifications": "Notifications",
  "shell.noNotifications": "No notifications",
  "shell.logout": "Sign out",
  "shell.collapse": "Collapse menu",
  "shell.expand": "Expand menu",
  "shell.theme": "Theme",
  "shell.language": "Language",
  "shell.trial": "Free trial: {days} days left",
  "shell.readonly": "Subscription inactive: read-only access",
  "dash.title": "Dashboard",
  "dash.subtitle": "Operational overview of your company",
  "dash.customers": "Customers",
  "dash.systems": "Registered systems",
  "dash.dueMonth": "Due this month",
  "dash.overdue": "Overdue maintenance",
  "dash.upcoming": "Appointments (14 days)",
  "dash.completed": "Completed this year",
  "dash.estimated": "Estimated revenue (12 months)",
  "dash.retention": "Customer retention",
  "dash.completion": "Completion rate",
  "dash.activity": "Monthly maintenance activity",
  "dash.revenue": "Monthly revenue",
  "dash.types": "System types",
  "dash.completedVsOverdue": "Completed vs overdue",
  "dash.nextAppointments": "Upcoming appointments",
  "dash.urgent": "Urgent deadlines",
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.export": "Export",
  "common.new": "New",
  "common.search": "Search",
  "common.empty": "Nothing here",
  "common.notEnoughData": "Not enough data",
};

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  let s: string = (locale === "en" ? en[key] : undefined) ?? it[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

export function normalizeLocale(value: string | undefined | null): Locale {
  return value === "en" ? "en" : "it";
}
