import { expect, test } from "@playwright/test";
import { checkPositioning } from "./self-view-helpers";

test("the self view follows a drag, snaps inside the video and keeps its corner as chat resizes", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await page.goto("/en/preview/video");
  if (process.env.PLAYWRIGHT_BASE_URL) {
    const missing = response?.status() === 404 || await page.getByRole("heading", { name: "404" }).isVisible();
    test.skip(missing, "Demos are development-only.");
  }
  const tile = page.getByRole("button").filter({ has: page.getByAltText("Sample self view") });
  await expect(page.getByRole("heading", { name: "Match found", exact: true })).toBeFocused();
  await checkPositioning(page, tile, isMobile, "Lisboa, Portugal");
});
