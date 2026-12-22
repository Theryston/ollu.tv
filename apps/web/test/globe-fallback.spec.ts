import { expect, test } from "@playwright/test";
import { exploreMap } from "./explore-map";

test.use({ launchOptions: { args: ["--disable-webgl"] } });

test("a 2D map, entry and safety remain available when 3D cannot start", async ({ page }) => {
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
  await page.getByRole("radio", { name: "United States" }).click();
  await expect(map).toHaveAccessibleDescription(/34°N 84°W.*150%/);
  await expect(page.getByRole("radio", { name: "Voice" })).toBeChecked();
});

test("the wheel zooms and dragging explores without changing the form or blocking touch scrolling", async ({
  page, isMobile,
}) => {
  await exploreMap(page, isMobile, "Explore the 2D map");
});
