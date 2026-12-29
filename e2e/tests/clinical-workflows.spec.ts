import { expect, test } from "@playwright/test";

test.describe("Synthetic case search and genomic analysis", () => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Requires synthetic patients");

  test("Ctrl+K searches the roster and opens the selected profile with Enter", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /dashboard/i })).toBeVisible();
    await page.keyboard.press("Control+k");
    const picker = page.getByRole("dialog", { name: "Command palette" });
    const input = picker.getByRole("textbox");
    await expect(input).toBeFocused();
    const results = page.waitForResponse(res => new URL(res.url()).pathname === "/api/search");
    await input.fill("DEMO-");
    const response = await results;
    expect(response.status()).toBe(200);
    const { data } = await response.json();
    expect(data.results[0].type).toBe("patient");
    await expect(picker.getByRole("option").first()).toContainText(data.results[0].title);
    await input.press("Enter");
    await expect(picker).toBeHidden();
    await expect(page).toHaveURL(new URL(data.results[0].url, page.url()).href);
    await expect(page.locator("main")).toContainText(/timeline/i);
  });

  test("keyboard navigation loads all three aggregate views from the API", async ({ page }) => {
    const analysis = (name: string) => page.waitForResponse(
      res => new URL(res.url()).pathname === "/api/genomics/analysis/" + name
    );
    const initial = analysis("survival");
    await page.goto("/genomics/analysis");
    const survival = await initial;
    expect(survival.status()).toBe(200);
    expect((await survival.json()).data.gene).toBe("TP53");
    const tabs = page.getByRole("tablist", {name:"Genomic analysis views"});
    const first = tabs.getByRole("tab", { name: "Mutation-Survival" });
    await expect(first).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText(/no matching record/i);
    await first.focus();
    for (const [path, tab] of [
      ["treatment-matrix", "Treatment-Variant Matrix"],
      ["characterization", "Genomic Characterization"],
    ]) {
      const completed = analysis(path);
      await page.keyboard.press("ArrowRight");
      const selected = tabs.getByRole("tab", {name: tab});
      await expect(selected).toBeFocused();
      await expect(selected).toHaveAttribute("aria-selected", "true");
      const response = await completed;
      expect(response.status()).toBe(200);
      expect((await response.json()).data).toBeDefined();
      await expect(page.getByRole("tabpanel")).toBeVisible();
    }
    await page.keyboard.press("Home");
    await expect(first).toBeFocused();
    await expect(page.getByText("Wild-type", {exact: true})).toHaveCount(0);
  });

  test("tumor board uses a selected synthetic patient and renders the evidence panel", async ({ page }) => {
    await page.goto("/genomics/tumor-board");
    const patient = page.getByRole("combobox");
    await patient.fill("DEMO-");
    await expect(page.getByRole("option").first()).toBeVisible();
    const loaded = page.waitForResponse(res => /\/api\/genomics\/tumor-board\/\d+$/.test(new URL(res.url()).pathname));
    await patient.press("Enter");
    expect((await loaded).status()).toBe(200);
    await expect(page.getByRole("heading", {name:"Evidence Summary"})).toBeVisible();
  });
});
