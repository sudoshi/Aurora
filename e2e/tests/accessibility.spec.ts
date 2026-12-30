import { expect, test, type Page } from "@playwright/test";
import { checkAccessibility, checkDesktopFrame } from "./interfaceChecks";

// Stable primary keys are supplied by the isolated, freshly seeded beta.
// Never aim this route sweep at a host installation. The upload detail ID
// is generated during the upload workflow, which runs the same checks.
const areas = {
  access: ["/login", "/register", "/auth/callback"],
  casework: ["/", "/cases", "/cases/1", ...["discussion", "decisions", "documents", "annotations", "team"].map(tab => "/cases/1?tab=" + tab)],
  review: ["/calendar", "/sessions", "/sessions/1", "/decisions", "/decisions?view=mine", "/decisions?view=follow-ups", "/decisions?open=1"],
  records: ["/profiles", "/profiles/1", ...["list", "timeline", "labs", "visits", "notes", "genomics", "imaging", "diagnosis", "similar"].map(view => "/profiles/1?view=" + view)],
  imaging: ["/imaging", "/imaging?tab=timeline&patient=1", "/imaging?tab=features", "/imaging?tab=criteria", "/imaging?tab=analytics", "/imaging/studies/1",
    ...["measurements", "features", "segmentations", "metadata"].map(tab => "/imaging/studies/1?tab=" + tab)],
  genomics: ["/genomics", ...["drugs", "criteria", "uploads", "clinvar"].map(tab => "/genomics?tab=" + tab), "/genomics/analysis", "/genomics/tumor-board", "/kb-alerts"],
  discovery: ["/rare-disease", "/odysseys/1", "/similarity", "/copilot", "/copilot?patient=1",
    ...["guidelines", "drugs", "genomics", "prognosis", "rare-disease"].map(tab => "/copilot?patient=1&tab=" + tab)],
  teamwork: ["/commons", "/commons/general", "/commons/case-review", "/commons/ask-abby",
    ...["announcements", "wiki", "activity"].map(view => "/commons/general?view=" + view)],
  reference: ["/capabilities", "/handbook", "/handbook/response-assessment", "/unknown-page"],
  preferences: ["/settings", ...["notifications", "appearance", "account", "abby"].map(tab => "/settings?tab=" + tab)],
  administration: ["/admin", "/admin/users", "/admin/user-audit", "/admin/roles", "/admin/auth-providers", "/admin/ai-providers", "/admin/system-health"],
};

async function inspectView(page: Page, path: string, theme: "day" | "night") {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name));
  page.on("response", response => {
    if (response.status() >= 400 && new URL(response.url()).pathname.startsWith("/api/")) {
      errors.push("API " + response.status());
    }
  });

  await page.addInitScript(value => localStorage.setItem("aurora-theme", value), theme);
  await page.goto(path);
  await expect(page.getByText(/Synthetic beta.*No real patient data/i).first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.getByRole("note", { name: "Research Use Only disclaimer" }).first()).toBeVisible();
  // The heading and the selected tab can appear before the requested panel.
  // Audit the rendered content, including the result of any follow-up fetch.
  const loading = page.locator('main .skeleton:visible, main [role="status"][aria-label^="Loading"]:visible');
  await expect(loading, path + " initial content").toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 });
  await expect(loading, path + " settled content").toHaveCount(0, { timeout: 15_000 });
  const current = new URL(page.url());
  expect(current.pathname + current.search).toBe(path);
  await checkDesktopFrame(page);
  await checkAccessibility(page);
  expect.soft(errors, path + " runtime errors").toEqual([]);
}

test.describe("Synthetic beta desktop accessibility", () => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Uses the isolated beta fixture");
  for (const [area, paths] of Object.entries(areas)) {
    test.describe(area, () => {
      if (area === "access") test.use({ storageState: { cookies: [], origins: [] } });
      for (const viewport of [{ width: 1440, height: 960 }, { width: 1280, height: 800 }]) {
        for (const theme of ["night", "day"] as const) {
          test(`${viewport.width}px ${theme} with the production bundle`, async ({ context, baseURL }) => {
            test.setTimeout(180_000);
            expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
            for (const path of paths) {
              await test.step(path, async () => {
                const page = await context.newPage();
                try {
                  await page.setViewportSize(viewport);
                  await page.emulateMedia({ reducedMotion: "reduce" });
                  await inspectView(page, path, theme);
                } finally {
                  await page.close();
                }
              });
            }
          });
        }
      }
    });
  }
});
