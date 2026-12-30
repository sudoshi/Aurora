import { type Locator, type Page, expect, test } from "@playwright/test";

export function fixturePassword(account: "admin" | "reviewer"): string {
  const name = account === "admin" ? "AURORA_INITIAL_ADMIN_PASSWORD" : "AURORA_REVIEWER_PASSWORD";
  const password = process.env[name];
  if (!password) throw new Error('Set ' + name + ' for your isolated test workspace.');
  return password;
}

/**
 * Submit a filled sign-in form. Aurora allows five attempts a minute from one address,
 * and a fast run can reach that, so wait as long as the server asks and submit once more.
 */
export async function submitSignIn(page: Page): Promise<void> {
  const submit = async () => {
    const answered = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/api/auth/login"));
    await page.getByRole("button", { name: /^sign in$/i }).click();
    return answered;
  };
  const first = await submit();
  if (first.status() !== 429) return;
  const wait = (Number(first.headers()["retry-after"] ?? 60) + 1) * 1000;
  test.setTimeout(test.info().timeout + wait);
  await page.waitForTimeout(wait);
  expect((await submit()).status()).not.toBe(429);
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
  await submitSignIn(page);
  // Wait for navigation away from login page
  await expect(page).not.toHaveURL(/\/login/);
}

/** Scope selectors to the main navigation so a case author's name cannot match. */
export async function navigateTo(page: Page, label: "Copilot" | "Admin overview" | "Commons"): Promise<void> {
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await expect(navigation).toBeVisible();
  await navigation.getByRole("link", { name: label, exact: true }).click();
}

/** Patient record views are buttons that carry a count beside the name. */
export function recordView(page: Page, name: string): Locator {
  return page.getByRole("navigation", { name: "Record views" }).getByRole("button", { name: new RegExp("^" + name) });
}

export async function openRecordView(page: Page, name: string): Promise<void> {
  const view = recordView(page, name);
  await view.click();
  await expect(view).toHaveAttribute("aria-current", "page");
}
