import { expect, test } from "@playwright/test";
import { exploreMap } from "./explore-map";

test("switching Country Rooms moves the Earth to the new room", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/en");
  await page.getByRole("radio", { name: "Brazil" }).click();
  const globe = page.getByRole("application", { name: "Explore the globe" });
  await expect(globe).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);
  // Compare the geographic surface only. The labels around it also change with the room.
  async function centerImage() {
    await globe.scrollIntoViewIfNeeded();
    const clip = await globe.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const x = bounds.left + bounds.width / 2 - 72;
      const y = bounds.top + bounds.height / 2 - 72;
      return { x, y, width: 144, height: 144 };
    });
    return page.screenshot({ clip });
  }
  const brazil = await centerImage();

  await page.getByRole("radio", { name: "United States" }).click();
  await expect(globe).toHaveAccessibleDescription(/34°N 84°W.*150%/);
  await expect.poll(centerImage).not.toEqual(brazil);
});

test("keyboard exploration and zoom survive Mode changes until reset", async ({ page }) => {
  await page.goto("/pt-br");
  await page.getByRole("radio", { name: "Brasil" }).click();
  const globe = page.getByRole("application", { name: "Explorar o globo" });
  await globe.press("ArrowRight");
  await globe.press("ArrowUp");
  await page.getByRole("button", { name: "Aproximar" }).press("Enter");
  await expect(globe).toHaveAccessibleDescription(/6°N 43°O.*175%/);

  await page.getByRole("radio", { name: "Vídeo" }).click();
  await expect(globe).toHaveAccessibleDescription(/6°N 43°O.*175%/);
  await page.getByRole("button", { name: "Centralizar no Brasil" }).press("Enter");
  await expect(globe).toHaveAccessibleDescription(/4°S 53°O.*150%/);
  await expect(page.getByRole("radio", { name: "Brasil" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Vídeo" })).toBeChecked();
});

test("the wheel zooms and dragging explores without changing the form or blocking touch scrolling", async ({
  page, isMobile,
}) => {
  await exploreMap(page, isMobile, "Explore the globe");
});
