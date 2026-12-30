import { test, expect, type Page } from "@playwright/test";
import { fixturePassword } from "./helpers";

function watchDelivery(page: Page) {
  const frames: Array<{ event: string; body: string }> = [];
  page.on("websocket", (socket) => {
    socket.on("framereceived", ({ payload }) => {
      try {
        const { event, data } = JSON.parse(String(payload));
        if (event === "App\\Events\\Commons\\MessageSent" || event === "NotificationSent") {
          const parsed = typeof data === "string" ? JSON.parse(data) : data;
          frames.push({ event, body: parsed.message?.body ?? parsed.notification?.body });
        }
      } catch {
        // Ignore unrelated protocol frames.
      }
    });
  });
  return frames;
}

test("two users see presence, a new message, a reply and its notification over Reverb", async ({
  page: sender, browser, baseURL,
}) => {
  test.skip(process.env.E2E_REALTIME !== "1", "Requires the Reverb-enabled synthetic test stack.");
  const other = await browser.newContext({ baseURL, storageState: undefined });
  try {
    const reader = await other.newPage();
    const readerFrames = watchDelivery(reader);
    const senderFrames = watchDelivery(sender);
    await sender.goto("/commons/general");
    await reader.goto("/login");
    await reader.getByLabel(/email/i).fill("reviewer@aurora.example");
    await reader.getByLabel(/password/i).fill(fixturePassword("reviewer"));
    await reader.getByRole("button", { name: /^sign in$/i }).click();
    await expect(reader.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    await reader.goto("/commons/general");

    // Wait on membership and the actual channel data, never a fixed setup delay.
    await expect(sender.getByTitle("Message Aurora Reviewer")).toBeVisible();
    await expect(reader.getByTitle("Message Aurora Admin")).toBeVisible();
    const composer = sender.getByPlaceholder("Write a message...");
    await expect(reader.getByPlaceholder("Write a message...")).toBeVisible();
    const message = "Beta case handoff " + Date.now();
    await composer.fill(message);
    await composer.press("Enter");
    const received = reader.getByText(message, { exact: true });
    await expect(received).toBeVisible({ timeout: 6000 });
    expect(readerFrames.some((frame) => frame.body === message)).toBeTruthy();

    // Open the thread on the specific posted message, even in a nonempty channel.
    await received.hover();
    await reader.locator("article, li, .message").filter({ has: received }).getByRole("button", { name: "Reply in thread" }).last().click();
    const reply = "Review received " + Date.now();
    const input = reader.getByRole("textbox", { name: "Reply to thread" });
    await input.fill(reply);
    await input.press("Enter");
    await expect.poll(() => senderFrames.some((frame) =>
      frame.event === "NotificationSent" && frame.body === reply
    ), { timeout: 6000 }).toBeTruthy();
    await sender.getByRole("button", { name: /^Notifications/ }).first().click();
    await expect(sender.getByRole("dialog", { name: "Notifications" }).getByText(reply, { exact: true })).toBeVisible();
    await other.close();
    await expect(sender.getByTitle("Message Aurora Reviewer")).toBeHidden();
  } finally {
    await other.close();
  }
});
