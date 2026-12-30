// Browser checks for docker/ohif/tests/run.sh: viewer.mjs seed|connected|measurement|disconnected|pacs-down
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { deflateSync } from "node:zlib";

const { chromium } = createRequire("/tests-lib/")("playwright-core");
const { KNOWN, OTHER } = process.env;
const login = JSON.parse(process.env.LOGIN);
const PLAIN = "http://localhost";
const WITH_CSP = "http://localhost:8080";
const BETA_CSP_ONLY = "http://localhost:8081";
// Grey level of each quadrant, per slice: top left, top right, bottom left, bottom right.
const SLICES = [[30, 90, 150, 210], [210, 30, 90, 150], [150, 210, 30, 90]];
const SIZE = 256;

let failures = 0;
function check(name, passed, detail = "") {
  if (!passed) failures += 1;
  console.log(`${passed ? "ok   " : "FAIL "} ${name}${passed ? "" : `: ${JSON.stringify(detail).slice(0, 1500)}`}`);
}

// ── Synthetic DICOM ─────────────────────────────────────────────────────────

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function png(greys) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header[8] = 8; // 8-bit greyscale
  const rows = Buffer.alloc(SIZE * (SIZE + 1));
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      rows[y * (SIZE + 1) + x + 1] = greys[(y < SIZE / 2 ? 0 : 2) + (x < SIZE / 2 ? 0 : 1)];
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function seed() {
  for (const study of [KNOWN, OTHER]) {
    for (const [index, greys] of SLICES.entries()) {
      const reply = await fetch("http://orthanc:8042/tools/create-dicom", {
        method: "POST",
        headers: { Authorization: `Basic ${Buffer.from(process.env.FIXTURE_ARCHIVE_LOGIN).toString("base64")}` },
        body: JSON.stringify({
          Force: true,
          Content: `data:image/png;base64,${png(greys).toString("base64")}`,
          Tags: {
            PatientName: "SYNTHETIC^VIEWER", PatientID: `SYN-${study}`, Modality: "CT",
            StudyDate: "20260101", StudyTime: "120000", StudyDescription: "Synthetic quadrants",
            SeriesDescription: "Quadrants", SeriesNumber: "1", InstanceNumber: String(index + 1),
            SOPClassUID: "1.2.840.10008.5.1.4.1.1.2", StudyInstanceUID: study,
            SeriesInstanceUID: `${study}.1`, SOPInstanceUID: `${study}.1.${index + 1}`,
            FrameOfReferenceUID: `${study}.9`, ImageOrientationPatient: "1\\0\\0\\0\\1\\0",
            ImagePositionPatient: `0\\0\\${index * 5}`, PixelSpacing: "1\\1", SliceThickness: "5",
            WindowCenter: "128", WindowWidth: "256", RescaleSlope: "1", RescaleIntercept: "0",
          },
        }),
      });
      if (!reply.ok) throw new Error(`Orthanc refused slice ${index + 1}: ${reply.status} ${await reply.text()}`);
    }
  }
  check("two synthetic CT studies of three slices stored", true);
}

// ── Browser helpers ─────────────────────────────────────────────────────────

async function launch() {
  const root = "/ms-playwright";
  const build = readdirSync(root).find((name) => /^chromium-\d+$/.test(name));
  const folder = readdirSync(`${root}/${build}`).find((name) => name.startsWith("chrome-linux"));
  return chromium.launch({
    executablePath: `${root}/${build}/${folder}/chrome`,
    // Software WebGL: containers have no GPU.
    args: ["--headless=new", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
}

/** A fresh browser profile that records everything the page asks for and refuses. */
async function open(browser, origin, { signedIn = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const log = { requests: [], responses: [], violations: [], errors: [], messages: [] };
  await context.exposeBinding("recordViolation", (_source, violation) => log.violations.push(violation));
  await context.exposeBinding("recordMessage", (_source, message) => log.messages.push(message));
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => window.recordViolation(
      `${event.effectiveDirective} ${event.blockedURI} on ${new URL(event.documentURI).pathname} ${event.sample}`,
    ));
    if (window === window.top) {
      window.addEventListener("message", (event) => String(event.data?.type).startsWith("ohif:") && window.recordMessage(event.data));
    }
  });
  if (signedIn) {
    const reply = await context.request.get(`${origin}/api/auth/user`, {
      headers: { Authorization: `Bearer ${login.token}`, Accept: "application/json" },
    });
    const body = await reply.json();
    const state = { token: login.token, user: body.data?.user ?? body.data ?? body, isAuthenticated: true };
    await context.addInitScript(
      (value) => window.localStorage.setItem("aurora-auth", value),
      JSON.stringify({ state, version: 0 }),
    );
  }
  const page = await context.newPage();
  page.on("request", (request) => log.requests.push({ method: request.method(), url: request.url() }));
  page.on("response", (response) => log.responses.push({ status: response.status(), url: response.url() }));
  page.on("pageerror", (error) => log.errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && log.errors.push(message.text()));
  return { context, page, log };
}

const images = (entries) => entries.filter((entry) => new URL(entry.url).pathname.startsWith("/orthanc/"));
const statuses = (log) => [...new Set(images(log.responses).map((entry) => entry.status))].sort();

/** Grey level near the middle of each quadrant of the viewport, or null before it is drawn. */
async function quadrants(frame) {
  return frame.evaluate(() => {
    const canvas = document.querySelector("canvas.cornerstone-canvas") ?? document.querySelector("canvas");
    if (!canvas?.width || !canvas.height) return null;
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    const context = copy.getContext("2d");
    context.drawImage(canvas, 0, 0);
    const step = Math.min(canvas.width, canvas.height) * 0.2;
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => {
      const [red, green, blue] = context.getImageData(canvas.width / 2 + x * step, canvas.height / 2 + y * step, 1, 1).data;
      return red === green && green === blue ? red : [red, green, blue];
    });
  });
}

