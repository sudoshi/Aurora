import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// Tables, timeline plots and tab strips can scroll inside their own bounds.
// The shell and reading area must fit the available desktop width.
export async function checkDesktopFrame(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const overflow = await page.evaluate(() => {
    const containers = document.querySelectorAll("html, body, .app-shell, .content-main, .topbar, .workspace-status, .modal, .drawer");
    return Array.from(containers)
      .filter(node => node.scrollWidth - node.clientWidth > 1)
      .map(node => node.classList[0] || node.tagName);
  });
  expect.soft(overflow, "Frame overflows horizontally").toEqual([]);
  const active = page.locator('.tab-bar:visible [aria-selected="true"], .tab-bar:visible [aria-current="page"]');
  // A strip may be below the fold. Check the selection against its own
  // scrollport, without scrolling the document to it.
  const clipped = await active.evaluateAll(tabs => tabs.filter(tab => {
    const strip = tab.closest(".tab-bar")!.getBoundingClientRect();
    const item = tab.getBoundingClientRect();
    return item.left < strip.left - 1 || item.right > strip.right + 1;
  }).length);
  expect.soft(clipped, "Selected tabs clipped horizontally").toBe(0);

  // Frame overflow alone misses a squeezed column that splits a case status
  // or the word “Deceased”. Measure rendered lines without logging any text.
  const brokenLabels = await page.locator(".data-table .badge, .roster .num .row-meta, .data-table th").evaluateAll(labels =>
    labels.filter(label => {
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.parentElement?.closest(".sr-only")) continue;
        for (const word of node.data.matchAll(/[a-z]{4,}/gi)) {
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          if (new Set(Array.from(range.getClientRects(), rect => Math.round(rect.y))).size > 1) return true;
        }
      }
      return false;
    }).length);
  expect.soft(brokenLabels, "Table headings and status words split across lines").toBe(0);
}

export async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  // Avoid recording DOM text, entered values or resource URLs in CI.
  const issues = violations.map(rule => ({ rule: rule.id, nodes: rule.nodes.map(node => node.target) }));
  if (issues.length) console.warn("Accessibility rules failed", issues.map(issue => issue.rule).join(", "));
  expect.soft(issues, "WCAG 2.2 A/AA automated checks").toEqual([]);
}
