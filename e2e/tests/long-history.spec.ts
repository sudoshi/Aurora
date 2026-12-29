import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("show partial lab history, export the complete record and load the final page", async ({ page, baseURL }) => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Requires the local paginated fixture");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const id = process.env.AURORA_E2E_HISTORY_ID;
  expect(id).toMatch(/^\d+$/);
  const profile = page.waitForResponse(res => res.url().includes(`/api/patients/${id}/profile?`));
  await page.goto(`/profiles/${id}`);
  const response = await profile;
  const params = new URL(response.url()).searchParams;
  expect(params.get("event_limit")).toBe("300");
  expect(params.get("records_only")).toBe("1");
  const result = (await response.json()).data;
  expect(result.measurements).toHaveLength(300);
  expect(result.event_pages.measurement).toMatchObject({ total: 327, has_more: true });

  await page.getByRole("button", { name: /^List\b/ }).click();
  await expect(page.getByText(/showing newest 300 of 327/i)).toBeVisible();
  const csv = page.waitForResponse(res => res.url().includes(`/api/patients/${id}/events.csv`));
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const exported = await csv;
  expect(exported.status()).toBe(200);
  expect(exported.headers()["content-type"]).toContain("text/csv");
  const download = await saved;
  const lines = (await readFile(await download.path(), "utf8")).trim().split(/\r?\n/);
  expect(lines).toHaveLength(328);
  expect(lines[1]).toContain(",327,demo");
  expect(lines.at(-1)).toContain(",1,demo");

  await page.getByRole("button", { name: /^Labs\b/ }).click();
  await expect(page.getByText(/partial history loaded for labs/i)).toBeVisible();
  const older = page.waitForResponse(res => res.url().includes(`/api/patients/${id}/events?`));
  await page.getByRole("button", { name: /Load older/ }).click();
  const next = await older;
  expect(new URL(next.url()).searchParams.get("domain")).toBe("measurement");
  expect(new URL(next.url()).searchParams.get("cursor")).toBeTruthy();
  const tail = await next.json();
  expect(tail.data).toHaveLength(27);
  expect(tail.meta).toMatchObject({ has_more: false, total: 327 });
  await expect(page.getByText(/partial history loaded/i)).toHaveCount(0);
  await page.getByRole("button", { name: /^List\b/ }).click();
  await expect(page.getByText(/partial history loaded/i)).toHaveCount(0);
});
