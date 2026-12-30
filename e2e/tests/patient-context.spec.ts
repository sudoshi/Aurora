import { expect, test } from "@playwright/test";
import { checkAccessibility, checkDesktopFrame } from "./interfaceChecks";

test.describe("Patient context during desktop review", () => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Uses the isolated synthetic fixture");
  test.use({ viewport: { width: 960, height: 540 }, contextOptions: { reducedMotion: "reduce" } });
  test.beforeEach(({ baseURL }) => {
    expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
    test.setTimeout(75_000);
  });

  test("patient changes on a new test case require a selection and a separate review", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("aurora-theme", "day"));
    await page.goto("/cases?new=1");
    const create = page.getByRole("dialog", { name: /New case/i });
    const title = "Synthetic link review " + Date.now();
    await create.getByLabel("Title").fill(title);
    const picker = create.getByRole("combobox", { name: /Patient/ });
    await picker.fill("DEMO-ON-001");
    await expect(create.getByRole("option", { name: /MRN DEMO-ON-001/ })).toBeVisible();
    await picker.press("Enter");
    await create.getByRole("button", { name: /Create case/i }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const identity = page.locator("main .patient-mrn");
    await expect(identity).toHaveText("MRN DEMO-ON-001");
    const caseId = new URL(page.url()).pathname.split("/").pop();
    expect(caseId).toMatch(/^\d+$/);
    let saves = 0;
    page.on("request", request => {
      if (request.method() === "PUT" && request.url().endsWith("/api/cases/" + caseId)) saves++;
    });

    const edit = page.getByRole("dialog", { name: "Edit case" });
    await page.getByRole("button", { name: "Edit case" }).click();
    await edit.getByRole("button", { name: "Clear patient", exact: true }).click();
    const search = edit.getByRole("combobox", { name: /Patient/ });
    await expect(search).toBeFocused();
    await search.fill("D");
    await search.press("Enter");
    const review = edit.getByRole("button", { name: "Review patient change" });
    await expect(review).toBeDisabled();
    await expect(search).toHaveAccessibleDescription(/Choose a matching patient/);
    await search.fill("DEMO-ON-002");
    await expect(edit.getByRole("option", { name: /MRN DEMO-ON-002/ })).toBeVisible();
    await search.press("Enter");
    await expect(edit.getByRole("status")).toBeFocused();
    await review.click();

    const change = page.getByRole("dialog", { name: "Change the linked patient?" });
    const confirm = change.getByRole("button", { name: "Save and link patient" });
    await expect(confirm).toHaveAccessibleDescription(/MRN DEMO-ON-001.*MRN DEMO-ON-002.*stay with the case/);
    await expect(change.getByText(/MRN DEMO-ON-001/)).toBeInViewport({ ratio: 1 });
    await expect(change.getByText(/MRN DEMO-ON-002/)).toBeInViewport({ ratio: 1 });
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(review).toBeFocused();
    await expect(edit.getByRole("status")).toContainText("MRN DEMO-ON-002");
    await expect(identity).toHaveText("MRN DEMO-ON-001");
    expect(saves).toBe(0);

    await review.press("Enter");
    await confirm.click();
    await expect(edit).toBeHidden();
    await expect(identity).toHaveText("MRN DEMO-ON-002");
    expect(saves).toBe(1);
    await page.reload();
    await expect(identity).toHaveText("MRN DEMO-ON-002");
  });

  test("assessment and import keep the destination with the action and cancel without writing", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("aurora-theme", "night"));
    let writes = 0;
    page.on("request", request => {
      if (["PUT", "POST"].includes(request.method()) && /\/(assess|import-phenopacket)$/.test(request.url())) writes++;
    });
    await page.goto("/profiles/1?view=similar");
    const identity = await page.locator(".patient-mrn").first().innerText();
    const assess = page.getByRole("button", { name: /^(Assess outcome|Revise)$/ });
    await assess.click();
    const assessment = page.getByRole("dialog", { name: "Assess the outcome" });
    await expect(assessment.locator(".dialog-patient")).toContainText(identity);
    await expect(assessment.locator(".dialog-patient")).toBeInViewport({ ratio: 1 });
    await expect(assessment.getByRole("button", { name: "Save assessment" })).toHaveAccessibleDescription(/MRN /);
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(assess).toBeFocused();

    await page.goto("/odysseys/1");
    const patient = page.locator("main .page-subtitle a");
    await expect(patient).toContainText("MRN ");
    const open = page.getByRole("button", { name: "Import Phenopacket" });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Import Phenopacket" });
    await expect(dialog.locator(".dialog-patient")).toContainText(await patient.innerText());
    await expect(dialog.locator(".dialog-patient")).toBeInViewport({ ratio: 1 });
    const submit = dialog.getByRole("button", { name: "Import", exact: true });
    await expect(submit).toHaveAccessibleDescription(/MRN .*Odyssey 1/);
    await expect(submit).toBeDisabled();
    const json = JSON.stringify({ phenotypicFeatures: [{ type: { id: "HP:0001250" } }] });
    await dialog.getByLabel("Choose a file").setInputFiles({
      name: "synthetic.json", mimeType: "application/json", buffer: Buffer.from(json),
    });
    await expect(dialog.getByLabel("Phenopacket JSON")).toHaveValue(json);
    await expect(submit).toBeEnabled();
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
    expect(writes).toBe(0);
  });

  test("case documents and invitations identify the receiving case and cancel without writes", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("aurora-theme", "day"));
    let writes = 0;
    page.on("request", request => {
      if (request.method() === "POST" && /\/api\/cases\/1\/(documents|team)$/.test(request.url())) writes++;
    });
    await page.goto("/cases/1?tab=documents");
    const identity = await page.locator(".patient-mrn").first().innerText();
    const upload = page.getByRole("button", { name: "Upload document" });
    await upload.click();
    const dialog = page.getByRole("dialog", { name: "Upload document" });
    const submit = dialog.getByRole("button", { name: "Upload", exact: true });
    await expect(submit).toBeDisabled();
    await dialog.getByLabel("File", { exact: true }).setInputFiles({
      name: "synthetic-case-report.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic document"),
    });
    await expect(submit).toBeEnabled();
    await expect(submit).toHaveAccessibleDescription(/MRN .*Case 1.*synthetic-case-report.txt/);
    await expect(dialog.locator(".dialog-patient")).toContainText(identity);
    await expect(dialog.locator(".dialog-patient")).toBeInViewport({ ratio: 1 });
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(upload).toBeFocused();

    await page.goto("/cases/1?tab=team");
    const add = page.getByRole("button", { name: "Add member" });
    await add.click();
    const invite = page.getByRole("dialog", { name: "Add team member" });
    await expect(invite.locator(".dialog-patient")).toContainText(identity);
    await expect(invite.locator(".dialog-patient")).toBeInViewport({ ratio: 1 });
    await expect(invite.getByRole("button", { name: "Add member" })).toHaveAccessibleDescription(/MRN .*Case 1/);
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(add).toBeFocused();
    expect(writes).toBe(0);
  });
});
