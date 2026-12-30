import { test, expect } from "@playwright/test";
import { loginAsAdmin } from "./helpers";

test("a calendar entry can be added, changed and deleted", async ({ page }) => {
  const title = `Grand rounds ${Date.now()}`;
  await loginAsAdmin(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Calendar" }).click();
  await page.getByRole("button", { name: "Add entry" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Date and time").fill("2099-06-03T14:30");
  await dialog.getByLabel("Location").fill("Auditorium");
  await dialog.getByLabel("Add a person (optional)").fill("Roya");
  await dialog.getByRole("option", { name: "Roya Fenwicke" }).click();
  await dialog.getByRole("button", { name: "Add entry" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row).toContainText("2:30 PM");
  await expect(row).toContainText("Roya Fenwicke");

  await row.getByRole("button", { name: `Edit ${title}` }).click();
  await dialog.getByLabel("Location").fill("Room 4");
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect(row).toContainText("Room 4");
  await expect(row).toContainText("Roya Fenwicke");

  await row.getByRole("button", { name: `Delete ${title}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(title)).toHaveCount(0);
});
