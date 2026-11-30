/** CSV and Excel export helpers. CSV uses ";" and a UTF-8 BOM so Italian Excel opens it correctly. */

export interface Column<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
  width?: number;
}

/** Neutralises spreadsheet formula injection (CSV/Excel "=cmd|..." payloads). */
export function sanitizeCell(v: string | number | null | undefined): string | number {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v;
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.header)).join(";")];
  for (const r of rows) {
    lines.push(
      columns
        .map((c) => {
          const v = sanitizeCell(c.value(r));
          return esc(typeof v === "number" ? String(v).replace(".", ",") : v);
        })
        .join(";"),
    );
  }
  return "﻿" + lines.join("\r\n");
}

export async function toXlsx<T>(rows: T[], columns: Column<T>[], sheetName = "Dati"): Promise<Uint8Array> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "ServiceDue";
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName.slice(0, 31));
  ws.columns = columns.map((c) => ({ header: c.header, width: c.width ?? Math.min(40, Math.max(12, c.header.length + 4)) }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of rows) ws.addRow(columns.map((c) => sanitizeCell(c.value(r))));
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

export async function exportResponse<T>(rows: T[], columns: Column<T>[], baseName: string, format: string | null): Promise<Response> {
  const date = new Date().toISOString().slice(0, 10);
  if (format === "xlsx") {
    const body = await toXlsx(rows, columns, baseName);
    return new Response(body as BodyInit, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseName}-${date}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return new Response(toCsv(rows, columns), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${baseName}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
