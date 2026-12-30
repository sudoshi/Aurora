#!/usr/bin/env node
/**
 * Builds docs/handbook/aurora-handbook.pdf from frontend/src/content/handbook/*.md.
 *
 * Uses existing workspace dependencies only:
 *   - Playwright Chromium from e2e/node_modules/playwright
 *   - micromark + micromark-extension-gfm from frontend/node_modules
 *   - Local variable fonts (@fontsource-variable/familjen-grotesk,
 *     @fontsource-variable/atkinson-hyperlegible-next,
 *     @fontsource-variable/atkinson-hyperlegible-mono) from frontend/node_modules
 *
 * Run from repository root:
 *   node scripts/build-handbook-pdf.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const HANDBOOK_DIR = path.join(ROOT, "frontend/src/content/handbook");
const OUTPUT_PDF = path.join(ROOT, "docs/handbook/aurora-handbook.pdf");

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(ROOT, "e2e/node_modules/playwright"));

const { micromark } = await import(
  path.join(ROOT, "frontend/node_modules/micromark/index.js")
);
const { gfm, gfmHtml } = await import(
  path.join(ROOT, "frontend/node_modules/micromark-extension-gfm/index.js")
);

const STATUSES = new Set(["available", "limited", "disconnected"]);

function parseHandbookPage(source, filename) {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(
    source.replace(/\r\n/g, "\n"),
  );
  if (!match) throw new Error(`${filename}: missing front matter`);
  const fields = new Map(
    match[1]
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const colon = line.indexOf(":");
        return [
          line.slice(0, colon).trim(),
          line
            .slice(colon + 1)
            .trim()
            .replace(/^(["'])(.*)\1$/, "$2"),
        ];
      }),
  );
  const read = (key) => {
    const value = fields.get(key);
    if (!value) throw new Error(`${filename}: missing "${key}"`);
    return value;
  };
  const status = read("status");
  if (!STATUSES.has(status)) {
    throw new Error(`${filename}: unknown status "${status}"`);
  }
  return {
    id: read("id"),
    title: read("title"),
    section: read("section"),
    order: Number(read("order")),
    route: fields.get("route") || null,
    status,
    summary: read("summary"),
    body: match[2],
  };
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeCssString(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function fontFaceCss(family, relPath, style = "normal") {
  const full = path.join(ROOT, "frontend/node_modules", relPath);
  const b64 = fs.readFileSync(full).toString("base64");
  return `@font-face {
  font-family: "${family}";
  font-style: ${style};
  font-weight: 100 900;
  font-display: swap;
  src: url("data:font/woff2;base64,${b64}") format("woff2");
}`;
}

function loadPages() {
  const files = fs
    .readdirSync(HANDBOOK_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();
  const pages = files
    .map((f) =>
      parseHandbookPage(
        fs.readFileSync(path.join(HANDBOOK_DIR, f), "utf8"),
        f,
      ),
    )
    .sort((a, b) => a.order - b.order);

  const sectionNames = [...new Set(pages.map((p) => p.section))];
  const sections = sectionNames.map((name, idx) => ({
    index: idx,
    pageRule: `sec-${idx}`,
    name,
    pages: pages.filter((p) => p.section === name),
  }));
  return { pages, sections };
}

function renderMarkdown(md, validIds) {
  let html = micromark(md, {
    extensions: [gfm()],
    htmlExtensions: [gfmHtml()],
  });

  // Rewrite internal /handbook/<id> links into internal PDF fragment links.
  html = html.replace(
    /href="\/handbook\/([a-z0-9-]+)(?:#[^"]*)?"/g,
    (full, id) => {
      if (!validIds.has(id)) {
        throw new Error(`Broken internal link in handbook: /handbook/${id}`);
      }
      return `href="#page-${id}" class="internal-link"`;
    },
  );

  // Tag tables with column count and insert soft break points inside table <code> identifiers.
  html = html.replace(/<table>([\s\S]*?)<\/table>/g, (match, inner) => {
    const headRow = /<thead>[\s\S]*?<tr>([\s\S]*?)<\/tr>[\s\S]*?<\/thead>/.exec(
      inner,
    );
    const cols = headRow ? (headRow[1].match(/<th\b/g) || []).length : 2;
    const cls =
      cols >= 6
        ? "hb-table cols-6"
        : cols === 5
          ? "hb-table cols-5"
          : cols === 4
            ? "hb-table cols-4"
            : cols === 3
              ? "hb-table cols-3"
              : "hb-table cols-2";
    const wrapped = inner.replace(
      /<code>([\s\S]*?)<\/code>/g,
      (_, code) =>
        `<code>${code.replace(/([_/:])|\.(?=[A-Za-z])/g, "$&<wbr>")}</code>`,
    );
    return `<table class="${cls}">${wrapped}</table>`;
  });

  // Allow very long <pre> blocks (> 26 lines) to break across pages cleanly.
  html = html.replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/g, (m, code) => {
    const lines = code.split("\n").length;
    const cls = lines > 26 ? ' class="code-long"' : "";
    return `<pre${cls}><code>${code}</code></pre>`;
  });

  return html;
}

function buildHtml(pages, sections) {
  const validIds = new Set(pages.map((p) => p.id));

  const fontsCss = [
    fontFaceCss(
      "Familjen Grotesk",
      "@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2",
      "normal",
    ),
    fontFaceCss(
      "Familjen Grotesk",
      "@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-italic.woff2",
      "italic",
    ),
    fontFaceCss(
      "Atkinson Hyperlegible Next",
      "@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2",
      "normal",
    ),
    fontFaceCss(
      "Atkinson Hyperlegible Next",
      "@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-italic.woff2",
      "italic",
    ),
    fontFaceCss(
      "Atkinson Hyperlegible Mono",
      "@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-wght-normal.woff2",
      "normal",
    ),
    fontFaceCss(
      "Atkinson Hyperlegible Mono",
      "@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-wght-italic.woff2",
      "italic",
    ),
  ].join("\n");

  const sectionPageRules = sections
    .map(
      (s) => `@page ${s.pageRule} {
  @top-left { content: "Aurora Handbook"; }
  @top-right { content: "${escapeCssString(s.name)}"; }
  @bottom-left { content: "Research use only · Fictional synthetic cohort"; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); }
}`,
    )
    .join("\n");

  const tocHtml = sections
    .map((s) => {
      const items = s.pages
        .map(
          (p) => `<li class="toc-item">
            <a href="#page-${escapeHtml(p.id)}" class="toc-link">
              <span class="toc-title">${escapeHtml(p.title)}</span>
              <span class="toc-status">${escapeHtml(p.status)}</span>
            </a>
            <div class="toc-summary">${escapeHtml(p.summary)}</div>
          </li>`,
        )
        .join("\n");
      return `<section class="toc-section">
        <h2 class="toc-section-title">${s.index + 1}. ${escapeHtml(s.name)} <span class="toc-count">(${s.pages.length})</span></h2>
        <ol class="toc-list">${items}</ol>
      </section>`;
    })
    .join("\n");

  const bodyHtml = sections
    .map((s) => {
      const articles = s.pages
        .map((p, idx) => {
          const rendered = renderMarkdown(p.body, validIds);
          const metaParts = [
            `<span>${escapeHtml(p.section)}</span>`,
            `<span class="status-pill">${escapeHtml(p.status)}</span>`,
            p.route ? `<code class="meta-route">${escapeHtml(p.route)}</code>` : null,
          ]
            .filter(Boolean)
            .join('<span class="meta-sep">·</span>');

          return `<article id="page-${escapeHtml(p.id)}" class="hb-page${idx === 0 ? " first-in-section" : ""}">
            <header class="hb-page-header">
              <div class="hb-page-meta">${metaParts}</div>
              <h1 class="hb-page-title">${escapeHtml(p.title)}</h1>
              <p class="hb-page-summary">${escapeHtml(p.summary)}</p>
            </header>
            <div class="hb-page-body">
              ${rendered}
            </div>
          </article>`;
        })
        .join("\n");

      return `<div class="section-group" style="page: ${s.pageRule};">
        <div class="section-opener">
          <div class="section-kicker">Section ${s.index + 1} of ${sections.length}</div>
          <h1 class="section-heading">${escapeHtml(s.name)}</h1>
          <ol class="section-index">
            ${s.pages
              .map(
                (p) =>
                  `<li><a href="#page-${escapeHtml(p.id)}">${escapeHtml(p.title)}</a> <span class="status-pill">${escapeHtml(p.status)}</span></li>`,
              )
              .join("\n")}
          </ol>
        </div>
        ${articles}
      </div>`;
    })
    .join("\n");

  const counts = {
    total: pages.length,
    available: pages.filter((p) => p.status === "available").length,
    limited: pages.filter((p) => p.status === "limited").length,
    disconnected: pages.filter((p) => p.status === "disconnected").length,
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Aurora Handbook</title>
<style>
${fontsCss}

@page {
  size: letter;
  margin: 0.85in 0.7in 0.85in 0.7in;
  @top-left {
    font-family: "Atkinson Hyperlegible Next", sans-serif;
    font-size: 7.8pt;
    color: #555555;
    border-bottom: 0.5pt solid #d4d4d4;
    padding-bottom: 5pt;
    margin-bottom: 10pt;
    vertical-align: bottom;
  }
  @top-right {
    font-family: "Familjen Grotesk", sans-serif;
    font-size: 8.2pt;
    font-weight: 600;
    color: #222222;
    border-bottom: 0.5pt solid #d4d4d4;
    padding-bottom: 5pt;
    margin-bottom: 10pt;
    vertical-align: bottom;
  }
  @bottom-left {
    font-family: "Atkinson Hyperlegible Next", sans-serif;
    font-size: 7.5pt;
    color: #555555;
    border-top: 0.5pt solid #d4d4d4;
    padding-top: 5pt;
    margin-top: 10pt;
    vertical-align: top;
  }
  @bottom-right {
    font-family: "Atkinson Hyperlegible Next", sans-serif;
    font-size: 7.8pt;
    color: #333333;
    border-top: 0.5pt solid #d4d4d4;
    padding-top: 5pt;
    margin-top: 10pt;
    vertical-align: top;
  }
}

@page cover {
  @top-left { content: none; border: none; }
  @top-right { content: none; border: none; }
  @bottom-left { content: none; border: none; }
  @bottom-right { content: none; border: none; }
}

@page toc {
  @top-left { content: "Aurora Handbook"; }
  @top-right { content: "Table of contents"; }
  @bottom-left { content: "Research use only · Fictional synthetic cohort"; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); }
}

${sectionPageRules}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #141414;
  font-family: "Atkinson Hyperlegible Next", -apple-system, BlinkMacSystemFont, sans-serif;
  font-size: 9.4pt;
  line-height: 1.5;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

h1, h2, h3, h4 {
  font-family: "Familjen Grotesk", -apple-system, BlinkMacSystemFont, sans-serif;
  color: #111111;
  letter-spacing: -0.01em;
}

a {
  color: #141414;
  text-decoration: underline;
  text-decoration-color: #777777;
  text-underline-offset: 2pt;
}

/* Cover */
.cover {
  page: cover;
  min-height: 9.1in;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 0.4in 0 0.1in 0;
  break-after: page;
}

