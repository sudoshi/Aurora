import { test, expect } from "@playwright/test";
import { fixturePassword } from "./helpers";

test.describe("Login flow", () => {
  test("admin can log in and see the dashboard", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("admin@acumenus.net");
    await page.getByLabel(/password/i).fill(fixturePassword("admin"));
    await page.getByRole("button", { name: /sign in/i }).click();

    // The landing page heading is visible (auto-waits for navigation + render)
    await expect(
      page.getByRole("heading", { name: "Today", exact: true })
    ).toBeVisible({ timeout: 15_000 });

    // Its totals link to the patient list
    await expect(page.getByRole("navigation", { name: "Workspace totals" }).getByRole("link", { name: /patients/i })).toBeVisible();
  });

  test("invalid credentials show error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill("wrong@example.com");
    await page.getByLabel(/password/i).fill("incorrect-test-value");
    await page.getByRole("button", { name: /sign in/i }).click();

    // Error message should appear (backend: "do not match" or frontend fallback)
    await expect(
      page.getByText(/invalid|error|incorrect|do not match|credentials|failed/i)
    ).toBeVisible({ timeout: 10_000 });

    // Should remain on login page
    await expect(page).toHaveURL(/\/login/);
  });

  test("shows the correct registration policy for this build", async ({ page }) => {
    await page.goto("/login");
    const create = page.getByRole("link", { name: /create account/i });
    if (process.env.AURORA_SYNTHETIC_BETA === "true") {
      await expect(page.getByText(/Synthetic beta.*No real patient data/i)).toBeVisible();
      await expect(create).toHaveCount(0);
      await page.goto("/register");
      await expect(page.getByText(/Assigned Test Accounts Only/i)).toBeVisible();
      await expect(page.locator("form")).toHaveCount(0);
    } else {
      await expect(create).toBeVisible();
    }
  });
});