const matches = (seen, greys) => seen?.every((value, index) => Math.abs(value - greys[index]) <= 4) ?? false;

async function drawn(frame, greys, timeout = 60_000) {
  const end = Date.now() + timeout;
  let seen = null;
  while (Date.now() < end) {
    seen = await quadrants(frame).catch(() => null);
    if (matches(seen, greys)) break;
    await sleep(500);
  }
  return seen;
}

const viewerFrame = (page) => page.frames().find((frame) => new URL(frame.url(), PLAIN).pathname.startsWith("/ohif/"));

/** Wait for the refusal, then long enough for an image to be drawn if one had been served. */
async function refusedWith(page, log, status) {
  for (let attempt = 0; attempt < 60 && !statuses(log).includes(status); attempt += 1) await page.waitForTimeout(500);
  await page.waitForTimeout(5_000);
}

async function openStudyPage(page, origin) {
  await page.goto(`${origin}/imaging/studies/${login.study}`);
  await page.locator('iframe[title="OHIF DICOM Viewer"]').waitFor({ timeout: 30_000 });
  for (let attempt = 0; attempt < 60 && !viewerFrame(page); attempt += 1) await page.waitForTimeout(250);
  return viewerFrame(page);
}

// ── Scenarios ───────────────────────────────────────────────────────────────

