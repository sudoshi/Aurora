/**
 * Handbook pages ship with the application as Markdown with simple front matter.
 * The text is large, so only lazily loaded code may import this module.
 */
export type CapabilityStatus = "available" | "limited" | "disconnected";

export interface HandbookPage {
  id: string;
  title: string;
  section: string;
  order: number;
  /** The page of the application this describes; concepts have none. */
  route: string | null;
  status: CapabilityStatus;
  summary: string;
}

const STATUSES: readonly string[] = ["available", "limited", "disconnected"];

export function parseHandbookPage(source: string): { page: HandbookPage; body: string } {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source.replace(/\r\n/g, "\n"));
  if (!match) throw new Error("Handbook page has no front matter");
  const fields = new Map(
    match[1].split("\n").filter(Boolean).map((line): [string, string] => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim().replace(/^(["'])(.*)\1$/, "$2")];
    }),
  );
  const read = (key: string): string => {
    const value = fields.get(key);
    if (!value) throw new Error(`Handbook page is missing "${key}"`);
    return value;
  };
  const status = read("status");
  if (!STATUSES.includes(status)) throw new Error(`Unknown handbook status "${status}"`);
  return {
    page: {
      id: read("id"), title: read("title"), section: read("section"), order: Number(read("order")),
      route: fields.get("route") || null, status: status as CapabilityStatus, summary: read("summary"),
    },
    body: match[2],
  };
}

const sources = import.meta.glob<string>("/src/content/handbook/*.md", { query: "?raw", import: "default", eager: true });

const parsed = Object.values(sources).flatMap((source) => {
  try {
    return [parseHandbookPage(source)];
  } catch {
    // An unfinished page must not take the application down; the content test reports it.
    return [];
  }
}).sort((a, b) => a.page.order - b.page.order);

export const handbookPages: HandbookPage[] = parsed.map(({ page }) => page);

export const handbookSections: { section: string; pages: HandbookPage[] }[] = [...new Set(handbookPages.map((p) => p.section))]
  .map((section) => ({ section, pages: handbookPages.filter((p) => p.section === section) }));

export function handbookBody(id: string): string | null {
  return parsed.find(({ page }) => page.id === id)?.body ?? null;
}
