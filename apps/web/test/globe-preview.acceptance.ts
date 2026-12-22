import { expect, test } from "@playwright/test";
import { visit } from "./match-helpers";

test("a distant viewer remains tappable above the inline navigation", async ({ page, baseURL, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, baseURL!, "buenos-aires", "MX");
  const viewer = page.getByRole("img", { name: /^You · Buenos Aires/ });
  if (isMobile) await viewer.tap();
  else await viewer.hover();
  await expect(page.getByRole("tooltip")).toHaveText("You");
});

test("the globe fills the room preview behind the controls at default and maximum zoom", async ({
  page, baseURL, isMobile,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: isMobile ? "dark" : "light" });
  await visit(page, baseURL!, "salvador", "BR", isMobile ? "pt-br" : "en", isMobile ? "voice" : "text");
  const preview = page.getByRole("figure");
  const globe = preview.getByRole("application");
  if (isMobile) await preview.evaluate((panel) => panel.scrollIntoView({ block: "center" }));

  async function checkPreview(zoom: number) {
    await expect(globe).toHaveAccessibleDescription(new RegExp(zoom + "%"));
    await expect.poll(() => globe.locator("canvas").evaluate((canvas) => {
      const panel = canvas.closest("figure")!.getBoundingClientRect();
      const map = canvas.getBoundingClientRect();
      return Math.max(
        Math.abs(panel.left - map.left), Math.abs(panel.right - map.right),
        Math.abs(panel.top - map.top), Math.abs(panel.bottom - map.bottom),
      );
    })).toBeLessThanOrEqual(1); // Allow the panel divider.
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/preview-${info.project.name}-${zoom}.png` });
  }

  await checkPreview(150);
  const zoomIn = preview.getByRole("button", { name: /Zoom in|Aproximar/ });
  for (let i = 0; i < 6; i++) {
    if (isMobile) await zoomIn.tap();
    else await zoomIn.click();
  }
  await expect(zoomIn).toBeDisabled();
  await checkPreview(300);

  if (isMobile) {
    // Move Salvador just above the bottom row of controls.
    await globe.press("ArrowUp");
    await expect(globe).toHaveAccessibleDescription(/6°N.*300%/);
    const label = (await globe.getByText("Você · Salvador", { exact: true }).boundingBox())!;
    const controls = (await zoomIn.boundingBox())!;
    expect(label.y + label.height).toBeLessThanOrEqual(controls.y);
  }
});
