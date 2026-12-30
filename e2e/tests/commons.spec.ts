import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fixturePassword, navigateTo } from "./helpers";

test.describe("Commons chat", () => {
  test("the channel list opens a real composer and channel switching resets the view", async ({ page }) => {
    await page.goto("/");
    await navigateTo(page, "Commons");
    await expect(page.getByRole("heading", { name: "Commons" })).toBeVisible();
    await expect(page.getByPlaceholder("Write a message...")).toBeVisible();
    await page.getByRole("button", { name: "Knowledge Base" }).click();
    await page.getByRole("button", { name: /^#\s*tumor-board(\s*\d+\+? unread)?$/i }).click();
    await expect(page).toHaveURL(/\/commons\/tumor-board/);
    await expect(page.getByPlaceholder("Write a message...")).toBeVisible();
  });

  test("a sent message is persisted in the selected channel after reload", async ({ page }) => {
    await page.goto("/commons/general");
    const message = 'Demo handoff ' + Date.now();
    await page.getByPlaceholder("Write a message...").fill(message);
    const saved = page.waitForResponse((r) =>
      r.request().method() === "POST" && r.url().endsWith("/api/commons/channels/general/messages")
    );
    await page.getByRole("button", { name: "Send", exact: true }).click();
    expect((await saved).status()).toBe(201);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText(message, { exact: true })).toBeVisible();
  });
});

test("the receiving browser gets the attachment after the message and can download its exact bytes", async ({
  page, browser, baseURL,
}) => {
  test.skip(process.env.E2E_REALTIME !== "1", "Uses the disposable Reverb fixture");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const reviewer = await browser.newPage({ baseURL, storageState: { cookies: [], origins: [] } });
  const stamp = Date.now();
  const text = "Review this example file " + stamp;
  const name = "synthetic-review-" + stamp + ".txt";
  const content = "Fictional case handoff " + stamp + "\n";
  const updates: string[] = [];
  try {
    reviewer.on("websocket", socket => socket.on("framereceived", ({ payload }) => {
      try {
        const { event, data } = JSON.parse(String(payload));
        if (event !== "App\\Events\\Commons\\MessageUpdated") return;
        const item = typeof data === "string" ? JSON.parse(data) : data;
        for (const file of item.message?.attachments ?? []) updates.push(file.original_name);
      } catch { /* Ignore non-JSON protocol frames. */ }
    }));
    await reviewer.goto("/login");
    await reviewer.getByLabel(/email/i).fill("reviewer@aurora.example");
    await reviewer.getByLabel(/password/i).fill(fixturePassword("reviewer"));
    await reviewer.getByRole("button", { name: /^sign in$/i }).click();
    await expect(reviewer.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    await Promise.all([page.goto("/commons/general"), reviewer.goto("/commons/general")]);
    await expect(reviewer.getByTitle("Message Aurora Admin")).toBeVisible();
    await expect(page.getByTitle("Message Aurora Reviewer")).toBeVisible();
    await page.getByLabel("Attach files", { exact: true }).setInputFiles({
      name, mimeType: "text/plain", buffer: Buffer.from(content),
    });
    await page.getByPlaceholder("Write a message...").fill(text);
    const upload = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/general/attachments"));
    await page.getByRole("button", { name: "Send", exact: true }).click();
    expect((await upload).status()).toBe(201);
    await expect(reviewer.getByText(text, { exact: true })).toBeVisible();
    await expect.poll(() => updates, { timeout: 6000 }).toContain(name);
    const file = reviewer.getByRole("button").filter({ hasText: name });
    await expect(file).toBeVisible();
    const saved = reviewer.waitForEvent("download");
    await file.click();
    const download = await saved;
    expect(download.suggestedFilename()).toBe(name);
    expect(await readFile(await download.path(), "utf8")).toBe(content);
    await reviewer.reload();
    await expect(file).toHaveCount(1);
  } finally {
    await reviewer.close();
  }
});

test("retry a failed file upload without duplicating its message", async ({page, baseURL}) => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Uses the synthetic fixture");
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  const stamp = Date.now();
  const name = "retry-" + stamp + ".txt";
  const text = "Retry an example attachment " + stamp;
  let submitted = 0;
  page.on("request", req => {
    if (req.method() === "POST" && req.url().endsWith("/general/messages")) submitted++;
  });
  await page.route("**/general/attachments", route => route.fulfill({
    status: 503, json: { message: "Example file store unavailable" },
  }), { times: 1 });
  await page.goto("/commons/general");
  await page.getByLabel("Attach files", { exact: true }).setInputFiles({
    name, mimeType: "text/plain", buffer: Buffer.from("Fictional case file\n"),
  });
  await page.getByPlaceholder("Write a message...").fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const retry = page.getByRole("button", { name: "Retry upload " + name });
  await expect(retry).toBeVisible();
  await expect(page.getByText(text, { exact:true })).toHaveCount(1);
  const upload = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/general/attachments"));
  await retry.click();
  expect((await upload).status()).toBe(201);
  await expect(retry).toBeHidden();
  await page.reload();
  await expect(page.getByText(text, { exact:true })).toHaveCount(1);
  await expect(page.getByRole("button").filter({ hasText: name })).toHaveCount(1);
  expect(submitted).toBe(1);
});
