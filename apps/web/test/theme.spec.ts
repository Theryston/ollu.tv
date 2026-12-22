import { expect, test } from "@playwright/test";

test("the home page uses both Signal palettes and follows live system changes", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");

  const body = page.locator("body");
  await expect(body).toHaveCSS("color-scheme", "dark");
  await expect(body).toHaveCSS("background-color", "rgb(12, 13, 16)");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(body).toHaveCSS("color-scheme", "light");
  await expect(body).toHaveCSS("background-color", "rgb(247, 248, 245)");
});

test("an existing theme preference overrides the system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("ollu.theme", "light"));
  await page.goto("/");

  await expect(page.locator("body")).toHaveCSS("color-scheme", "light");
});
