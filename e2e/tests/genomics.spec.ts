import { test, expect } from "@playwright/test";

test.describe("Genomic profile for the first seeded synthetic patient", () => {
  test.beforeEach(async ({page}) => {
    await page.goto("/profiles/1");
    await page.getByRole("button", {name: /^Genomics\b/i}).click();
  });

  test("displays recorded classification counts and treatment history without automatic briefing", async ({page}) => {
    await expect(page.getByRole("heading", {name: "Genomic Summary"})).toBeVisible();
    await expect(page.getByText("Recorded Classifications (2 total)")).toBeVisible();
    await expect(page.getByRole("heading", {name: /Recorded Pathogenic \/ Likely Pathogenic Variants\s*\([1-9]/})).toBeVisible();
    if (process.env.AURORA_SYNTHETIC_BETA === "true") {
      await expect(page.getByRole("button", {name: "Generate Briefing"})).toBeDisabled();
    }
    await page.getByRole("button", {name: /Treatment History/}).click();
    await expect(page.getByRole("cell", {name: "TTR", exact: true})).toBeVisible();
  });

  test("reports the actual number of variants and handles absent coordinates", async ({page}) => {
    const cells = page.getByRole("table").last();
    await expect(cells.getByRole("cell", {name: "CYP2C9"})).toBeVisible();
    await expect(cells.locator("tbody tr")).toHaveCount(2);
    await expect(page.getByRole("heading", {name: /All Variants\s*\(2\)/})).toBeVisible();
    await expect(cells).not.toContainText(/\b(null|undefined)\b/);
  });
});
