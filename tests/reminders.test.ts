import { describe, expect, it } from "vitest";
import { dueReminders, emailEligibility, nextAttemptAt, MAX_ATTEMPTS } from "@/lib/reminders/schedule";
import { pickTemplate, renderEmailHtml, renderTemplate, SAMPLE_VARS, templateKeyForOffset } from "@/lib/reminders/templates";
import { sanitizeCell, toCsv } from "@/lib/export";
import { activePlan, hasFeature, PLANS, trialDaysLeft } from "@/lib/plans";
import { layoutOverlaps, visibleDays } from "@/lib/calendar";
import { sniffFileType, safeFileName } from "@/lib/files";

describe("reminder scheduling", () => {
  const offsets = [30, 7, 0, -15];
  it("schedules reminders on the configured days", () => {
    const today = "2026-11-30";
    const deadlines = [
      { id: "a", due_date: "2026-12-30" }, // 30 days before
      { id: "b", due_date: "2026-12-07" }, // 7 days before
      { id: "c", due_date: "2026-11-30" }, // due today
      { id: "d", due_date: "2026-11-15" }, // 15 days after
      { id: "e", due_date: "2026-12-20" }, // nothing today
    ];
    expect(dueReminders(deadlines, offsets, today)).toEqual([
      { recordId: "a", offset: 30, scheduledFor: "2026-11-30" },
      { recordId: "b", offset: 7, scheduledFor: "2026-11-30" },
      { recordId: "c", offset: 0, scheduledFor: "2026-11-30" },
      { recordId: "d", offset: -15, scheduledFor: "2026-11-30" },
    ]);
  });

  it("catches up after a missed run but never sends stale reminders", () => {
    expect(dueReminders([{ id: "a", due_date: "2026-12-29" }], offsets, "2026-11-30")).toHaveLength(1); // 1 day late
    expect(dueReminders([{ id: "a", due_date: "2026-12-25" }], offsets, "2026-11-30")).toHaveLength(0); // 5 days late
  });

  it("only sends the most recent reminder per deadline in one run", () => {
    const r = dueReminders([{ id: "a", due_date: "2026-12-01" }], [7, 0, 1, 2], "2026-11-30");
    expect(r).toEqual([{ recordId: "a", offset: 1, scheduledFor: "2026-11-30" }]);
  });

  it("backs off and stops after the maximum attempts", () => {
    const now = new Date("2026-11-30T08:00:00Z");
    expect(nextAttemptAt(1, now)?.toISOString()).toBe("2026-11-30T09:00:00.000Z");
    expect(nextAttemptAt(MAX_ATTEMPTS, now)).toBeNull();
  });
});

describe("consent rules", () => {
  const base = { email: "a@esempio.test", pref_email: true, service_comms_opt_out: false, archived_at: null };
  it("allows service reminders unless the customer opted out", () => {
    expect(emailEligibility(base, "service").ok).toBe(true);
    expect(emailEligibility({ ...base, service_comms_opt_out: true }, "service").ok).toBe(false);
    expect(emailEligibility({ ...base, email: null }, "service").ok).toBe(false);
    expect(emailEligibility({ ...base, pref_email: false }, "service").ok).toBe(false);
  });
  it("requires explicit consent for marketing", () => {
    expect(emailEligibility(base, "marketing").ok).toBe(false);
    expect(emailEligibility(base, "marketing", true).ok).toBe(true);
  });
});

