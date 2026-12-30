import { test, expect } from "@playwright/test";

test.describe.serial("Case lifecycle", () => {
  /** Unique title used by the create test and referenced by the detail test. */
  const caseTitle = `E2E Test Case ${Date.now()}`;

  test("case list page loads", async ({ page }) => {
    await page.goto("/cases");

    // Heading
    await expect(
      page.getByRole("heading", { name: /cases/i })
    ).toBeVisible();

    // New Case button
    await expect(
      page.getByRole("button", { name: /new case/i })
    ).toBeVisible();
  });

  test("can create a new case", async ({ page }) => {
    await page.goto("/cases");

    // Open the create-case modal
    await page.getByRole("button", { name: /new case/i }).click();

    // Fill the title field (label "Title", id "case-title")
    await page.getByLabel(/title/i).fill(caseTitle);

    // Leave specialty (oncology), case type (tumor_board), urgency (routine) at defaults

    // Submit the form
    await page.getByRole("button", { name: /create case/i }).click();

    // Wait for modal to close -- the CaseForm overlay disappears on success
    await expect(page.getByRole("button", { name: /create case/i })).toBeHidden({
      timeout: 10_000,
    });

    // Creating a case opens it.
    await expect(page.getByRole("heading", { name: caseTitle })).toBeVisible({ timeout: 10_000 });
  });

  test("can view case detail and team tab", async ({ page }) => {
    await page.goto("/cases");

    // Wait for case list to load
    await expect(
      page.getByRole("heading", { name: /cases/i })
    ).toBeVisible();

    // Click on the case we just created
    await page.getByLabel("Search cases").fill(caseTitle);
    const caseLink = page.getByRole("link", { name: caseTitle });
    await expect(caseLink).toBeVisible({ timeout: 10_000 });
    await caseLink.click();

    // Assert we are on the case detail page -- the case title appears as the h1 heading
    await expect(
      page.getByRole("heading", { name: new RegExp(caseTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") })
    ).toBeVisible({ timeout: 10_000 });

    // Click the "Team" tab (role="tab" with aria-selected)
    const teamTab = page.getByRole("tab", { name: /team/i });
    await expect(teamTab).toBeVisible();
    await teamTab.click();

    // Assert the Team panel renders -- "Add Member" button is visible
    await expect(
      page.getByRole("button", { name: /add member/i })
    ).toBeVisible({ timeout: 10_000 });
  });
});

test("record a decision, vote, approve and verify the saved state after reload", async ({page}) => {
  const proposal = "Synthetic board review " + Date.now();
  await page.goto("/cases/1?tab=decisions");
  await expect(page.getByRole("tab", {name:"Decisions"})).toHaveAttribute("aria-selected","true");
  await page.getByRole("button", {name: "Propose Decision"}).click();
  await page.getByPlaceholder("What is the recommendation?").fill(proposal);
  await page.getByPlaceholder("Supporting rationale...").fill("Workflow validation for a synthetic case");
  const created = page.waitForResponse(response => response.url().endsWith("/api/cases/1/decisions") && response.request().method() === "POST");
  await page.getByRole("button", {name:"Propose", exact:true}).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const decision = (await response.json()).data;
  const row = page.getByRole("article", {name: proposal, exact:true});
  await expect(row).toBeVisible();
  const voted = page.waitForResponse(r => r.url().endsWith("/api/decisions/" + decision.id + "/vote"));
  await row.getByRole("button", {name:/^Agree/}).click();
  expect((await voted).ok()).toBe(true);
  await expect(row.getByText("1 vote", {exact:true})).toBeVisible();
  const finalized = page.waitForResponse(r => r.url().endsWith("/api/decisions/" + decision.id + "/finalize"));
  await row.getByRole("button", {name: "Approve", exact:true}).click();
  const review = page.getByRole("dialog", { name: "Approve decision?" });
  await expect(review).toContainText(proposal);
  await expect(review).toContainText("MRN");
  await review.getByRole("button", { name: "Cancel" }).click();
  await expect(row.getByRole("button", {name: "Approve", exact:true})).toBeFocused();
  await row.getByRole("button", {name: "Approve", exact:true}).click();
  await review.getByRole("button", { name: "Confirm approval" }).click();
  expect((await finalized).ok()).toBe(true);
  await page.reload();
  await expect(page.getByText(proposal, {exact:true})).toBeVisible();
  await expect(row.getByText("Approved", {exact:true})).toBeVisible();
  await expect(row.getByRole("button", {name:/^Agree/})).toHaveCount(0);
});
