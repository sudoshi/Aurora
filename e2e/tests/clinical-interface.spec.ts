import { expect, test } from "@playwright/test";
import { checkAccessibility, checkDesktopFrame } from "./interfaceChecks";

test.describe("Desktop clinical interface", () => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Requires the isolated beta");
  test.use({ viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: "reduce" } });
  test.beforeEach(({ baseURL }) => {
    expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
    test.setTimeout(75_000);
  });

  test("the command bar, rail and search keep keyboard focus and preferences", async ({ page }) => {
    await page.goto("/");
    const rail = page.getByRole("navigation", { name: "Main navigation" });
    await expect(rail).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
    const header = page.locator(".topbar");
    const toDay = header.getByRole("button", { name: "Switch to Day" });
    if (await toDay.isVisible()) await toDay.click();
    await rail.getByRole("button", { name: "Collapse navigation" }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
    await expect(rail.getByRole("button", { name: "Expand navigation" })).toBeVisible();
    await expect(rail.getByRole("link", { name: /^Decisions/ })).toBeVisible();
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    const search = header.getByRole("button", { name: /^Search/ });
    await search.focus();
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette.getByRole("combobox")).toBeFocused();
    await page.keyboard.press("Control+Shift+A");
    await expect(page.getByRole("dialog", { name: "Abby AI" })).toHaveCount(0);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(search).toBeFocused();
    const about = header.getByRole("button", { name: "About Abby" });
    await about.click();
    const body = page.getByRole("dialog", { name: "About Abby" }).locator(".modal-body");
    await expect(body).toBeVisible();
    if (await body.evaluate(e => e.scrollHeight > e.clientHeight + 1)) {
      await expect(body).toHaveAttribute("tabindex", "0");
      await body.focus();
      await page.keyboard.press("PageDown");
      await expect.poll(() => body.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
    }
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(about).toBeFocused();
    await header.getByRole("button", { name: "Switch to Night" }).click();
    await rail.getByRole("button", { name: "Expand navigation" }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await expect(rail.getByRole("button", { name: "Collapse navigation" })).toBeVisible();
  });

  test("a task opened over team activity retains the same patient and closes one layer at a time", async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto("/profiles/1?view=list");
    await expect(page).toHaveTitle("Patients · Record · Aurora");
    const bar = page.locator("main .patient-banner");
    await expect(bar).toHaveAttribute("data-pinned", "");
    const identity = await bar.locator(".patient-mrn").textContent();
    expect(identity).toBeTruthy();
    const main = page.locator("main");
    await expect(main.getByRole("region", { name: "Clinical records" })).toBeVisible();
    await main.evaluate(e => { e.scrollTop = e.scrollHeight; });
    expect(await main.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
    await expect(bar).toBeInViewport({ ratio: 1 });
    const trigger = page.getByRole("button", { name: "Team activity", exact: true });
    await trigger.click();
    const panel = page.getByRole("dialog", { name: "Team activity" });
    await expect(panel.locator(".patient-mrn")).toHaveText(identity!);
    await panel.getByRole("button", { name: /^Tasks/ }).click();
    const create = panel.getByRole("button", { name: "Create task" });
    await create.click();
    const editor = page.getByRole("dialog", { name: "Create task" });
    await expect(editor.locator(".patient-mrn")).toHaveText(identity!);
    await expect(panel).toHaveCount(0);
    await editor.getByLabel("Task", { exact: true }).fill("Synthetic task for focus verification");
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(create).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await checkDesktopFrame(page);
  });

  test("full workload totals remain legible as the workspace narrows", async ({ page }) => {
    await page.route("**/api/workspace/overview", async route => {
      const response = await route.fetch();
      const json = await response.json();
      Object.assign(json.data.counts, { patients: 180124, variants: 25000871, imaging_studies: 10482154 });
      await route.fulfill({ response, json });
    });
    await page.goto("/");
    const totals = page.getByRole("navigation", { name: "Workspace totals" });
    await expect(totals.getByRole("link", { name: /Variants/ })).toContainText("25,000,871");
    for (const width of [1280, 1440, 1920, 960]) {
      await page.setViewportSize({ width, height: width === 960 ? 540 : 900 });
      await checkDesktopFrame(page);
      const squeezed = await totals.getByRole("link").evaluateAll(items => items.filter(item => {
        const count = item.querySelector(".figure-value")!;
        const box = count.getBoundingClientRect();
        const icon = item.querySelector("svg")?.getBoundingClientRect();
        return box.height > parseFloat(getComputedStyle(count).lineHeight) + 1 ||
          item.scrollWidth > item.clientWidth + 1 ||
          (icon && box.right > icon.left && box.left < icon.right && box.top < icon.bottom && box.bottom > icon.top);
      }).length);
      expect(squeezed, `Workload figures at ${width}px`).toBe(0);
    }
  });

  test("dense timeline entries keep their own targets and keyboard equivalent", async ({ page }) => {
    await page.goto("/profiles/1?view=timeline");
    const marks = page.locator(".tl-target");
    await expect(marks.first()).toBeVisible();
    const gaps = await page.locator(".tl-track").evaluateAll(tracks => {
      const boxes = tracks.map(track => Array.from(track.querySelectorAll(".tl-target"), mark => mark.getBoundingClientRect()));
      const overlaps = boxes.flatMap(group => group.filter((a, i) => group.slice(i + 1).some(b =>
        Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top))));
      return { small: boxes.flat().filter(a => a.width < 24 || a.height < 24).length, overlaps: overlaps.length };
    });
    expect(gaps).toEqual({ small: 0, overlaps: 0 });
    await marks.first().focus();
    await page.keyboard.press("Enter");
    await expect(marks.first()).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("navigation", { name: "Record views" }).getByRole("button", { name: "Summary" }).click();
    const inspect = page.getByRole("slider", { name: "Inspect record period" }).first();
    await inspect.focus();
    await page.keyboard.press("Home");
    const start = await inspect.getAttribute("aria-valuetext");
    await page.keyboard.press("End");
    await expect(inspect).not.toHaveAttribute("aria-valuetext", start!);
    await page.keyboard.press("Escape");
    await expect(page.locator(".spectrum-tip")).toHaveCount(0);
    await page.getByRole("button", { name: "Show as table" }).first().click();
    await expect(page.locator(".spectrum-table").getByRole("columnheader", { name: "Period" })).toBeVisible();
  });

  for (const [theme, width, height] of [["day", 1536, 950], ["night", 960, 540]] as const) {
    test(`personal votes and board approval stay distinct in ${theme} at ${width}px`, async ({ page }) => {
      const writes: string[] = [];
      page.on("request", req => {
        if (new URL(req.url()).pathname.startsWith("/api/decisions/") && req.method() !== "GET") writes.push(req.method());
      });
      await page.setViewportSize({ width, height });
      await page.addInitScript(value => localStorage.setItem("aurora-theme", value), theme);
      await page.goto("/decisions?view=mine");
      const row = page.locator(".decision-list button.row").first();
      await row.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Decision", exact: true });
      await expect(dialog.getByRole("note", { name: "Synthetic beta environment notice" })).toBeInViewport();
      await expect(dialog.getByRole("group", { name: "Your vote" }).getByRole("button")).toHaveCount(3);
      const identity = await dialog.locator(".patient-mrn").textContent();
      expect(identity).toBeTruthy();
      const approve = dialog.getByRole("group", { name: "Board outcome" }).getByRole("button", { name: "Approve" });
      await checkDesktopFrame(page);
      await checkAccessibility(page);
      await approve.focus();
      await page.keyboard.press("Enter");
      const review = page.getByRole("dialog", { name: "Approve decision?" });
      await expect(review.locator(".patient-mrn")).toHaveText(identity!);
      await expect(review.getByRole("note", { name: "Synthetic beta environment notice" })).toBeInViewport();
      await expect(review.getByRole("button", { name: "Confirm approval" })).toBeInViewport();
      await expect(review.getByRole("button", { name: "Confirm approval" })).toHaveAccessibleDescription(/MRN .*closes voting and editing/);
      await checkDesktopFrame(page);
      await checkAccessibility(page);
      await page.keyboard.press("Escape");
      await expect(approve).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(row).toBeFocused();
      expect(writes).toEqual([]);
    });
  }

  test("inline proposals move focus to the right context and keep drafts with one case", async ({ page }) => {
    const writes: string[] = [];
    page.on("request", req => {
      if (new URL(req.url()).pathname.includes("decisions") && req.method() !== "GET") writes.push(req.method());
    });
    for (const path of ["/cases/1?tab=decisions", "/sessions/1"]) {
      await page.goto(path);
      const open = page.getByRole("button", { name: "Propose decision", exact: true });
      await open.focus();
      await page.keyboard.press("Enter");
      const form = page.getByRole("form", { name: "Propose a decision" });
      const recommendation = form.getByLabel("Recommendation", { exact: true });
      const inSession = path.startsWith("/sessions");
      const picker = page.getByRole("combobox", { name: "Case", exact: true });
      if (inSession) {
        await expect(picker).toBeFocused();
        if (await picker.inputValue() === "0") await picker.selectOption({ index: 1 });
      } else await expect(recommendation).toBeFocused();
      await recommendation.fill("Synthetic draft for review");
      if (inSession) {
        await expect(picker).toBeDisabled();
        await expect(picker).toHaveAccessibleDescription(/Cancel the draft/);
      }
      await checkDesktopFrame(page);
      await checkAccessibility(page);
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(open).toBeFocused();
    }
    expect(writes).toEqual([]);
  });

  test("overlapping treatments stay reachable without implying an unknown duration", async ({ page }) => {
    await page.route("**/api/imaging/patients/1/timeline", async route => {
      const response = await route.fetch();
      const json = await response.json();
      const date = json.data.summary.date_range.last;
      expect(date).toBeTruthy();
      const start = { drug_name: "Synthetic treatment", drug_concept_id: 0, drug_class: null, start_date: date, total_days: 0 };
      json.data.drug_exposures = [{ ...start, end_date: null }, { ...start, end_date: date }];
      json.data.summary.total_drugs = 2;
      await route.fulfill({ response, json });
    });
    await page.goto("/imaging?tab=timeline&patient=1");
    const course = page.getByRole("region", { name: "Studies and treatment" });
    const marks = course.getByRole("img", { name: /Synthetic treatment/ });
    await expect(marks).toHaveCount(2);
    const [first, second] = await marks.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
    expect(first.bottom).toBeLessThanOrEqual(second.top);
    expect(Math.min(first.width, first.height, second.width, second.height)).toBeGreaterThanOrEqual(24);
    await marks.first().focus();
    await expect(course.locator(".course-tip")).toContainText("end date unknown");
    await page.keyboard.press("Tab");
    await expect(marks.last()).toBeFocused();
    await expect(course.locator(".course-tip")).toContainText(" to ");
    await page.keyboard.press("Escape");
    await expect(course.locator(".course-tip")).toHaveCount(0);
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await course.getByRole("button", { name: "Show as table" }).click();
    const rows = course.getByRole("row").filter({ hasText: "Synthetic treatment" });
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("end date unknown");
  });

  test("linking studies shows every source and the selected destination before a change", async ({ page }) => {
    const writes: string[] = [];
    page.on("request", req => {
      if (new URL(req.url()).pathname.startsWith("/api/imaging/studies") && req.method() !== "GET") writes.push(req.method());
    });
    await page.addInitScript(() => localStorage.setItem("aurora-theme", "day"));
    await page.goto("/imaging");
    const studies = page.getByRole("region", { name: "Imaging studies" }).getByRole("checkbox");
    const ids: string[] = [];
    for (const study of [studies.nth(0), studies.nth(1)]) {
      await study.check();
      const label = await study.getAttribute("aria-label");
      expect(label).toMatch(/, study \d+$/);
      ids.push(label!.split(", study ").at(-1)!);
    }
    const open = page.getByRole("button", { name: "Link to patient (2)" });
    await open.focus();
    await page.keyboard.press("Enter");
    const review = page.getByRole("dialog", { name: "Link 2 studies to a patient" });
    const link = review.getByRole("button", { name: "Link", exact: true });
    await expect(link).toBeDisabled();
    await expect(review.getByRole("listitem")).toHaveCount(2);
    for (const id of ids) await expect(review.getByText(new RegExp(`^Study ${id} ·`))).toBeVisible();
    const patient = review.getByRole("combobox", { name: "Patient" });
    const destination = review.getByRole("region", { name: "Destination record" });
    for (const index of [1, 2]) {
      await patient.selectOption({ index });
      const identity = (await patient.locator("option:checked").innerText()).split(" · ").at(-1)!;
      expect(identity).toMatch(/^MRN .+/);
      await expect(destination).toContainText(identity);
    }
    await expect(link).toBeEnabled();
    await expect(review.getByRole("note", { name: "Synthetic beta environment notice" })).toBeInViewport();
    await page.setViewportSize({ width: 960, height: 540 });
    await patient.selectOption({ index: 1 });
    await expect(patient).toBeInViewport({ ratio: 1 });
    await expect(destination).toBeInViewport({ ratio: 1 });
    await expect(review.getByText(/all measurements move/)).toBeInViewport({ ratio: 1 });
    await expect(link).toBeInViewport({ ratio: 1 });
    await expect(link).toHaveAccessibleDescription(/MRN .*all measurements move/);
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await review.getByRole("button", { name: "Cancel" }).click();
    await expect(open).toBeFocused();
    expect(writes).toEqual([]);
  });

  test("a measurement shows the same patient and study next to Save at desktop zoom", async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 540 });
    await page.goto("/imaging/studies/1?tab=measurements");
    const patient = page.locator('main a[href^="/profiles/"]').filter({ hasText: /MRN / }).first();
    await expect(patient).toBeVisible();
    const open = page.getByRole("button", { name: "Add measurement" });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Add a measurement" });
    const identity = dialog.locator(".imaging-commit-context");
    await expect(identity).toContainText((await patient.innerText()).trim());
    await expect(identity).toContainText("Study 1 ·");
    await expect(identity).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("button", { name: "Save measurement" })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("button", { name: "Save measurement" })).toHaveAccessibleDescription(/MRN .*Study 1/);
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
  });

  test("deep links, channel details and an open assistant share the desktop", async ({ page }) => {
    await page.goto("/genomics?tab=clinvar");
    const tabs = page.getByRole("tablist");
    const reference = tabs.getByRole("tab", { name: "ClinVar reference" });
    await expect(reference).toHaveAttribute("aria-selected", "true");
    const ask = page.locator(".topbar").getByRole("button", { name: "Ask Abby" });
    await ask.click();
    const assistant = page.getByRole("dialog", { name: "Abby AI" });
    await expect(assistant.getByRole("textbox")).toBeFocused();
    await expect(reference).toBeInViewport({ ratio: 0.99 });
    await checkDesktopFrame(page);
    await assistant.getByRole("button", { name: "Conversation history" }).click();
    await expect(assistant.getByRole("button", { name: "Back to chat" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(assistant.getByRole("textbox")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(ask).toBeFocused();
    await reference.focus();
    await page.keyboard.press("Home");
    await expect(tabs.getByRole("tab", { name: "Variants" })).toBeFocused();
    await page.keyboard.press("End");
    await expect(reference).toBeFocused();
    await page.goto("/commons/general");
    await expect(page.getByRole("button", { name: "Hide channel details" })).toBeVisible();
    await ask.click();
    await expect(assistant).toBeVisible();
    const show = page.getByRole("button", { name: "Show channel details" });
    await show.click();
    const drawer = page.getByRole("dialog", { name: "Channel details" });
    await expect(drawer.getByRole("tab", { name: "Settings" })).toBeVisible();
    await checkAccessibility(page);
    await page.keyboard.press("Escape");
    await expect(show).toBeFocused();
    await expect(assistant).toBeVisible();
    await checkDesktopFrame(page);
  });

  test("desktop zoom, forced colors and reduced motion keep navigation and the active record legible", async ({ page }) => {
    // CSS viewport of a 1920 × 1080 workstation at 200% zoom.
    await page.setViewportSize({ width: 960, height: 540 });
    await page.emulateMedia({ forcedColors: "active", colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/profiles/1?view=genomics");
    await expect(page.locator(".patient-mrn").first()).toBeVisible();
    await expect(page.locator(".beta-tag")).toBeInViewport({ ratio: 1 });
    const active = page.getByRole("navigation", { name: "Record views" }).locator('[aria-current="page"]');
    await expect(active).toHaveText(/Genomics/);
    await expect(active).toHaveCSS("outline-style", "solid");
    const seconds = await active.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration));
    expect(seconds).toBeLessThan(0.001);
    await checkDesktopFrame(page);
    await checkAccessibility(page);
    await page.emulateMedia({ forcedColors: "active", colorScheme: "light", reducedMotion: "reduce" });
    await expect(active).toHaveCSS("outline-style", "solid");
    await checkAccessibility(page);
    await page.goto("/admin/system-health");
    const link = page.getByRole("navigation", { name: "Main navigation" }).locator('[aria-current="page"]');
    await expect(link).toBeInViewport({ ratio: 1 });
    await checkDesktopFrame(page);
  });
});
