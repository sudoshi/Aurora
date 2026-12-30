import { expect, test, type Locator } from "@playwright/test";
import { checkDesktopFrame } from "./interfaceChecks";

// Checking the page viewport alone misses fields obscured by the dialog footer.
async function expectEditorInView(editor: Locator) {
  await expect(editor).toBeFocused();
  await expect.poll(() => editor.evaluate((field) => {
    const body = field.closest(".modal-body")!.getBoundingClientRect();
    const label = (field as HTMLTextAreaElement).labels[0].getBoundingClientRect();
    const box = field.getBoundingClientRect();
    return label.top >= body.top && box.bottom + 2 <= body.bottom &&
      field.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }), { message: "The label and editor must fit between the dialog header and actions" }).toBe(true);
}

test.describe("Keyboard editing at 200% desktop zoom", () => {
  test.skip(process.env.AURORA_SYNTHETIC_BETA !== "true", "Requires the isolated synthetic fixture");
  // Effective CSS sizes of 1280 × 800 and 1920 × 1080 workstations.
  for (const [width, height, theme] of [[640, 400, "night"], [960, 540, "day"]] as const) {
    test(`dialog editors, context and focus return at ${width} × ${height}`, async ({ page, baseURL }) => {
      test.setTimeout(60_000);
      expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ forcedColors: "active", colorScheme: theme === "day" ? "light" : "dark", reducedMotion: "reduce" });
      await page.addInitScript(value => localStorage.setItem("aurora-theme", value), theme);
      let writes = 0;
      page.on("request", request => {
        if (["PUT", "POST"].includes(request.method()) && /\/(assess|import-phenopacket)$/.test(request.url())) writes++;
      });

      await page.goto("/odysseys/1");
      const open = page.getByRole("button", { name: "Import Phenopacket" });
      await open.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Import Phenopacket" });
      const editor = dialog.getByLabel("Phenopacket JSON");
      await dialog.getByLabel("Choose a file").focus();
      await page.keyboard.press("Tab");
      await expectEditorInView(editor);
      await editor.fill(Array(30).fill("Synthetic text for scrolling").join("\n"));
      await page.keyboard.press("Control+End");
      await expectEditorInView(editor);
      await expect(dialog.locator(".dialog-patient")).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Tab");
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expectEditorInView(editor);
      await checkDesktopFrame(page);
      await page.keyboard.press("Escape");
      await expect(open).toBeFocused();

      await page.goto("/profiles/1?view=similar");
      const assess = page.getByRole("button", { name: /^(Assess outcome|Revise)$/ });
      await assess.focus();
      await page.keyboard.press("Enter");
      const assessment = page.getByRole("dialog", { name: "Assess the outcome" });
      const factors = assessment.getByLabel("What shaped the outcome");
      await factors.focus();
      await expectEditorInView(factors);
      await page.keyboard.press("Tab");
      await expectEditorInView(assessment.getByLabel("In hindsight (optional)"));
      await expect(assessment.locator(".dialog-patient")).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Shift+Tab");
      await expectEditorInView(factors);
      await checkDesktopFrame(page);
      await page.keyboard.press("Escape");
      await expect(assess).toBeFocused();
      expect(writes).toBe(0);
    });
  }
});
