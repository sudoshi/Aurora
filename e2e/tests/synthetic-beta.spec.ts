import { checkAccessibility, checkDesktopFrame } from "./interfaceChecks";
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { submitSignIn } from "./helpers";

test.describe("Assigned-account synthetic beta", () => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Requires the disposable beta fixtures");

  test("a queued upload reaches review and preserves the skipped-row report", async ({ page }) => {
    const filename = "test-" + Date.now() + ".vcf";
    await page.goto("/genomics");
    await page.getByRole("button", { name: "Upload variants" }).click();
    const dialog = page.getByRole("dialog", { name: "Upload variants" });
    await expect(dialog.getByRole("combobox", { name: "Genome build" })).toHaveValue("");
    await dialog.locator('input[type="file"]').setInputFiles({
      name: filename,
      mimeType: "text/plain",
      buffer: Buffer.from([
        "##fileformat=VCFv4.2",
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO",
        "1\t101\t.\tA\tG\t.\tPASS\t.",
        "1\t102\t.\tG\t.\t.\tPASS\t.",
        "",
      ].join("\n")),
    });
    await dialog.getByLabel(/Sample ID/).fill("TEST-UNMATCHED-" + Date.now());
    const queued = page.waitForResponse(
      res => res.request().method() === "POST" && res.url().endsWith("/api/genomics/uploads")
    );
    await dialog.getByRole("button", { name: "Upload & Parse" }).click();
    const response = await queued;
    expect(response.status()).toBe(201);
    const { data } = await response.json();
    expect(data.genome_build).toBeNull();
    await expect(dialog).toBeHidden();
    await page.goto("/genomics/uploads/" + data.id);
    await expect(page.getByText(/Review required:/i)).toBeVisible({timeout: 20_000});
    const summary = page.getByTestId("upload-parse-summary");
    await expect(summary).toContainText(/1 skipped row/);
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await expect(summary).toContainText(/alternate|allele|skipped/i);
    await page.reload();
    await expect(summary).toContainText(/1 skipped row/);
  });

  test("an offline AI response stays labelled and the conversation can be reopened", async ({ page }) => {
    const question = "Synthetic chat " + Date.now();
    await page.goto("/");
    await expect(page.getByRole("button", {name:"Ask Abby", exact:true})).toBeVisible();
    await page.keyboard.press("Control+Shift+A");
    const panel = page.getByRole("dialog", {name:"Abby AI"});
    await expect(panel).toBeVisible();
    await panel.getByRole("textbox").fill(question);
    const completed = page.waitForResponse(res => res.url().endsWith("/api/abby/chat"));
    await panel.getByRole("button", {name:"Send message"}).click();
    const response = await completed;
    expect(response.ok()).toBe(true);
    expect((await response.json()).ai_status).toBe("degraded");
    await expect(panel.getByText("Degraded advisory response")).toBeVisible();
    await page.reload();
    await page.getByRole("button", {name:"Ask Abby", exact:true}).click();
    await panel.getByRole("button", {name:"Conversation history"}).click();
    await panel.getByRole("button", {name: new RegExp("^" + question)}).click();
    await expect(panel.getByLabel("Abby conversation messages").getByText(question, {exact: true})).toBeVisible();
    await expect(panel.getByText("Degraded advisory response")).toBeVisible();
    await expect(panel.getByRole("heading", {name:"Conversation history"})).toBeHidden();
    await expect(panel.getByRole("textbox")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  test("an admin assigns a test account which can sign in and save its own profile and preferences", async ({ page, browser, baseURL }) => {
    test.setTimeout(60_000);
    const email = "beta-" + randomUUID() + "@aurora.example";
    const initial = "Aa8-" + randomUUID();
    await page.goto("/admin/users");
    await page.getByRole("button", {name:"New User"}).click();
    const create = page.getByRole("dialog", {name:"New User"});
    await create.getByLabel("Full Name").fill("Synthetic Tester");
    await create.getByLabel("Email").fill(email);
    await create.getByLabel("Password").fill(initial);
    await create.getByRole("checkbox", {name:"attending"}).check();
    const submitted = page.waitForResponse(res => res.request().method() === "POST" && res.url().endsWith("/api/admin/users"));
    await create.getByRole("button", {name:"Create User"}).click();
    expect((await submitted).status()).toBe(201);
    await expect(create).toBeHidden();
    // Earlier runs leave accounts behind, so the new one may not be on the first page.
    await page.getByRole("searchbox", {name:"Search users by name or email"}).fill(email);
    await expect(page.getByText(email, {exact: true})).toBeVisible();

    const reviewer = await browser.newPage({baseURL, storageState: {cookies:[], origins:[]}});
    try {
      await reviewer.goto("/login");
      await reviewer.getByLabel(/email/i).fill(email);
      await reviewer.getByLabel(/password/i).fill(initial);
      await submitSignIn(reviewer);
      const change = reviewer.getByRole("dialog");
      await expect(change).toBeVisible();
      await expect(reviewer.getByRole("navigation", {name:"Main navigation"})).toHaveCount(0);
      await reviewer.keyboard.press("Escape");
      await expect(change).toBeVisible();
      await expect(reviewer.locator("#current-password")).toBeFocused();
      const replacement = "Ee6-" + randomUUID();
      await reviewer.locator("#current-password").fill(initial);
      await reviewer.locator("#new-password").fill(replacement);
      await reviewer.locator("#confirm-password").fill(replacement);
      const changed = reviewer.waitForResponse(res => res.request().method() === "POST" && res.url().endsWith("/api/auth/change-password"));
      await change.getByRole("button", {name:"Change Password"}).click();
      expect((await changed).status()).toBe(200);
      await expect(change).toBeHidden();
      await expect(reviewer.getByRole("navigation", {name:"Main navigation"})).toBeVisible();
      await expect(reviewer.getByRole("group", {name:"Administration"})).toHaveCount(0);
      await reviewer.goto("/settings");
      const jobTitle = reviewer.getByLabel("Job title");
      await jobTitle.fill("Beta coordinator");
      const profile = reviewer.waitForResponse(res => res.request().method() === "PUT" && res.url().endsWith("/api/user/profile"));
      await reviewer.getByRole("button", {name:"Save Profile"}).click();
      expect((await profile).status()).toBe(200);
      await reviewer.reload();
      await expect(jobTitle).toHaveValue("Beta coordinator");
      await reviewer.getByRole("tab", {name:"Notifications"}).click();
      const switches = reviewer.getByRole("switch");
      await expect(switches.first()).toHaveAttribute("aria-checked","false");
      await switches.first().click();
      const saved = reviewer.waitForResponse(res => res.request().method() === "PUT" && res.url().endsWith("/api/user/notification-preferences"));
      await reviewer.getByRole("button",{name:"Save Preferences"}).click();
      expect((await saved).status()).toBe(200);
      await reviewer.goto("/settings?tab=notifications");
      await expect(switches.first()).toHaveAttribute("aria-checked","true");
      await expect(switches.nth(1)).toHaveAttribute("aria-checked","false");
      await reviewer.getByRole("button", { name: /Synthetic Tester/ }).click();
      const revoked = reviewer.waitForResponse(res => res.request().method() === "POST" && res.url().endsWith("/api/auth/logout"));
      await reviewer.getByRole("menuitem", { name: "Logout" }).click();
      expect((await revoked).ok()).toBe(true);
      await expect(reviewer).toHaveURL(/\/login$/);
      await reviewer.reload();
      await expect(reviewer.getByRole("button", { name: /sign in/i })).toBeVisible();
    } finally {
      await reviewer.close();
    }
  });
});