async function connected(browser) {
  for (const [label, origin] of [["with CSP", WITH_CSP], ["template CSP", PLAIN]]) {
    const { context, page, log } = await open(browser, origin);
    const frame = await openStudyPage(page, origin);
    const first = await drawn(frame, SLICES[0]);
    check(`${label}: Aurora's study page draws the first slice`, matches(first, SLICES[0]), { first, log: { ...log, requests: [] } });
    await page.screenshot({ path: `/shots/connected-${label.replace(" ", "-")}.png` });

    const box = await page.locator('iframe[title="OHIF DICOM Viewer"]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 100);
    const second = await drawn(frame, SLICES[1], 15_000);
    check(`${label}: scrolling draws the second slice`, matches(second, SLICES[1]), second);

    // OHIF also searches by patient. The proxy never answers that, to prevent archive browsing.
    const reads = images(log.responses).filter(({ url }) => !new URL(url).searchParams.has("00100020"));
    check(`${label}: every request for this study succeeded`, reads.length > 0 && reads.every(({ status }) => status === 200), reads);
    check(`${label}: image requests are reads of this study only`,
      images(log.requests).every(({ method, url }) => method === "GET" && url.includes(KNOWN)), images(log.requests));
    // OHIF asks for Google Fonts and works without them. Nothing else may leave.
    const outside = log.requests.map(({ url }) => new URL(url)).filter(({ protocol, hostname }) => /^(http|ws)/.test(protocol) && hostname !== "localhost");
    check(`${label}: only Google Fonts is requested from outside`,
      outside.every(({ hostname }) => hostname === "fonts.googleapis.com"), outside);
    {
      check(`${label}: the policy blocks Google Fonts and nothing else`,
        log.violations.length >= outside.length && log.violations.every((text) => text.includes("https://fonts.googleapis.com/")),
        [...new Set(log.violations)]);
    }
    check(`${label}: the studies panel lists the series`,
      await frame.getByText("Synthetic quadrants").first().isVisible(), await frame.locator("body").innerText());
    const cookie = (await context.cookies(`${origin}/orthanc/`)).find(({ name }) => name === "aurora_imaging");
    check(`${label}: the viewer cookie is HttpOnly, SameSite=Strict and limited to /orthanc/`,
      cookie?.httpOnly && cookie.sameSite === "Strict" && cookie.path === "/orthanc/", { ...cookie, value: "hidden" });

    await page.goto(`${origin}/ohif/viewer?StudyInstanceUIDs=${OTHER}`);
    await refusedWith(page, log, 403);
    const leaked = await quadrants(page.mainFrame());
    check(`${label}: a study not registered in Aurora is refused`,
      statuses(log).includes(403) && !SLICES.some((greys) => matches(leaked, greys)), { leaked, seen: statuses(log) });
    await context.close();
  }

  const { context, page, log } = await open(browser, WITH_CSP, { signedIn: false });
  await page.goto(`${WITH_CSP}/ohif/viewer?StudyInstanceUIDs=${KNOWN}`);
  await refusedWith(page, log, 401);
  const anonymous = await quadrants(page.mainFrame());
  check("without a session: no image is served",
    statuses(log).join() === "401" && !SLICES.some((greys) => matches(anonymous, greys)), { anonymous, seen: statuses(log) });
  await context.close();

  const strict = await open(browser, BETA_CSP_ONLY);
  await strict.page.goto(`${BETA_CSP_ONLY}/imaging/studies/${login.study}`);
  await strict.page.locator('iframe[title="OHIF DICOM Viewer"]').waitFor({ timeout: 30_000 });
  await strict.page.waitForTimeout(8_000);
  check("the beta policy without the /ohif/ exception blocks the viewer",
    images(strict.log.requests).length === 0, strict.log.requests.slice(-5));
  await strict.context.close();
}

/** Draw a length in OHIF and save it in Aurora. The saved number must be the one OHIF shows. */
async function measurement(browser) {
  const { context, page, log } = await open(browser, WITH_CSP);
  const frame = await openStudyPage(page, WITH_CSP);
  await drawn(frame, SLICES[0]);
  for (let attempt = 0; attempt < 40 && log.messages.length === 0; attempt += 1) await page.waitForTimeout(500);
  check("measurement: the bridge reaches Aurora", log.messages.some(({ type }) => type === "ohif:bridge:ready"), log.messages);

  await frame.evaluate(() => window.commandsManager.runCommand("setToolActiveToolbar", {
    toolName: "Length", itemId: "Length", toolGroupIds: ["default"],
  }));
  const box = await frame.locator("canvas").first().boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2 - 60];
  await page.mouse.move(x - 100, y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.move(x + 100, y, { steps: 5 });
  await page.mouse.up();
  await frame.getByText("Yes", { exact: true }).first().click(); // "Track measurements for this series?"
  await page.waitForTimeout(2_000);
  const shown = await frame.evaluate(() => window.services.measurementService.getMeasurements()[0]?.displayText?.primary?.[0]);
  const expected = Number.parseFloat(shown);
  check("measurement: OHIF shows a length in mm", /^[\d.]+ mm$/.test(shown) && expected > 0, shown);
  await page.screenshot({ path: "/shots/measurement.png" });

  const save = page.getByRole("button", { name: /^Save \d+ measurement/ });
  if (await save.count()) {
    const [request] = await Promise.all([
      page.waitForRequest((sent) => sent.method() === "POST" && sent.url().includes("/measurements")), save.click(),
    ]);
    const saved = request.postDataJSON();
    check("measurement: Aurora saves the length that OHIF shows",
      Math.abs(saved.value_as_number - expected) <= 0.1 && saved.unit === "mm", { shown, saved });
    check("measurement: Aurora accepts it", (await request.response())?.ok(), (await request.response())?.status());
  } else {
    check("measurement: Aurora offers to save it", false, log.messages);
  }
  await context.close();
}

async function disconnected(browser) {
  const { context, page, log } = await open(browser, WITH_CSP);
  await page.goto(`${WITH_CSP}/imaging/studies/${login.study}`);
  const notice = page.getByText("Imaging viewer is not connected");
  await notice.waitFor({ timeout: 30_000 }).catch(() => {});
  check("disconnected: the study page says so", await notice.isVisible(), log.errors);
  check("disconnected: no viewer is loaded", await page.locator("iframe").count() === 0);
  check("disconnected: no image is requested", images(log.requests).length === 0, images(log.requests));
  await page.getByRole("tab", { name: "Metadata", exact: true }).click();
  const uid = page.getByText(KNOWN, { exact: true });
  await uid.waitFor({ timeout: 10_000 }).catch(() => {});
  check("disconnected: study metadata still works", await uid.isVisible());
  await page.screenshot({ path: "/shots/disconnected.png" });
  await context.close();
}

async function pacsDown(browser) {
  const { context, page, log } = await open(browser, WITH_CSP);
  const frame = await openStudyPage(page, WITH_CSP);
  const started = Date.now();
  while (Date.now() - started < 90_000 && images(log.responses).length === 0) await page.waitForTimeout(500);
  const waited = Math.round((Date.now() - started) / 1000);
  await page.waitForTimeout(5_000);
  const seen = await quadrants(frame).catch(() => null);
  check("PACS down: no image is drawn", !SLICES.some((greys) => matches(seen, greys)), seen);
  check("PACS down: the proxy reports a gateway error", statuses(log).every((s) => s >= 502) && images(log.responses).length > 0, statuses(log));
  console.log("      gateway response after " + waited + " s");
  await page.screenshot({ path: "/shots/pacs-down.png" });
  await context.close();
}

const scenario = process.argv[2];
if (scenario === "seed") {
  await seed();
} else {
  const browser = await launch();
  await { connected, measurement, disconnected, "pacs-down": pacsDown }[scenario](browser);
  await browser.close();
}
process.exit(failures ? 1 : 0);
