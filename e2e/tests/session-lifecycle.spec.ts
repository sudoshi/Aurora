import { test, expect } from "@playwright/test";

test("schedule, attach and withdraw a case, start and end a real session", async ({ page }) => {
  const title = "Synthetic review " + Date.now();
  await page.goto("/sessions");
  await page.getByRole("button", { name: "Schedule Session" }).first().click();
  await page.locator("#session-title").fill(title);
  const tomorrow = new Date(Date.now() + 86400000);
  await page.locator("#session-datetime").fill(tomorrow.toISOString().slice(0, 16));
  const created = page.waitForResponse(r => r.url().endsWith("/api/sessions") && r.request().method() === "POST");
  await page.locator("form").getByRole("button", { name: "Schedule Session" }).click();
  expect((await created).status()).toBe(201);
  await page.getByText(title, { exact: true }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const cases = page.getByRole("combobox", { name: /select case to attach/i });
  const remove = page.getByRole("button", { name: /remove .+ from agenda/i });
  const attach = async () => {
    await cases.selectOption({ index: 1 });
    await page.getByRole("spinbutton", { name: "Minutes allotted" }).fill("20");
    const added = page.waitForResponse(r => /\/api\/sessions\/\d+\/cases$/.test(r.url()) && r.request().method() === "POST");
    await page.getByRole("button", { name: "Add Case", exact: true }).click();
    expect((await added).status()).toBe(201);
    await expect(remove).toBeVisible();
  };
  await attach();
  await remove.click();
  await expect(remove).toHaveCount(0);
  await attach();
  await page.reload();
  await expect(remove).toBeVisible();
  await page.getByRole("button", { name: "Start Session" }).click();
  await expect(page.getByText("live", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "End Session" }).click();
  await expect(page.getByText("completed", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("completed", { exact: true })).toBeVisible();
});