.cover-kicker {
  font-family: "Familjen Grotesk", sans-serif;
  font-size: 9pt;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #444444;
  border-bottom: 1pt solid #141414;
  padding-bottom: 8pt;
  margin-bottom: 28pt;
}

.cover-title {
  font-size: 32pt;
  font-weight: 700;
  line-height: 1.08;
  margin: 0 0 14pt 0;
}

.cover-subtitle {
  font-size: 12pt;
  line-height: 1.45;
  color: #333333;
  max-width: 5.8in;
  margin: 0 0 28pt 0;
}

.cover-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10pt;
  border-top: 0.75pt solid #cccccc;
  border-bottom: 0.75pt solid #cccccc;
  padding: 12pt 0;
  margin: 0 0 22pt 0;
}

.cover-stat-value {
  font-family: "Familjen Grotesk", sans-serif;
  font-size: 16pt;
  font-weight: 700;
  color: #111111;
}

.cover-stat-label {
  font-size: 8pt;
  color: #4a4a4a;
  margin-top: 2pt;
}

.cover-note {
  border-left: 2pt solid #222222;
  padding: 6pt 0 6pt 12pt;
  font-size: 8.8pt;
  color: #333333;
  line-height: 1.48;
  margin-top: 12pt;
}

.cover-footer {
  border-top: 0.75pt solid #cccccc;
  padding-top: 10pt;
  font-size: 8.2pt;
  color: #4a4a4a;
  display: flex;
  justify-content: space-between;
}

