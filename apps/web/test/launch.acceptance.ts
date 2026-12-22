import { expect, test, type Page } from "@playwright/test";
import { start, visit } from "./match-helpers";

async function expectLaunchOnViewer(page: Page) {
  await start(page);
  const { distances, offset } = await page.locator("[data-pulse]").evaluate(async (pulse) => {
    const samples: number[] = [];
    const figure = pulse.closest("figure")!;
    const surface = figure.querySelector('[role="application"]')!;
    let offset = 0;
    while (pulse.getAnimations().length) {
      await new Promise(requestAnimationFrame);
      const map = surface.querySelector("canvas")?.getBoundingClientRect();
      const bounds = surface.getBoundingClientRect();
      if (map) offset = Math.max(offset, Math.abs(map.left - bounds.left), Math.abs(map.top - bounds.top),
        Math.abs(map.right - bounds.right), Math.abs(map.bottom - bounds.bottom));
      const box = pulse.getBoundingClientRect();
      // Sample the expanding dot after its flight and before it fades out.
      if (box.width < 18 || box.width > 78 || Math.abs(box.height - box.width) > 1) continue;
      const style = getComputedStyle(pulse);
      if (style.visibility === "hidden" || !Number(style.opacity)) continue;
      const point = figure.querySelector('[aria-label^="You ·"], [aria-label^="Você ·"]')?.getBoundingClientRect();
      samples.push(point ? Math.hypot(
        box.left + box.width / 2 - point.left - point.width / 2,
        box.top + box.height / 2 - point.top - point.height / 2,
      ) : Infinity);
    }
    return { distances: samples, offset };
  });
  expect(offset).toBeLessThan(1);
  expect(distances.length).toBeGreaterThan(0);
  expect(Math.max(...distances)).toBeLessThan(1);
}

for (const renderer of ["globe", "map"]) {
  test(`the launch pulse blooms on the moving viewer marker on the ${renderer}`, async ({ page, baseURL, isMobile }) => {
    await page.emulateMedia({ colorScheme: isMobile ? "dark" : "light" });
    await visit(page, baseURL!, "manaus", "CL", isMobile ? "pt-br" : "en");
    const surface = page.getByRole("application");
    if (renderer === "map") {
      await surface.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
        canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
      });
      await expect(surface).toHaveAccessibleName(/2D/);
    }
    await expect(surface.getByRole("img", { name: /^(You|Você) · Manaus/ })).toBeVisible();
    await expectLaunchOnViewer(page);
  });
}

test("a far-side viewer comes into view for the burst before tracking returns to the target", async ({ page, baseURL }) => {
  await visit(page, baseURL!, "salvador", "JP", "en", "video");
  const viewer = page.getByRole("img", { name: /^You ·/ });
  await expect(viewer).toHaveCount(0);
  await expectLaunchOnViewer(page);
  await expect(viewer).toHaveCount(0);
});
