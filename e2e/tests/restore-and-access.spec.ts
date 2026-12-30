import { test, expect } from "@playwright/test";
import { loginAsAdmin } from "./helpers";

/** What was closed, archived or switched off can be brought back from the interface. */
test.describe("Restoring and access", () => {
  test.beforeEach(async ({ page }) => loginAsAdmin(page));

  test("a comment carries a file, and its archived case returns with both", async ({ page }) => {
    const title = `Restore check ${Date.now()}`;
    await page.goto("/cases?new=1");
    await page.getByLabel(/title/i).fill(title);
    await page.getByRole("button", { name: /create case/i }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    await page.getByRole("tab", { name: /^Discussion/ }).click();
    await page.getByLabel("Add to the discussion").fill("Report attached");
    await page.getByLabel("Attach files").setInputFiles({ name: "report.txt", mimeType: "text/plain", buffer: Buffer.from("Fictional report\n") });
    await page.getByRole("button", { name: "Post comment" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download report.txt" }).click();
    expect((await download).suggestedFilename()).toBe("report.txt");

    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Archive case" }).click();
    await expect(page).toHaveURL(/\/cases$/);
    await page.getByLabel("Status", { exact: true }).selectOption("archived");
    await page.getByRole("button", { name: `Restore ${title}` }).click();
    await expect(page.getByText(`${title} is active again`)).toBeVisible();
    await page.getByLabel("Status", { exact: true }).selectOption("");
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("tab", { name: /^Discussion/ }).click();
    await expect(page.getByRole("button", { name: "Download report.txt" })).toBeVisible();
  });

  test("an archived channel comes back with its messages", async ({ page }) => {
    const slug = `restore-${Date.now()}`;
    await page.goto("/commons/general");
    await page.getByRole("button", { name: "Create channel" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill(slug);
    await page.getByRole("dialog").getByRole("button", { name: "Create channel" }).click();
    await expect(page).toHaveURL(new RegExp(`/commons/${slug}$`));
    await page.getByPlaceholder("Write a message...").fill("Keep this");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Keep this", { exact: true })).toBeVisible();
    if (!await page.getByRole("tab", { name: "Settings" }).isVisible()) await page.getByRole("button", { name: /details/i }).first().click();
    await page.getByRole("tab", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Archive channel" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page).toHaveURL(/\/commons\/general$/);
    await page.getByRole("button", { name: "Archived channels" }).click();
    await page.getByRole("button", { name: `Restore #${slug}` }).click();
    await expect(page).toHaveURL(new RegExp(`/commons/${slug}$`));
    await expect(page.getByText("Keep this", { exact: true })).toBeVisible();
  });

  test("a deactivated account cannot sign in until it is activated", async ({ page, browser, baseURL }) => {
    const email = `access-${Date.now()}@aurora.example`;
    const password = `Fx7-${Date.now()}aB`;
    const token = await page.evaluate(() => (JSON.parse(localStorage.getItem("aurora-auth") ?? "{}") as { state?: { token?: string } }).state?.token);
    const created = await page.request.post("/api/admin/users", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      data: { name: "Access Check", email, password, roles: ["attending"], send_temp_password: false },
    });
    expect(created.status()).toBe(201);

    await page.goto("/admin/users");
    await page.getByLabel("Search users by name or email").fill(email);
    await page.getByRole("button", { name: "Access Check", exact: true }).click();
    await page.getByRole("button", { name: "Deactivate account" }).click();
    await page.getByRole("button", { name: "Deactivate now" }).click();
    await expect(page.getByText("Inactive, cannot sign in")).toBeVisible();

    const other = await browser.newPage({ baseURL, storageState: { cookies: [], origins: [] } });
    await other.goto("/login");
    await other.getByLabel(/email/i).fill(email);
    await other.getByLabel(/password/i).fill(password);
    await other.getByRole("button", { name: /^sign in$/i }).click();
    await expect(other.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Activate account" }).click();
    await expect(page.getByRole("button", { name: "Deactivate account" })).toBeVisible();
    await other.getByRole("button", { name: /^sign in$/i }).click();
    await expect(other).not.toHaveURL(/\/login/);
    await other.close();
  });

  test("a colleague who is offline is found by name for a direct message", async ({ page }) => {
    await page.goto("/commons/general");
    await page.getByRole("button", { name: "New message" }).click();
    await page.getByLabel("To", { exact: true }).fill("Roya");
    await page.getByRole("option", { name: "Roya Fenwicke" }).click();
    await expect(page).toHaveURL(/\/commons\/dm_/);
  });
});