/* Table of Contents */
.toc {
  page: toc;
  break-after: page;
}

.toc-heading {
  font-size: 20pt;
  font-weight: 700;
  margin: 0 0 6pt 0;
  padding-bottom: 6pt;
  border-bottom: 1pt solid #222222;
}

.toc-intro {
  font-size: 8.8pt;
  color: #444444;
  margin: 0 0 14pt 0;
}

.toc-section {
  margin-bottom: 12pt;
  break-inside: avoid;
}

.toc-section-title {
  font-size: 11.2pt;
  font-weight: 700;
  margin: 0 0 5pt 0;
  padding-bottom: 2.5pt;
  border-bottom: 0.5pt solid #cccccc;
}

.toc-count {
  font-weight: 400;
  color: #555555;
  font-size: 9.2pt;
}

.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.toc-item {
  margin-bottom: 4.5pt;
  break-inside: avoid;
}

.toc-link {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8pt;
  text-decoration: none;
}

.toc-title {
  font-weight: 700;
  font-size: 9pt;
  color: #111111;
  text-decoration: underline;
  text-decoration-color: #999999;
}

.toc-status {
  font-family: "Atkinson Hyperlegible Mono", monospace;
  font-size: 7.2pt;
  color: #444444;
  border: 0.5pt solid #bbbbbb;
  padding: 0.5pt 4pt;
  border-radius: 2pt;
  flex-shrink: 0;
}

