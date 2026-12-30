import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixturePassword } from "./helpers";

test("assign a case by name and let the second tester vote and close a follow-up", async ({
  page, browser, baseURL,
}) => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Uses assigned synthetic accounts");
  test.setTimeout(60_000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const title = "Shared review " + Date.now();
  const proposal = "Collect feedback on " + title;
  const followUp = "Save review notes " + title;
  const verifyDialog = async () => {
    const { violations } = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations.map(rule => [rule.id, rule.nodes.map(node => node.target)])).toEqual([]);
  };

  await page.goto("/cases");
  await page.getByRole("button", { name: "New Case" }).click();
  const create = page.getByRole("dialog", { name: "New Case" });
  await create.getByLabel("Title").fill(title);
  const patient = create.getByRole("combobox", { name: /patient/i });
  await patient.fill("DEMO-ON-001");
  await expect(create.getByRole("option", { name: /DEMO-ON-001/ })).toBeVisible();
  await verifyDialog();
  await patient.press("Enter");
  await expect(create.getByRole("button", { name: "Clear patient", exact: true })).toBeVisible();
  const posted = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/api/cases"));
  await create.getByRole("button", { name: "Create Case" }).click();
  const created = await posted;
  expect(created.status()).toBe(201);
  const { data: record } = await created.json();
  expect(record.patient_id).toBeGreaterThan(0);

  const url = "/cases/" + record.id;
  await page.goto(url);
  await page.getByRole("tab", { name: /^Team/ }).click();
  await page.getByRole("button", { name: "Add Member" }).click();
  const invite = page.getByRole("dialog", { name: "Add Team Member" });
  const teammate = invite.getByRole("combobox", { name: "Teammate" });
  await teammate.fill("Aurora Reviewer");
  await expect(invite.getByRole("option", { name: /Aurora Reviewer/ })).toBeVisible();
  await verifyDialog();
  await teammate.press("ArrowDown");
  await teammate.press("Enter");
  await invite.getByLabel("Role", { exact: true }).selectOption("reviewer");
  const added = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith(url + "/team"));
  await invite.getByRole("button", { name: "Add Member" }).click();
  expect((await added).status()).toBe(201);
  await expect(invite).toBeHidden();
  await expect(page.getByText("Aurora Reviewer", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Decisions" }).click();
  await page.getByRole("button", { name: "Propose Decision" }).click();
  await page.getByPlaceholder("What is the recommendation?").fill(proposal);
  await page.getByRole("button", { name: "Propose", exact: true }).click();
  await expect(page.getByText(proposal, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Votes and follow-up/ }).click();
  await page.getByLabel("Follow-up task title").fill(followUp);
  await page.getByRole("button", { name: "Add follow-up", exact: true }).click();
  await expect(page.getByText(followUp, { exact: true })).toBeVisible();

  const reviewer = await browser.newPage({ baseURL, storageState: { cookies: [], origins: [] } });
  try {
    await reviewer.goto("/login");
    await reviewer.getByLabel(/email/i).fill("reviewer@aurora.example");
    await reviewer.getByLabel(/password/i).fill(fixturePassword("reviewer"));
    await reviewer.getByRole("button", { name: /^sign in$/i }).click();
    await expect(reviewer.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    await reviewer.goto("/cases");
    await reviewer.getByLabel("Search cases").fill(title);
    await reviewer.getByText(title, { exact: true }).click();
    await reviewer.getByRole("tab", { name: "Decisions" }).click();
    await expect(reviewer.getByText(proposal, { exact: true })).toBeVisible();
    await reviewer.getByRole("button", { name: /^Agree/ }).click();
    await expect(reviewer.getByText("1 vote", { exact: true })).toBeVisible();
    await reviewer.getByRole("button", { name: /^Votes and follow-up/ }).click();
    const task = reviewer.getByRole("checkbox", { name: new RegExp(followUp) });
    await expect(task).not.toBeChecked();
    await task.click();
    await expect(task).toBeChecked();
    await page.reload();
    await page.getByRole("tab", { name: "Decisions" }).click();
    await expect(page.getByText("1 vote", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^Votes and follow-up/ }).click();
    await expect(page.getByRole("checkbox", { name: new RegExp(followUp) })).toBeChecked();
  } finally {
    await reviewer.close();
  }
});
