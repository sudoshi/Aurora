import { test, expect, type Page } from "@playwright/test";
import { fixturePassword } from "./helpers";

function report(metric: string, samples: number[]) {
  const values = [...samples].sort((a, b) => a - b);
  const percentile = (p: number) => Math.round(values[Math.ceil(values.length * p) - 1]!);
  console.log("Aurora baseline " + JSON.stringify({
    metric, count: values.length, median_ms: percentile(0.5), p95_ms: percentile(0.95), max_ms: percentile(1),
  }));
}

function measureFrame(page: Page, observations: number[], pending: Map<string, number>, subscriptions: Set<Page>) {
  const delivered = new Set<string>();
  page.on("websocket", socket => socket.on("framereceived", ({payload}) => {
    try {
      const {event, data, channel} = JSON.parse(String(payload));
      if (event === "pusher_internal:subscription_succeeded" && channel?.startsWith("private-commons.channel.")) {
        subscriptions.add(page);
      }
      if (event !== "App\\Events\\Commons\\MessageSent") return;
      const message = (typeof data === "string" ? JSON.parse(data) : data).message?.body;
      const start = pending.get(message);
      if (start !== undefined && !delivered.has(message)) {
        observations.push(performance.now() - start);
        delivered.add(message);
      }
    } catch { /* Unrelated frames are not delivery measurements. */ }
  }));
}

// This creates a few ordinary messages on the isolated test fixture. Never aim
// this run at an external URL or use timing on a shared runner as a CI threshold.
if (process.env.AURORA_BETA_BASELINE === "1") {
  test("five concurrent browsers exercise imaging and live delivery", async ({ page: sender, browser, baseURL }) => {
    test.setTimeout(120_000);
    if (process.env.AURORA_SYNTHETIC_BETA !== "true" || !baseURL || new URL(baseURL).hostname !== "127.0.0.1") {
      throw new Error("A dedicated loopback fixture is required.");
    }
    const reader = await browser.newContext({baseURL, storageState:{cookies:[],origins:[]}});
    const calls: number[] = [], received: number[] = [], visible: number[] = [];
    const pending = new Map<string, number>();
    const subscriptions = new Set<Page>();
    try {
      const first = await reader.newPage();
      await first.goto("/login");
      await expect(first.getByText(/Synthetic beta.*No real patient data/i)).toBeVisible();
      await first.getByLabel(/email/i).fill("reviewer@aurora.example");
      await first.getByLabel(/password/i).fill(fixturePassword("reviewer"));
      await first.getByRole("button", { name: /^sign in$/i }).click();
      await expect(first.getByRole("heading", {name:"Today", exact:true})).toBeVisible();
      const readers = [first, ...await Promise.all([1,2,3].map(() => reader.newPage()))];
      const clients = [sender, ...readers];
      // Track only transport outcomes, never request headers, channel payloads
      // or identity details. Each full navigation creates a fresh socket.
      const presence = clients.map((client) => {
        const state = { joined: 0, left: 0, authorized: 0, refused: 0, ready: 0 };
        client.on("response", response => {
          if (new URL(response.url()).pathname !== "/broadcasting/auth") return;
          if (response.ok()) state.authorized++;
          else state.refused++;
        });
        client.on("websocket", socket => {
          socket.on("framesent", ({payload}) => {
            try {
              const {event, data} = JSON.parse(String(payload));
              if (data?.channel !== "presence-commons.online") return;
              if (event === "pusher:subscribe") state.joined++;
              if (event === "pusher:unsubscribe") state.left++;
            } catch { /* Ignore non-protocol frames. */ }
          });
          socket.on("framereceived", ({payload}) => {
            try {
              const {event, channel} = JSON.parse(String(payload));
              if (channel === "presence-commons.online" && event === "pusher_internal:subscription_succeeded") state.ready++;
            } catch { /* Ignore non-protocol frames. */ }
          });
        });
        return state;
      });
      await Promise.all(clients.map(async (page) => {
        if (page !== sender) measureFrame(page,received,pending,subscriptions);
        await page.goto("/imaging");
        await expect(page.getByRole("table").getByRole("link").first()).toBeVisible();
      }));
      for (let i=0; i<6; i++) {
        await Promise.all(clients.map(async page => {
          const next = i % 2 === 1;
          const result = page.waitForResponse(r => {
            const url = new URL(r.url());
            return url.pathname === "/api/imaging/studies" && (url.searchParams.get("page") || "1") === (next?"2":"1");
          }, {timeout:6000});
          const start = performance.now();
          // Page one is cached by React Query. Reload between pairs so each
          // measurement corresponds to a real server response.
          if (next) await page.getByRole("button", { name: "Next page" }).click();
          else await page.reload();
          const response = await result;
          await response.finished();
          expect(response.status()).toBe(200);
          const timing = response.request().timing();
          calls.push(timing.responseEnd >= 0 ? timing.responseEnd : performance.now() - start);
          await expect(page.getByText(next ? /Page 2 of/i : /Page 1 of/i)).toBeVisible();
        }));
      }
      report("imaging_http",calls);
      await Promise.all(clients.map(page => page.goto("/commons/general")));
      try {
        await Promise.all(readers.map(page => expect(page.getByTitle("Message Aurora Admin")).toBeVisible()));
        await expect(sender.getByTitle("Message Aurora Reviewer")).toBeVisible();
      } finally {
        console.log("Aurora presence " + JSON.stringify(presence));
      }
      await expect.poll(() => subscriptions.size).toBe(readers.length);
      await Promise.all(readers.map(page => expect(page.getByPlaceholder("Write a message...")).toBeVisible()));
      const input = sender.getByPlaceholder("Write a message...");
      for (let i=1; i<=5; i++) {
        const body = "Synthetic beta load check " + Date.now() + "-" + i;
        await input.fill(body);
        const start = performance.now();
        pending.set(body, start);
        const posted = sender.waitForResponse(r => r.request().method()==="POST" && r.url().endsWith("/channels/general/messages"));
        await input.press("Enter");
        expect((await posted).status()).toBe(201);
        await expect.poll(() => received.length, {timeout:6500}).toBe(i * readers.length);
        await Promise.all(readers.map(async page => {
          await expect(page.getByText(body, {exact:true})).toBeVisible({timeout:6500});
          visible.push(performance.now() - start);
        }));

      }
      report("reverb_fanout",received);
      report("rendered_message",visible);
      expect(calls).toHaveLength(30);
      expect(visible).toHaveLength(20);
      expect(received).toHaveLength(20);
    } finally {
      await reader.close();
    }
  });
}