.toc-summary {
  font-size: 8pt;
  color: #4a4a4a;
  line-height: 1.35;
  margin-top: 1pt;
}

/* Section opener */
.section-opener {
  padding-top: 0.4in;
  break-after: page;
}

.section-kicker {
  font-family: "Familjen Grotesk", sans-serif;
  font-size: 8.5pt;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #555555;
  margin-bottom: 6pt;
}

.section-heading {
  font-size: 24pt;
  font-weight: 700;
  margin: 0 0 14pt 0;
  padding-bottom: 8pt;
  border-bottom: 1.25pt solid #141414;
}

.section-index {
  margin: 0;
  padding-left: 18pt;
}

.section-index li {
  margin-bottom: 6pt;
  font-size: 10pt;
}

.section-index .status-pill {
  margin-left: 6pt;
}

/* Handbook article */
.hb-page {
  break-before: page;
}

.hb-page.first-in-section {
  break-before: auto;
}

.hb-page-header {
  border-bottom: 1pt solid #222222;
  padding-bottom: 8pt;
  margin-bottom: 12pt;
  break-after: avoid;
}

.hb-page-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5pt;
  font-size: 8pt;
  color: #4a4a4a;
  margin-bottom: 5pt;
}

.meta-sep {
  color: #999999;
}

.status-pill {
  font-family: "Atkinson Hyperlegible Mono", monospace;
  font-size: 7.3pt;
  color: #222222;
  background: #f2f2f2;
  border: 0.5pt solid #bdbdbd;
  padding: 0.5pt 4.5pt;
  border-radius: 2pt;
}

