// One launch check for this approved, isolated site before tester handoff.
// Normal interactive sign-in. No saved browser state, screenshots or message posts.
// Logout clears all tokens of each of the two initial accounts. Run before assignment.
const { chromium, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const site = "https://aurora.acumenus.net";
let step = "verify local prerequisites";
const check = (condition) => {
  if (!condition) throw new Error("Unexpected result");
};

async function main() {
  const filename = path.join(os.homedir(), ".local/state/aurora-beta-hosted/runtime.env");
  const info = fs.lstatSync(filename);
  check(info.isFile() && info.uid === process.getuid() && (info.mode & 0o077) === 0);
  const settings = Object.fromEntries(fs.readFileSync(filename, "utf8").split("\n")
    .filter(line => /^BETA_(ADMIN_PASSWORD|REVIEWER_PASSWORD|URL|PORT)=/.test(line))
    .map(line => line.split("=")));
  check(settings.BETA_URL === site && settings.BETA_PORT === "8085");
  const browser = await chromium.launch();
  const errors = [];
  const clients = [];
  try {
    step = "confirm valid HTTPS and deployed public assets";
    const local = await fetch("http://127.0.0.1:8085/login", {redirect:"error"});
    const remote = await fetch(site + "/login", {redirect:"error"});
    check(remote.ok && local.ok && (await local.text()) === (await remote.text()));
    check(remote.headers.get("strict-transport-security")?.includes("max-age="));
    check(remote.headers.get("content-security-policy")?.includes("wss://aurora.acumenus.net"));
    check(remote.headers.get("x-robots-tag")?.includes("noindex"));
    const health = await fetch(site + "/api/health/ready", {redirect:"error"});
    check(health.ok && (await health.json()).status === "ready");
    for (const [name, email, key] of [
      ["Aurora Admin", "admin@acumenus.net", "BETA_ADMIN_PASSWORD"],
      ["Aurora Reviewer", "reviewer@aurora.example", "BETA_REVIEWER_PASSWORD"],
    ]) {
      const context = await browser.newContext({ baseURL: site, serviceWorkers: "block" });
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin === site) return route.continue();
        errors.push("external request");
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      const signals = new Set();
      const client = { name, page, signals, signedIn:false };
      clients.push(client);
      page.on("pageerror", () => errors.push("page error"));
      page.on("response", response => {
        if (response.status() >= 400 && new URL(response.url()).pathname.startsWith("/api/")) {
          errors.push("API response " + response.status());
        }
      });
      page.on("websocket", socket => {
        check(socket.url().startsWith("wss://aurora.acumenus.net/app/"));
        socket.on("framereceived", frame => {
          try {
            const { event, channel } = JSON.parse(frame.payload.toString());
            if (event === "pusher_internal:subscription_succeeded") {
              if (channel?.startsWith("private-commons.channel.")) signals.add("channel");
              if (channel?.startsWith("presence-")) signals.add("presence");
            } else if (event === "client-typing") signals.add("typing");
          } catch { /* ignore non-JSON protocol frames */ }
        });
      });
      step = "confirm assigned-only synthetic login";
      await page.goto("/login");
      await expect(page.getByText(/Synthetic beta.*No real patient data/i).first()).toBeVisible();
      await expect(page.getByRole("link", {name: /create account/i})).toHaveCount(0);
      check(new URL(page.url()).origin === site && settings[key]?.length >= 16);
      step = "verify " + name + " sign-in";
      await page.getByLabel(/email/i).fill(email);
      await page.getByLabel(/password/i).fill(settings[key]);
      await page.getByRole("button", {name:/^sign in$/i}).click();
      await expect(page.getByRole("heading", {name:/dashboard/i})).toBeVisible();
      client.signedIn = true;
      await expect(page.getByText(/Synthetic beta.*No real patient data/i).first()).toBeVisible();
      await expect(page.getByRole("button", {name: name + " account menu"})).toBeVisible();
      console.log(name + " reached the synthetic dashboard.");
      step = "verify " + name + " record view";
      await page.goto("/profiles/1");
      await expect(page.getByRole("button", {name: "Timeline", exact:true})).toBeVisible();
      step = "verify " + name + " private and presence channels";
      await page.goto("/commons/general");
      await expect(page.getByPlaceholder("Write a message...")).toBeVisible();
      await expect.poll(() => signals.has("presence") && signals.has("channel"), {timeout:15_000}).toBe(true);
    }
    step = "confirm both members and live typing over TLS";
    const [sender, reader] = clients;
    await expect(sender.page.getByTitle("Message Aurora Reviewer")).toBeVisible();
    await expect(reader.page.getByTitle("Message Aurora Admin")).toBeVisible();
    const composer = sender.page.getByPlaceholder("Write a message...");
    await composer.pressSequentially("Demo");
    await expect.poll(() => reader.signals.has("typing"), {timeout:6000}).toBe(true);
    await composer.fill("");
    console.log("Authenticated WSS, channel acknowledgement, presence and live typing passed.");
  } finally {
    const failed = [];
    for (const client of clients) {
      if (!client.signedIn) continue;
      const {page, name} = client;
      try {
        await page.getByRole("button", {name:name + " account menu"}).click();
        const done = page.waitForResponse(r => r.url() === site + "/api/auth/logout", {timeout:10000});
        await page.getByRole("menuitem", {name:/logout/i}).click();
        check((await done).ok());
        await expect(page).toHaveURL(site + "/login");
      } catch { failed.push(name); }
    }
    await browser.close();
    if (failed.length) {
      console.error("Could not confirm sign-out for " + failed.join(", "));
      process.exitCode = 1;
    }
  }
  step = "check browser and API results";
  if (errors.length) console.error("Browser checks:", [...new Set(errors)].join(", "));
  check(!errors.length);
  if (!process.exitCode) console.log("HTTPS beta launch checks and both sign-outs passed.");
}

main().catch(() => {
  // Playwright can include form values and request URLs in exception strings.
  console.error("Hosted check failed at " + step + ".");
  process.exitCode = 1;
});
