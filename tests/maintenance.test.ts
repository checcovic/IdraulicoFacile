import { describe, expect, it } from "vitest";
import { addMonths, effectiveStatus, initialDeadline, nextDueAfterCompletion, resolveIntervalMonths } from "@/lib/maintenance";
import { formatDate, parseItalianDate, romeLocalToUtc, romeTimeString } from "@/lib/format";
import { isValidCodiceFiscale, isValidPartitaIva, customerSchema } from "@/lib/validation";

const settings = { default_maintenance_interval_months: 12, interval_by_category: { climatizzatore: 24 } };

describe("interval resolution", () => {
  it("prefers the system interval, then category, then org default", () => {
    expect(resolveIntervalMonths({ maintenance_interval_months: 6, category: "climatizzatore" }, settings)).toBe(6);
    expect(resolveIntervalMonths({ maintenance_interval_months: null, category: "climatizzatore" }, settings)).toBe(24);
    expect(resolveIntervalMonths({ category: "caldaia_gas" }, settings)).toBe(12);
  });
});

describe("date arithmetic", () => {
  it("adds months with month-end clamping like Postgres", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-11-15", 12)).toBe("2027-11-15");
    expect(addMonths("2026-12-10", 2)).toBe("2027-02-10");
    expect(nextDueAfterCompletion("2026-03-31", 24)).toBe("2028-03-31");
  });

  it("formats dates as DD/MM/YYYY without timezone drift", () => {
    expect(formatDate("2026-03-29")).toBe("29/03/2026");
    expect(parseItalianDate("05/02/2026")).toBe("2026-02-05");
    expect(parseItalianDate("31/02/2026")).toBeNull();
    expect(parseItalianDate("2026-02-05T10:00:00Z")).toBe("2026-02-05");
  });

  it("converts Rome wall-clock time to UTC across DST", () => {
    expect(romeLocalToUtc("2026-01-15", "09:00").toISOString()).toBe("2026-01-15T08:00:00.000Z");
    expect(romeLocalToUtc("2026-07-15", "09:00").toISOString()).toBe("2026-07-15T07:00:00.000Z");
    expect(romeTimeString(new Date("2026-07-15T07:00:00Z"))).toBe("09:00");
  });
});

describe("initial deadline", () => {
  const today = "2026-11-30";
  it("uses explicit next date first", () => {
    expect(initialDeadline({ next_maintenance_date: "2027-01-10" }, 12, today)).toEqual({ due_date: "2027-01-10", status: "programmata" });
  });
  it("derives from last maintenance", () => {
    expect(initialDeadline({ last_maintenance_date: "2026-05-01" }, 12, today)).toEqual({ due_date: "2027-05-01", status: "programmata" });
  });
  it("flags unknown history as 'da contattare' instead of inventing a date", () => {
    expect(initialDeadline({ installation_date: "2015-04-01" }, 12, today)).toEqual({ due_date: today, status: "da_contattare" });
    expect(initialDeadline({}, 12, today)).toEqual({ due_date: today, status: "da_contattare" });
  });
  it("uses installation + interval for new systems", () => {
    expect(initialDeadline({ installation_date: "2026-06-01" }, 12, today)).toEqual({ due_date: "2027-06-01", status: "programmata" });
  });
});

describe("effective status", () => {
  const today = "2026-11-30";
  it("derives scaduta / in_scadenza / programmata", () => {
    expect(effectiveStatus({ status: "programmata", due_date: "2026-11-01" }, today, 30)).toBe("scaduta");
    expect(effectiveStatus({ status: "programmata", due_date: "2026-12-20" }, today, 30)).toBe("in_scadenza");
    expect(effectiveStatus({ status: "programmata", due_date: "2027-03-01" }, today, 30)).toBe("programmata");
    expect(effectiveStatus({ status: "da_contattare", due_date: "2027-03-01" }, today, 30)).toBe("da_contattare");
    expect(effectiveStatus({ status: "da_contattare", due_date: "2026-01-01" }, today, 30)).toBe("scaduta");
    expect(effectiveStatus({ status: "completata", due_date: "2026-01-01" }, today, 30)).toBe("completata");
  });
});

describe("Italian identifiers", () => {
  it("validates codice fiscale checksum", () => {
    expect(isValidCodiceFiscale("RSSMRA85T10A562S")).toBe(true);
    expect(isValidCodiceFiscale("RSSMRA85T10A562X")).toBe(false);
  });
  it("validates partita IVA checksum", () => {
    expect(isValidPartitaIva("12345678903")).toBe(true);
    expect(isValidPartitaIva("12345678901")).toBe(false);
  });
  it("customer schema requires surname or company name", () => {
    const base = { pref_email: "on" };
    expect(customerSchema.safeParse({ ...base, first_name: "Mario" }).success).toBe(false);
    expect(customerSchema.safeParse({ ...base, company_name: "Condominio Aurora" }).success).toBe(true);
    const parsed = customerSchema.parse({ last_name: "Rossi", province: "tv", email: " Mario@Esempio.TEST " });
    expect(parsed.province).toBe("TV");
    expect(parsed.email).toBe("mario@esempio.test");
  });
});
