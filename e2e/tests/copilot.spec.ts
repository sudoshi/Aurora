import { test, expect } from "@playwright/test";
import { loginAsAdmin, navigateTo } from "./helpers";

test.describe("AI Copilot", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    await navigateTo(page, "Copilot");
    await expect(page.getByRole("heading", { name: "Abby Copilot" })).toBeVisible();
  });

  test("provides patient search and a research-use notice", async ({ page }) => {
    await expect(page.getByRole("combobox", {name: /search patient/i})).toBeVisible();
    await expect(page.getByRole("heading", {name: /select a patient/i})).toBeVisible();
    await expect(page.getByRole("note", {name:"Research use only", exact:true})).toBeVisible();
  });

  test("selects a synthetic patient, opens every support tab and labels each panel", async ({ page }) => {
    const search = page.getByRole("combobox", {name: /search patient/i});
    await search.fill("1");
    await search.press("Enter");
    for (const name of ["Trial Matching", "Guidelines", "Drug Interactions", "Genomics", "Prognosis"]) {
      const tab = page.getByRole("tab", {name, exact:true});
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected","true");
      await expect(page.getByRole("tabpanel", {name})).toBeVisible();
    }
  });
});
