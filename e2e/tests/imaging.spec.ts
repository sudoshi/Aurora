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
    // At least one study row with an index status renders. Don't require
    // "indexed" specifically: that status only exists after Orthanc indexing,
    // which isn't available in CI (studies seed as "pending"). Match either.
    await expect(table.getByText(/pending|indexed/i).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("verify stats bar renders", async ({ page }) => {
    await expect(page.getByText("Total Studies", { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("AI Features", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Persons with Imaging", { exact: true })).toBeVisible();
  });

  test("navigates to later pages and back", async ({page}) => {
    const first = page.getByRole("link", { name: "Details" }).first();
    await expect(first).toBeVisible();
    const href = await first.getAttribute("href");
    await page.getByRole("button", {name: "Next page"}).click();
    await expect(page.getByText(/page 2 of/)).toBeVisible();
    await expect(first).not.toHaveAttribute("href", href!);
    await page.getByRole("button", {name: "Previous page"}).click();
    await expect(first).toHaveAttribute("href", href!);
  });

  test("keeps synthetic study metadata and measurements available without a PACS", async ({page}) => {
    await page.getByRole("link", {name:"Details"}).first().click();
    await expect(page).toHaveURL(/\/imaging\/studies\/\d+$/);
    await expect(page.getByText(/only studies indexed from orthanc|imaging viewer is not connected/i)).toBeVisible();
    await expect(page.locator('iframe[title="OHIF DICOM Viewer"]')).toHaveCount(0);
    await page.getByRole("button", {name:"Measurements", exact:true}).click();
    await expect(page.getByRole("button", {name:"Add Measurement"})).toBeVisible();
    await expect(page.getByText("Study Metadata", {exact:true})).toBeHidden();
    await page.getByRole("button", {name:"Metadata", exact:true}).click();
    await expect(page.getByRole("button", {name:"Add Measurement"})).toBeHidden();
  });

  // This separate check is selected only on an explicitly provisioned synthetic PACS.
  if (process.env.E2E_OHIF_STUDY_ID && process.env.E2E_OHIF_STUDY_UID) {
    test("opens the configured study in OHIF by StudyInstanceUID", async ({page}) => {
      await page.goto("/imaging/studies/" + process.env.E2E_OHIF_STUDY_ID);
      await page.getByRole("button", {name:"View Scan"}).click();
      const iframe = page.locator('iframe[title="OHIF DICOM Viewer"]');
      await expect(iframe).toBeVisible();
      const src = new URL((await iframe.getAttribute("src"))!, page.url());
      expect(src.pathname).toBe("/ohif/viewer");
      expect(src.searchParams.get("StudyInstanceUIDs")).toBe(process.env.E2E_OHIF_STUDY_UID);
    });
  }
});
