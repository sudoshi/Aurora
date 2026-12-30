import { test, expect } from "@playwright/test";
import { openRecordView } from "./helpers";

test.describe("Genomic profile for the first seeded synthetic patient", () => {
  test.beforeEach(async ({page}) => {
    await page.goto("/profiles/1");
    await openRecordView(page, "Genomics");
  });

  test("displays recorded classification counts and treatment history without automatic briefing", async ({page}) => {
    await expect(page.getByRole("heading", {name: /Recorded classifications \(\d+ total\)/})).toBeVisible();
    await expect(page.getByRole("heading", {name: /Pathogenic or oncogenic\s*\([1-9]/})).toBeVisible();
    if (process.env.AURORA_SYNTHETIC_BETA === "true") {
      await expect(page.getByRole("button", {name: /generate/i})).toBeDisabled();
    }
    await page.getByRole("button", {name: "Show treatment history"}).click();
    await expect(page.getByRole("cell", {name: "TTR", exact: true})).toBeVisible();
  });

  test("reports the actual number of variants and handles absent coordinates", async ({page}) => {
    const cells = page.getByRole("table").last();
    await expect(cells.getByRole("cell", {name: "CYP2C9", exact: true})).toBeVisible();
    await expect(cells.locator("tbody tr")).toHaveCount(2);
    await expect(page.getByRole("heading", {name: /All variants\s*\(2\)/})).toBeVisible();
    await expect(cells).not.toContainText(/\b(null|undefined)\b/);
  });
});
