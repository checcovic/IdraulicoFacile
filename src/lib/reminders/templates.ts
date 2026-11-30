/** Message templates with [VARIABILI] placeholders (pure, shared with the template editor preview). */

export const TEMPLATE_VARIABLES = [
  { token: "[NOME]", label: "Nome del cliente" },
  { token: "[AZIENDA]", label: "Nome della tua azienda" },
  { token: "[IMPIANTO]", label: "Tipo di impianto" },
  { token: "[DATA]", label: "Data della manutenzione" },
  { token: "[TELEFONO]", label: "Telefono dell'azienda" },
  { token: "[LINK]", label: "Link di prenotazione" },
] as const;

export interface TemplateVars {
  nome: string;
  azienda: string;
  impianto: string;
  data: string;
  telefono: string;
  link: string;
}

export const SAMPLE_VARS: TemplateVars = {
  nome: "Mario Rossi",
  azienda: "Termoidraulica Esempio",
  impianto: "Caldaia a condensazione",
  data: "15/01/2027",
  telefono: "0422 000000",
  link: "https://servicedue.example/prenota/esempio",
};

export function renderTemplate(text: string, vars: TemplateVars): string {
  return text
    .replaceAll("[NOME]", vars.nome)
    .replaceAll("[AZIENDA]", vars.azienda)
    .replaceAll("[IMPIANTO]", vars.impianto)
    .replaceAll("[DATA]", vars.data)
    .replaceAll("[TELEFONO]", vars.telefono)
    .replaceAll("[LINK]", vars.link);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Plain, accessible HTML email. User-provided text is escaped; only the booking link becomes a link. */
export function renderEmailHtml(body: string, vars: TemplateVars, brand: { name: string; color?: string | null; footer: string }): string {
  const color = brand.color && /^#[0-9a-fA-F]{6}$/.test(brand.color) ? brand.color : "#2563eb";
  const linkPlaceholder = "\u0000LINK\u0000";
  const text = escapeHtml(renderTemplate(body.replaceAll("[LINK]", linkPlaceholder), { ...vars, link: linkPlaceholder }));
  const safeLink = /^https?:\/\//.test(vars.link) ? escapeHtml(vars.link) : "";
  const withLink = text.replaceAll(linkPlaceholder, safeLink ? `<a href="${safeLink}" style="color:${color}">${safeLink}</a>` : "");
  const paragraphs = withLink
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<!doctype html><html lang="it"><body style="margin:0;background:#f6f7f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2328">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6e8eb;border-radius:10px">
<tr><td style="padding:20px 24px;border-bottom:3px solid ${color};font-weight:600;font-size:16px">${escapeHtml(brand.name)}</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">${paragraphs}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e6e8eb;font-size:12px;color:#6b7280">${escapeHtml(brand.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Template key for a reminder offset (days before the due date; negative = after). */
export function templateKeyForOffset(offset: number): string {
  if (offset > 0) return `reminder_${offset}`;
  if (offset === 0) return "reminder_0";
  return `reminder_after_${Math.abs(offset)}`;
}

/** Picks the template for an offset, falling back to the closest one of the same kind. */
export function pickTemplate<T extends { key: string; active: boolean }>(templates: T[], offset: number): T | undefined {
  const active = templates.filter((t) => t.active);
  const exact = active.find((t) => t.key === templateKeyForOffset(offset));
  if (exact) return exact;
  const kind = offset > 0 ? "before" : offset === 0 ? "on" : "after";
  const candidates = active
    .map((t) => {
      const m = /^reminder_(after_)?(\d+)$/.exec(t.key);
      if (!m) return null;
      const n = m[1] ? -Number(m[2]) : Number(m[2]);
      const k = n > 0 ? "before" : n === 0 ? "on" : "after";
      return k === kind ? { t, d: Math.abs(n - offset) } : null;
    })
    .filter((x): x is { t: T; d: number } => !!x)
    .sort((a, b) => a.d - b.d);
  return candidates[0]?.t;
}
