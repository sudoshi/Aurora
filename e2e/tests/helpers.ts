import { type Page, expect } from "@playwright/test";

export function fixturePassword(account: "admin" | "reviewer"): string {
  const name = account === "admin" ? "AURORA_INITIAL_ADMIN_PASSWORD" : "AURORA_REVIEWER_PASSWORD";
  const password = process.env[name];
  if (!password) throw new Error('Set ' + name + ' for your isolated test workspace.');
  return password;
}

/**
 * Log in as the admin superuser. Navigates to login, fills credentials,
 * and waits for the dashboard to load.
 */
export async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto("/");

  const hasPersistedAuth = await page.evaluate(() => {
    const persisted = window.localStorage.getItem("aurora-auth");
    if (!persisted) return false;

    try {
      const parsed = JSON.parse(persisted) as {
        state?: { token?: string | null; isAuthenticated?: boolean };
      };

      return Boolean(parsed.state?.isAuthenticated && parsed.state.token);
    } catch {
      return false;
    }
  });

  if (hasPersistedAuth) {
    await expect(page).not.toHaveURL(/\/login/);
    await expect(
      page.getByRole("navigation", { name: /main navigation/i }),
    ).toBeVisible({ timeout: 15_000 });
    return;
  }

  await page.goto("/login");
  await page.getByLabel(/email/i).fill("admin@acumenus.net");
  await page.getByLabel(/password/i).fill(fixturePassword("admin"));
  await page.getByRole("button", { name: /^sign in$/i }).click();
  // Wait for navigation away from login page
  await expect(page).not.toHaveURL(/\/login/);
}

/** Scope selectors to the main navigation so a case author's name cannot match. */
export async function navigateTo(page: Page, label: "Copilot" | "Admin" | "Commons"): Promise<void> {
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await expect(navigation).toBeVisible();
  if (label === "Commons") {
    await navigation.getByRole("link", {name: "Commons", exact:true}).click();
    return;
  }
  const group = label === "Admin" ? "Admin" : "Intelligence";
  const item = label === "Admin" ? "Admin Dashboard" : "AI Copilot";
  await navigation.getByRole("button", {name: group, exact: true}).click();
  await page.getByRole("menuitem", {name: item, exact: true}).click();
}
