import { expect, test } from "@playwright/test";

// Only an explicitly installed synthetic pack is eligible. CI requires this
// suite. A tester running the standard fixtures can opt in after cardiac-demo.
if (process.env.AURORA_BETA_CARDIAC === "1") {
  test.describe("Synthetic Heart Team review", () => {
    test.beforeEach(async () => {
      expect(process.env.AURORA_SYNTHETIC_BETA).toBe("true");
    });

    test("create a board on a laptop, correct its inputs, then advance the new case", async ({ page }) => {
      const name = "Synthetic heart review " + Date.now();
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/cases");
      await page.getByRole("button", { name: /new case/i }).click();
      const form = page.getByRole("dialog", { name: "New Case" });
      await form.getByLabel("Title").fill(name);
      await form.getByLabel("Board Template").selectOption("cardiac-heart-team-tavr");
      await form.getByLabel(/Referral question/).fill("Review synthetic data entry");
      await form.getByLabel(/NYHA class/).selectOption("II");
      await form.getByLabel(/LVEF/).fill("54");
      await form.getByLabel(/Patient goals/).fill("Fictional example");
      const posted = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/api/cases"));
      await form.getByRole("button", { name: /Create Case/i }).click();
      const response = await posted;
      expect(response.status()).toBe(201);
      const { data } = await response.json();
      expect(data.state).toBe("referred");
      expect(data.structured_data).toMatchObject({ lvef_percent: "54", nyha_class: "II" });
      await page.goto("/cases/" + data.id);
      await page.getByRole("button", { name: "Edit inputs" }).click();
      await page.getByLabel(/LVEF/).fill("55");
      const saved = page.waitForResponse(r => r.request().method() === "PUT" && r.url().endsWith("/api/cases/" + data.id));
      await page.getByRole("button", { name: "Save inputs" }).click();
      const update = await saved;
      expect(update.ok()).toBeTruthy();
      expect((await update.json()).data.structured_data).toMatchObject({ lvef_percent: "55", nyha_class: "II" });
      await expect(page.getByText("Board inputs saved.")).toBeVisible();
      await page.getByRole("combobox", { name: "Next stage" }).selectOption("workup");
      const stage = page.waitForResponse(r => r.url().endsWith("/cases/" + data.id + "/transition"));
      await page.getByRole("button", { name: "Change stage" }).click();
      expect((await (await stage).json()).data.state).toBe("workup");
      await page.reload();
      await expect(page.getByText("Stage: Workup", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Edit inputs" }).click();
      await expect(page.getByLabel(/LVEF/)).toHaveValue("55");
    });

    test("link an explicit team review to the seeded agenda and reopen the recorded decision", async ({ page }) => {
      const title = "Heart Team review: aortic stenosis (synthetic)";
      const proposal = "Record synthetic review " + Date.now();
      await page.goto("/cases");
      await page.getByLabel("Search cases").fill("Heart Team review:");
      await page.getByText(title, { exact: true }).click();
      await page.getByRole("tab", { name: "Decisions" }).click();
      await page.getByRole("button", { name: "Propose Decision" }).click();
      const session = page.locator("#decision-session");
      await expect(session.locator("option").nth(1)).toContainText("Cardiac Heart Team (synthetic)");
      const [sessionId] = await session.selectOption({ index: 1 });
      await page.locator("#decision-rec").fill(proposal);
      await page.locator("#decision-candidacy").selectOption("undecided");
      await page.locator("#decision-optimization-plan").fill("Synthetic optimization entry");
      await page.locator("#decision-procedural-plan").fill("Synthetic procedural entry");
      await page.locator("#decision-followup-plan").fill(proposal + " follow-up");
      const posted = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/decisions"));
      await page.getByRole("button", { name: "Propose", exact: true }).click();
      const response = await posted;
      expect(response.status()).toBe(201);
      const { data } = await response.json();
      expect(data.session_id).toBe(Number(sessionId));
      expect(data.board_review).toEqual({
        candidacy: "undecided",
        optimization_plan: "Synthetic optimization entry",
        procedural_plan: "Synthetic procedural entry",
        follow_up_plan: proposal + " follow-up",
      });
      await page.goto("/cases/" + data.case_id + "?tab=decisions");
      await expect(page.getByText(proposal, { exact: true })).toBeVisible();
      await expect(page.getByText(proposal + " follow-up", { exact: false })).toBeVisible();
    });
  });
}