describe("templates", () => {
  it("renders the Italian placeholders", () => {
    const out = renderTemplate(
      "Gentile [NOME], le ricordiamo che la manutenzione del suo impianto [IMPIANTO] è prevista per il [DATA]. Per prenotare un appuntamento può contattarci al [TELEFONO] oppure utilizzare il seguente link: [LINK].",
      SAMPLE_VARS,
    );
    expect(out).toContain("Gentile Mario Rossi");
    expect(out).toContain("prevista per il 15/01/2027");
    expect(out).not.toMatch(/\[[A-Z]+\]/);
  });

  it("escapes HTML in user content and links only the booking URL", () => {
    const html = renderEmailHtml("Ciao [NOME] <script>x</script> [LINK]", { ...SAMPLE_VARS, nome: "<b>Eve</b>" }, { name: "Ditta & C.", footer: "f" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;b&gt;Eve&lt;/b&gt;");
    expect(html).toContain(`<a href="${SAMPLE_VARS.link}"`);
    expect(html).toContain("Ditta &amp; C.");
  });

  it("picks the template for an offset with a sensible fallback", () => {
    const templates = [
      { key: "reminder_30", active: true },
      { key: "reminder_7", active: true },
      { key: "reminder_0", active: true },
      { key: "reminder_after_15", active: false },
    ];
    expect(templateKeyForOffset(-15)).toBe("reminder_after_15");
    expect(pickTemplate(templates, 7)?.key).toBe("reminder_7");
    expect(pickTemplate(templates, 14)?.key).toBe("reminder_7");
    expect(pickTemplate(templates, -15)).toBeUndefined(); // inactive and no "after" alternative
  });
});

describe("exports", () => {
  it("neutralises spreadsheet formula injection", () => {
    expect(sanitizeCell("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(sanitizeCell("+39 333")).toBe("'+39 333");
    expect(sanitizeCell(12.5)).toBe(12.5);
  });
  it("produces Excel-friendly Italian CSV", () => {
    const csv = toCsv([{ a: "Rossi; Mario", b: 12.5 }], [
      { header: "Nome", value: (r) => r.a },
      { header: "Importo", value: (r) => r.b },
    ]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Rossi; Mario";12,5');
  });
});

describe("plans", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  it("allows writes during trial and blocks after expiry", () => {
    expect(activePlan({ plan: "professional", status: "trialing", trial_ends_at: "2026-12-05T00:00:00Z" }, now)).toBe("professional");
    expect(activePlan({ plan: "professional", status: "trialing", trial_ends_at: "2026-11-29T00:00:00Z" }, now)).toBeNull();
    expect(activePlan({ plan: "starter", status: "canceled", trial_ends_at: null }, now)).toBeNull();
    expect(trialDaysLeft({ plan: "professional", status: "trialing", trial_ends_at: "2026-12-05T10:00:00Z" }, now)).toBe(5);
  });
  it("gates features by plan", () => {
    const starter = { plan: "starter" as const, status: "active", trial_ends_at: null };
    expect(hasFeature(starter, "email_reminders", now)).toBe(true);
    expect(hasFeature(starter, "circe_import", now)).toBe(false);
    expect(hasFeature({ ...starter, plan: "business" }, "geographic", now)).toBe(true);
    expect(PLANS.professional.maxSystems).toBe(1500);
  });
});

describe("calendar & files", () => {
  it("builds full weeks for the month grid starting on Monday", () => {
    const days = visibleDays("mese", "2026-11-15");
    expect(days[0]).toBe("2026-10-26");
    expect(days.length % 7).toBe(0);
    expect(days).toContain("2026-11-30");
  });
  it("lays out overlapping appointments side by side", () => {
    const laid = layoutOverlaps([
      { start: 540, end: 600 },
      { start: 570, end: 630 },
      { start: 700, end: 720 },
    ]);
    expect(laid.map((l) => [l.col, l.cols])).toEqual([[0, 2], [1, 2], [0, 1]]);
  });
  it("sniffs real file types and sanitises names", () => {
    expect(sniffFileType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffFileType(new TextEncoder().encode("﻿<?xml version"))).toBe("application/xml");
    expect(sniffFileType(new TextEncoder().encode("MZ\x90\x00"))).toBeNull();
    expect(safeFileName("../../etc/Libretto impianto è.pdf")).toBe("Libretto_impianto_e.pdf");
  });
});
