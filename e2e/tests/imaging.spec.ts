import { test, expect } from "@playwright/test";
import { loginAsAdmin } from "./helpers";

test.describe("Imaging", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto("/imaging");
    await expect(page.getByRole("heading", { name: /medical imaging/i })).toBeVisible();
  });

  test("loads the Imaging page", async ({ page }) => {
    await expect(page.getByRole("heading", { name: /medical imaging/i })).toBeVisible();
  });

  test("verify study browser loads", async ({ page }) => {
    await expect(page.getByRole("tab", { name: "Studies", exact: true })).toBeVisible();
    const table = page.getByRole("table").first();
    await expect(table).toBeVisible({ timeout: 10_000 });
    // CI has no image archive, so a study may or may not hold images.
    await expect(table.locator("tbody tr").first()).toBeVisible();
    await expect(table.getByRole("link").first()).toHaveAttribute("href", /\/imaging\/studies\/\d+$/);
  });

  test("verify stats bar renders", async ({ page }) => {
    await expect(page.getByText("Patients with imaging", { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("AI features", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Measurements", { exact: true }).first()).toBeVisible();
  });

  test("navigates to later pages and back", async ({page}) => {
    const first = page.getByRole("table").getByRole("link").first();
    await expect(first).toBeVisible();
    const href = await first.getAttribute("href");
    await page.getByRole("button", {name: "Next page"}).click();
    await expect(page.getByText(/page 2 of/i)).toBeVisible();
    await expect(first).not.toHaveAttribute("href", href!);
    await page.getByRole("button", {name: "Previous page"}).click();
    await expect(first).toHaveAttribute("href", href!);
  });

  test("keeps synthetic study metadata and measurements available without a PACS", async ({page}) => {
    await page.getByRole("table").getByRole("link").first().click();
    await expect(page).toHaveURL(/\/imaging\/studies\/\d+$/);
    await expect(page.getByText(/only studies indexed from orthanc|imaging viewer is not connected/i)).toBeVisible();
    await expect(page.locator('iframe[title="OHIF DICOM Viewer"]')).toHaveCount(0);
    await page.getByRole("tab", {name:/^Measurements/}).click();
    await expect(page.getByRole("button", {name:"Add measurement"})).toBeVisible();
    await page.getByRole("tab", {name:"Metadata", exact:true}).click();
    await expect(page.getByRole("button", {name:"Add measurement"})).toBeHidden();
  });

  // This separate check is selected only on an explicitly provisioned synthetic PACS.
  if (process.env.E2E_OHIF_STUDY_ID && process.env.E2E_OHIF_STUDY_UID) {
    test("opens the configured study in OHIF by StudyInstanceUID", async ({page}) => {
      await page.goto("/imaging/studies/" + process.env.E2E_OHIF_STUDY_ID);
      await page.getByRole("tab", {name:"Images"}).click();
      const iframe = page.locator('iframe[title="OHIF DICOM Viewer"]');
      await expect(iframe).toBeVisible();
      const src = new URL((await iframe.getAttribute("src"))!, page.url());
      expect(src.pathname).toBe("/ohif/viewer");
      expect(src.searchParams.get("StudyInstanceUIDs")).toBe(process.env.E2E_OHIF_STUDY_UID);
    });
  }
});
