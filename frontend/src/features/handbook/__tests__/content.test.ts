import { describe, expect, it } from "vitest";
import { navGroups, settingsItem } from "@/config/navigation";
import { parseHandbookPage } from "../content";
import { pageHeadings } from "../headings";

const sources = Object.entries(import.meta.glob<string>("/src/content/handbook/*.md", { query: "?raw", import: "default", eager: true }));
const ids = new Set(sources.map(([, text]) => parseHandbookPage(text).page.id));
const appPaths = new Set([...navGroups.flatMap((g) => g.items.map((i) => i.path)), settingsItem.path]);

const REQUIRED = ["Purpose", "Data", "Method", "Limits", "Implementation sources"];
const CONCEPTS = new Set(["overview", "glossary"]);

describe("handbook content", () => {
  it("covers every section", () => {
    expect(sources.length).toBeGreaterThanOrEqual(65);
    expect(ids.size).toBe(sources.length);
  });

  // References are optional: some pages have no published basis.
  it.each(sources)("%s is complete and its links resolve", (path, text) => {
    const { page, body } = parseHandbookPage(text);
    expect(path.endsWith(`/${page.id}.md`)).toBe(true);
    expect(page.summary.length).toBeLessThanOrEqual(160);
    expect(Number.isFinite(page.order)).toBe(true);
    if (page.route) expect(appPaths, `route ${page.route}`).toContain(page.route.split("?")[0]);
    if (!CONCEPTS.has(page.id)) {
      const headings = pageHeadings(body).map((h) => h.text);
      expect(headings).toEqual(expect.arrayContaining(REQUIRED));
      expect(new Set(headings).size).toBe(headings.length);
    }
    for (const [, target] of body.matchAll(/\]\(\/handbook\/([a-z0-9-]+)[^)]*\)/g)) expect(ids, `link to ${target}`).toContain(target);
  });
});

it("ignores headings inside code", () => {
  expect(pageHeadings("## One\n```\n## no\n```\n## Two `x`")).toEqual([{ id: "one", text: "One" }, { id: "two-x", text: "Two x" }]);
});

it("rejects a page with an unknown status", () => {
  expect(() => parseHandbookPage("---\nid: a\ntitle: A\nsection: S\norder: 1\nstatus: maybe\nsummary: s\n---\nx")).toThrow(/status/);
});
