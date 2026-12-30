import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

test.describe("Rare-disease diagnostic odyssey", () => {
  test("worklist loads and the New Odyssey dialog opens", async ({ page }) => {
    await page.goto("/rare-disease");

    // Worklist heading
    await expect(
      page.getByRole("heading", { name: "Rare disease", exact: true })
    ).toBeVisible();

    // Open the create-odyssey dialog ("+ New Odyssey" button)
    await page.getByRole("button", { name: /new odyssey/i }).click();

    // Dialog renders with role="dialog" and the "New Diagnostic Odyssey" title
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("heading", { name: "New diagnostic odyssey" })).toBeVisible();
  });
});

test("capture observed and absent example terms offline and export a Phenopacket", async ({ page, baseURL }) => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Requires the synthetic HPO catalog");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const title = "Example phenotype review " + Date.now();
  await page.goto("/rare-disease");
  await page.getByRole("button", { name: /new odyssey/i }).click();
  const create = page.getByRole("dialog");
  await create.getByLabel("Patient").fill("SYN-PAGE-001");
  await create.getByRole("option").first().click();
  await create.getByLabel("Title").fill(title);
  await create.getByRole("button", { name: "Create odyssey" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Phenotyping", exact: true }).click();
  await expect(page.locator('[aria-current="step"]')).toHaveText("Phenotyping");
  const search = page.getByRole("combobox", { name: "HPO term" });
  for (const [query, label, excluded] of [
    ["Seiz", "Seizure", false], ["HP:0001251", "Ataxia", true]
  ] as const) {
    await search.fill(query);
    await expect(page.getByRole("option", { name: new RegExp(label) })).toBeVisible();
    await search.press("ArrowDown");
    await search.press("Enter");
    if (excluded) await page.getByLabel("Looked for and not present").check();
    await page.getByRole("button", { name: "Add phenotype" }).click();
    await expect(page.getByRole("button", { name: "Remove " + label })).toBeVisible();
  }
  await page.reload();
  await expect(page.locator('[aria-current="step"]')).toHaveText("Phenotyping");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Phenopacket" }).click();
  const packet = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(packet.subject.id).toMatch(/^aurora-subject-\d+$/);
  expect(packet.metaData.resources).toContainEqual(expect.objectContaining({
    id: "hp", version: "hp/releases/2026-12-09",
  }));
  expect(packet.phenotypicFeatures).toHaveLength(2);
  expect(packet.phenotypicFeatures).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: {id: "HP:0001250", label: "Seizure"}, excluded: false }),
    expect.objectContaining({ type: {id: "HP:0001251", label: "Ataxia"}, excluded: true }),
  ]));
  expect(JSON.stringify(packet)).not.toContain("SYN-PAGE-001");
});