.meta-route {
  font-family: "Atkinson Hyperlegible Mono", monospace;
  font-size: 7.6pt;
  color: #333333;
  background: none;
  padding: 0;
}

.hb-page-title {
  font-size: 17.5pt;
  font-weight: 700;
  line-height: 1.18;
  margin: 0 0 5pt 0;
}

.hb-page-summary {
  font-size: 9.2pt;
  color: #3a3a3a;
  margin: 0;
  line-height: 1.42;
}

/* Body headings and prose */
.hb-page-body h2 {
  font-size: 11.8pt;
  font-weight: 700;
  margin: 14pt 0 5pt 0;
  padding-bottom: 2.5pt;
  border-bottom: 0.5pt solid #cccccc;
  break-after: avoid;
}

.hb-page-body h3 {
  font-size: 10pt;
  font-weight: 700;
  margin: 10pt 0 4pt 0;
  break-after: avoid;
}

.hb-page-body h4 {
  font-size: 9.2pt;
  font-weight: 700;
  margin: 8pt 0 3pt 0;
  break-after: avoid;
}

.hb-page-body p {
  margin: 0 0 6.5pt 0;
  orphans: 3;
  widows: 3;
  overflow-wrap: break-word;
}

.hb-page-body ul,
.hb-page-body ol {
  margin: 0 0 7pt 0;
  padding-left: 16pt;
}

.hb-page-body li {
  margin-bottom: 3pt;
  overflow-wrap: break-word;
}

.hb-page-body li > p {
  margin-bottom: 3pt;
}

/* Inline code & code blocks */
code {
  font-family: "Atkinson Hyperlegible Mono", ui-monospace, monospace;
  font-size: 0.86em;
  background: #f4f4f4;
  padding: 0.5pt 2.5pt;
  border-radius: 2pt;
  overflow-wrap: anywhere;
  word-break: break-word;
}

pre {
  background: #f6f6f6;
  border: 0.5pt solid #d4d4d4;
  border-left: 2pt solid #333333;
  padding: 7pt 8.5pt;
  margin: 6pt 0 9pt 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-family: "Atkinson Hyperlegible Mono", ui-monospace, monospace;
  font-size: 7.8pt;
  line-height: 1.4;
  break-inside: avoid;
  max-width: 100%;
}

pre.code-long {
  break-inside: auto;
}

pre code {
  background: none;
  padding: 0;
  font-size: inherit;
  border-radius: 0;
}

/* Tables: repeat header row across page breaks, never clip right margin */
table.hb-table {
  width: 100%;
  max-width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  margin: 6pt 0 10pt 0;
  font-size: 8.3pt;
  line-height: 1.38;
}

table.hb-table.cols-2 th:first-child,
table.hb-table.cols-2 td:first-child {
  width: 30%;
}

table.hb-table.cols-3 th:first-child,
table.hb-table.cols-3 td:first-child {
  width: 26%;
}

table.hb-table.cols-4 {
  font-size: 8pt;
}

table.hb-table.cols-5 {
  font-size: 7.5pt;
  line-height: 1.34;
}

table.hb-table.cols-6 {
  font-size: 7pt;
  line-height: 1.3;
}

table.hb-table thead {
  display: table-header-group;
}

table.hb-table tr {
  break-inside: avoid;
}

table.hb-table th,
table.hb-table td {
  border: 0.5pt solid #cccccc;
  padding: 4pt 5pt;
  text-align: left;
  vertical-align: top;
  overflow-wrap: break-word;
  word-break: normal;
}

table.hb-table th {
  background: #f2f2f2;
  font-family: "Familjen Grotesk", sans-serif;
  font-weight: 700;
  color: #111111;
}

table.hb-table code {
  font-size: 0.88em;
  padding: 0.3pt 1.5pt;
  overflow-wrap: break-word;
  word-break: normal;
}

