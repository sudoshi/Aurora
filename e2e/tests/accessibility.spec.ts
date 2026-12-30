import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Stable primary keys are supplied by the isolated, freshly seeded beta.
// Never aim this route sweep at a host installation.
const areas = {
  access: ["/login", "/register"],
  casework: ["/", "/cases", "/cases/1", "/cases/1?tab=decisions", "/sessions", "/decisions"],
  records: ["/profiles", "/profiles/1", "/imaging", "/imaging/studies/1", "/similarity", "/copilot"],
  genomics: ["/genomics", "/genomics/analysis", "/genomics/tumor-board", "/rare-disease", "/kb-alerts"],
  teamwork: ["/commons/general", "/settings", "/settings?tab=notifications"],
  reference: ["/capabilities", "/handbook", "/handbook/response-assessment"],
  administration: ["/admin", "/admin/users", "/admin/user-audit", "/admin/roles", "/admin/auth-providers", "/admin/ai-providers", "/admin/system-health"],
};

async function inspectView(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name));
  page.on("response", response => {
    if (response.status() >= 400 && new URL(response.url()).pathname.startsWith("/api/")) {
      errors.push("API " + response.status());
    }
  });

  await page.goto(path);
  await expect(page.getByText(/Synthetic beta.*No real patient data/i).first()).toBeVisible();
  await page.waitForLoadState("networkidle", { timeout: 15_000 });
  const current = new URL(page.url());
  expect(current.pathname + current.search).toBe(path);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const overflow = await page.evaluate(() =>
    Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) - window.innerWidth
  );
  expect.soft(overflow, path + " horizontal overflow in CSS pixels").toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  // Avoid recording DOM text, entered values or resource URLs in CI.
  const issues = violations.map(rule => ({ rule: rule.id, nodes: rule.nodes.map(node => node.target) }));
  expect.soft(issues, path + " WCAG 2.1 A/AA checks").toEqual([]);
  expect.soft(errors, path + " runtime errors").toEqual([]);
}

test.describe("Synthetic beta accessibility", () => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Uses the isolated beta fixture");
  for (const [area, paths] of Object.entries(areas)) {
    test.describe(area, () => {
      if (area === "access") test.use({ storageState: { cookies: [], origins: [] } });
      for (const width of [1440, 390]) {
        test(width + "px with the production bundle", async ({ context, baseURL }) => {
          test.setTimeout(180_000);
          expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
          for (const path of paths) {
            await test.step(path, async () => {
              const page = await context.newPage();
              try {
                await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
                await page.emulateMedia({ reducedMotion: "reduce" });
                await inspectView(page, path);
              } finally {
                await page.close();
              }
            });
          }
        });
      }
    });
  }
});
