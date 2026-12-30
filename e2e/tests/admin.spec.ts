import { test, expect } from "@playwright/test";
import { loginAsAdmin, navigateTo } from "./helpers";

test.describe("Administration", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    await navigateTo(page, "Admin overview");
    await expect(page.getByRole("heading", { name: "Administration" })).toBeVisible();
  });

  test("displays user and role metrics", async ({ page }) => {
    await expect(page.getByText("Accounts", {exact:true})).toBeVisible();
    await expect(page.locator("main").getByRole("link", {name:/roles.*permissions/i})).toBeVisible();
  });

  test("opens the user list and renders the fixture account", async ({ page }) => {
    await page.locator("main").getByRole("link", {name:/^users/i}).click();
    await expect(page.getByRole("heading", {name:"Users", exact: true})).toBeVisible();
    await expect(page.getByText("admin@acumenus.net", {exact:true})).toBeVisible();
  });

  test("shows health information for the API, queue, Redis and data sources", async ({ page }) => {
    await page.locator("main").getByRole("link", {name: /^system health/i}).click();
    await expect(page.getByRole("heading", {name:"System health", level:1})).toBeVisible();
    for (const service of ["Backend API", "Redis", "Job Queue", "ClinVar"]) {
      await expect(page.locator("main").getByText(service, {exact:false}).first()).toBeVisible();
    }
  });
});
