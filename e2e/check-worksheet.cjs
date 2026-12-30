/** Exercise the file that a tester opens without a server or an account. */
const { chromium } = require("@playwright/test");
const { readFile } = require("node:fs/promises");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const assert = require("node:assert/strict");

const source = path.join(__dirname, "../docs/testing");

async function download(page, control, filename) {
  const [result] = await Promise.all([page.waitForEvent("download"), control.click()]);
  assert.equal(result.suggestedFilename(), filename);
  assert.equal(await result.failure(), null);
  return readFile(await result.path());
}

async function testWorksheet(browser, width, fixture) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true });
  const problems = [];
  page.on("pageerror", error => problems.push(error.name));
  page.on("request", request => {
    if (request.url().startsWith("http")) problems.push("Unexpected network request");
  });
  await page.goto(pathToFileURL(path.join(source, "Aurora-Beta.html")).href);
  assert.equal(await page.locator("select").count(), 12);
  assert.equal(await page.getByRole("link", { name: /Open Aurora/ }).getAttribute("href"),
    "https://aurora.acumenus.net/login");
  for (const summary of await page.locator("summary").all()) await summary.click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.doesNotMatch(await page.locator("main").innerText(), /\*\*|{{|}}/);
  assert.deepEqual(await download(page, page.getByText("Download fictional upload"), "review-example.vcf"), fixture);

  for (const [id, outcome] of [[1, "Pass"], [3, "Issue"], [6, "Blocked"]]) {
    await page.locator("#result-" + id).selectOption(outcome);
  }
  assert.equal(await page.getByRole("status").innerText(), "3 of 12 checked · Issues 1 · Blocked 1");
  assert.equal(await page.getByRole("progressbar").getAttribute("value"), "3");
  const report = await download(page, page.getByText("Download results"), "aurora-results.txt");
  const rows = report.toString("utf8").trimEnd().split("\n");
  assert.equal(rows.length, 14);
  assert.deepEqual(rows.slice(0, 2), ["Aurora internal beta", "Step\tCheck\tResult"]);
  const headings = await page.locator("ol h3").allTextContents();
  for (const [index, heading] of headings.entries()) {
    const state = ["Pass", "Untested", "Issue", "Untested", "Untested", "Blocked"][index] || "Untested";
    assert.deepEqual(rows[index + 2].split("\t"), [String(index + 1), heading, state]);
  }
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const violations = await page.evaluate(async () => {
    const scan = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    });
    return scan.violations.map(v => [v.id, v.nodes.map(n => n.target)]);
  });
  assert.deepEqual(violations, []);
  await page.emulateMedia({ media: "print" });
  assert.ok(await page.locator("#save").isHidden());
  assert.ok(await page.locator("#result-12").isVisible());
  assert.deepEqual(problems, []);
  await page.close();
}

(async () => {
  const fixture = await readFile(path.join(source, "fixtures/review-example.vcf"));
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 1280]) await testWorksheet(browser, width, fixture);
    console.log("Offline worksheet, fictional file, results, print controls and axe checks passed at both widths.");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
