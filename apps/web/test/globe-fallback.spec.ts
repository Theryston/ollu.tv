import { expect } from "@playwright/test";
import { countrySelector, test } from "./country-selector";
import { exploreMap } from "./explore-map";

test.use({ launchOptions: { args: ["--disable-webgl"] } });

test("a 2D map, entry and safety remain available when 3D cannot start", async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /WebGL/i.test(message.text())) errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/en");
  await page.getByRole("button", { name: "Start chatting" }).click();
  await expect(page.getByRole("dialog").getByRole("checkbox", { name: /18/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Safety" }).click();
  await expect(page.getByRole("dialog", { name: "Conversation safety" })).toBeVisible();
  await page.keyboard.press("Escape");
  const map = page.getByRole("application", { name: "Explore the 2D map" });
  await expect(map).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  expect(errors).toEqual([]);
  await map.press("ArrowRight");
  await map.press("+");
  await expect(map).toHaveAccessibleDescription(/4°S 43°W.*175%/);
  await page.getByRole("radio", { name: "Voice" }).click();
  await expect(map).toHaveAccessibleDescription(/4°S 43°W.*175%/);
  await map.press("Home");
  await expect(map).toHaveAccessibleDescription(/4°S 53°W.*150%/);
  await expect(page.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/);
  const { width, height } = (await map.boundingBox())!;
  // Texas in the default Brazil view.
  const side = Math.min(width, height);
  const position = { x: width / 2 - side * 0.389, y: height / 2 - side * 0.363 };
  if (isMobile) await map.tap({ position });
  else await map.click({ position });
  await expect(countrySelector(page)).toContainText("United States");
  await expect(map).toHaveAccessibleDescription(/34°N 84°W.*150%/);
  await expect(page.getByRole("radio", { name: "Voice" })).toBeChecked();
});

test("dragging rotates the 2D map and a pinch or wheel zooms without changing the form", async ({
  page, isMobile,
}) => {
  await exploreMap(page, isMobile, "Explore the 2D map");
});