blockquote {
  margin: 6pt 0 8pt 0;
  padding: 4pt 10pt;
  border-left: 2pt solid #666666;
  color: #333333;
}

hr {
  border: none;
  border-top: 0.5pt solid #cccccc;
  margin: 10pt 0;
}
</style>
</head>
<body>
  <section class="cover">
    <div>
      <div class="cover-kicker">Aurora Clinical Case Intelligence · Reference Manual</div>
      <h1 class="cover-title">Aurora Handbook</h1>
      <p class="cover-subtitle">
        Complete operational, clinical, and algorithmic reference for Aurora: what each capability does, how computed results are calculated, which published standards apply, where the code departs from them, and how access is audited.
      </p>
      <div class="cover-stats">
        <div>
          <div class="cover-stat-value">${counts.total}</div>
          <div class="cover-stat-label">Handbook pages</div>
        </div>
        <div>
          <div class="cover-stat-value">${sections.length}</div>
          <div class="cover-stat-label">Sections</div>
        </div>
        <div>
          <div class="cover-stat-value">${counts.available} / ${counts.limited} / ${counts.disconnected}</div>
          <div class="cover-stat-label">Available · Limited · Disconnected</div>
        </div>
        <div>
          <div class="cover-stat-value">43</div>
          <div class="cover-stat-label">Fictional beta charts</div>
        </div>
      </div>
      <div class="cover-note">
        <strong>Research use only.</strong> Aurora is not clinically validated and is not a medical device. All seeded synthetic beta patient charts, notes, measurements, imaging studies, genomic findings, cases, and simulated reanalysis alerts are fictional. Verify every computed output and model-assisted summary against primary sources before clinical use.
      </div>
    </div>
    <div class="cover-footer">
      <span>Canonical source: frontend/src/content/handbook/</span>
      <span>Local reference build · Not for external distribution</span>
    </div>
  </section>

  <section class="toc">
    <h1 class="toc-heading">Table of contents</h1>
    <p class="toc-intro">All ${counts.total} pages in section and order sequence. Select any title to jump directly to that page.</p>
    ${tocHtml}
  </section>

  ${bodyHtml}
</body>
</html>`;
}

async function main() {
  const { pages, sections } = loadPages();
  const html = buildHtml(pages, sections);

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 682, height: 960 },
    });
    await page.setContent(html, { waitUntil: "load" });
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => document.fonts.ready);

    // Layout overflow verification at exact printable Letter content width (~7.1in = 682px at 96dpi).
    const overflows = await page.evaluate(() => {
      const issues = [];
      const rootRight = document.documentElement.clientWidth;
      for (const el of document.querySelectorAll("table.hb-table, pre")) {
        const rect = el.getBoundingClientRect();
        const article = el.closest("article");
        const pageId = article ? article.id : "front-matter";
        if (el.scrollWidth > el.clientWidth + 2 || rect.right > rootRight + 2) {
          issues.push({
            pageId,
            tag: el.tagName.toLowerCase(),
            scrollWidth: Math.round(el.scrollWidth),
            clientWidth: Math.round(el.clientWidth),
            right: Math.round(rect.right),
            rootRight,
          });
        }
      }
      return issues;
    });

    if (overflows.length > 0) {
      console.warn(
        `WARNING: ${overflows.length} element(s) exceeded printable width:`,
        overflows.slice(0, 10),
      );
    } else {
      console.log("Layout width check: 0 horizontal overflows across all tables and code blocks.");
    }

    fs.mkdirSync(path.dirname(OUTPUT_PDF), { recursive: true });
    await page.pdf({
      path: OUTPUT_PDF,
      format: "Letter",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
    });

    const stat = fs.statSync(OUTPUT_PDF);
    console.log(
      `Generated ${path.relative(ROOT, OUTPUT_PDF)} (${pages.length} handbook pages, ${sections.length} sections, ${(stat.size / (1024 * 1024)).toFixed(2)} MB).`,
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
