import type { ClinicalEvent } from "../types/profile";

const FORMULA_LEADING_PATTERN = /^[\t\r]|^[\s]*[=+\-@]/;

/**
 * Quote and RFC-4180 escape a single CSV value, neutralizing spreadsheet
 * formula-leading user text (OWASP CSV Injection mitigation).
 */
export function formatCsvCell(value: string | number | null | undefined): string {
  if (value == null) return '""';
  if (typeof value === "number") {
    const numStr = Number.isFinite(value) ? String(value) : "";
    return `"${numStr}"`;
  }
  const str = String(value);
  const safe = FORMULA_LEADING_PATTERN.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function eventsToCsv(events: ClinicalEvent[]): string {
  const headers = [
    "domain",
    "concept_code",
    "concept_name",
    "start_date",
    "end_date",
    "value",
    "unit",
  ];
  const headerRow = headers.map((h) => formatCsvCell(h)).join(",");
  const rows = events.map((e) => {
    const value =
      e.value_as_string != null && e.value_as_string !== ""
        ? e.value_as_string
        : (e.value_numeric ?? "");
    return [
      formatCsvCell(e.domain),
      formatCsvCell(e.concept_code ?? ""),
      formatCsvCell(e.concept_name ?? ""),
      formatCsvCell(e.start_date),
      formatCsvCell(e.end_date ?? ""),
      formatCsvCell(value),
      formatCsvCell(e.unit ?? ""),
    ].join(",");
  });
  return [headerRow, ...rows].join("\n");
}

export function downloadEventsAsCsv(events: ClinicalEvent[], filename: string) {
  if (events.length === 0) return;
  const csv = eventsToCsv(events);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
