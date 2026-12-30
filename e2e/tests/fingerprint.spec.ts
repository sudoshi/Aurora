import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openRecordView } from "./helpers";

test("encode two synthetic profiles and compare only structured data", async ({ page, baseURL }) => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Requires generated patient records");
  test.setTimeout(60_000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name));
  for (const id of [2, 1]) {
    await page.goto("/profiles/" + id);
    await openRecordView(page, "Similar patients");
    const button = page.getByRole("button", { name: /^(Re-)?encode$/i });
    await expect(button).toBeEnabled();
    const encoded = page.waitForResponse(r =>
      r.request().method() === "POST" && r.url().endsWith("/api/fingerprint/patients/" + id + "/encode")
    );
    await button.click();
    const response = await encoded;
    expect(response.status()).toBe(200);
    const { data } = await response.json();
    expect(data).toMatchObject({ has_fingerprint: true, encoder_version: "structured-v3", patient_id: id });
    expect(data.dimension_count).toBeGreaterThan(0);
    await expect(page.getByTestId("fingerprint-encoder-version")).toContainText("structured-v3");
    await expect(page.getByRole("button", { name: "Re-encode" })).toBeEnabled();
  }

  const comparison = page.getByRole("link").and(page.locator('a[href="/profiles/2"]')).last();
  await expect(comparison).toBeVisible();
  await expect(page.getByText(/do not represent clinical equivalence, prognosis, or treatment guidance/i)).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expect(comparison).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect.soft(violations.map(v => [v.id, v.nodes.map(n => n.target)]), width + "px results").toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await comparison.click();
  await expect(page).toHaveURL(/\/profiles\/2$/);
  expect(errors).toEqual([]);
});
