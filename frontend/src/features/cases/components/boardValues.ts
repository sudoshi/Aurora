import { humanize } from "@/lib/dates";
import type { BoardTemplateField } from "../types/case";

export type BoardValues = Record<string, string>;

/** Stored inputs as form text, including any value the template no longer lists. */
export function toBoardValues(schema: BoardTemplateField[], stored: Record<string, unknown> | null | undefined): BoardValues {
  const blank = Object.fromEntries(schema.map((field) => [field.key, ""]));
  const values = Object.fromEntries(Object.entries(stored ?? {}).map(([key, value]) => [key, value == null ? "" : String(value)]));
  return { ...blank, ...values };
}

/** Fields of the template, then stored values without a field, so none is hidden or lost. */
export function boardFields(schema: BoardTemplateField[], values: BoardValues): BoardTemplateField[] {
  const extra = Object.keys(values).filter((key) => !schema.some((field) => field.key === key));
  return [...schema, ...extra.map((key): BoardTemplateField => ({ key, label: humanize(key), type: "string", required: false }))];
}

export function trimBoardValues(values: BoardValues): Record<string, string | null> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim() || null]));
}
