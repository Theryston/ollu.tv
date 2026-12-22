import { expect, test } from "@playwright/test";

test("the entry screen follows live system theme changes by default", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");

  const body = page.locator("body");
  await expect(body).toHaveCSS("color-scheme", "dark");
  const darkBackground = await body.evaluate((element) => getComputedStyle(element).backgroundColor);

  await page.emulateMedia({ colorScheme: "light" });
  await expect(body).toHaveCSS("color-scheme", "light");
  await expect(body).not.toHaveCSS("background-color", darkBackground);
});

test("a visitor can override and restore the system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");

  const body = page.locator("body");
  const theme = page.getByRole("combobox", { name: "Theme", exact: true });
  await expect(theme).toHaveValue("system");

  await theme.selectOption({ label: "Light" });
  await expect(body).toHaveCSS("color-scheme", "light");

  await page.reload();
  await expect(theme).toHaveValue("light");
  await expect(body).toHaveCSS("color-scheme", "light");

  await page.emulateMedia({ colorScheme: "light" });
  await theme.selectOption({ label: "Dark" });
  await expect(body).toHaveCSS("color-scheme", "dark");

  await theme.selectOption({ label: "System" });
  await expect(body).toHaveCSS("color-scheme", "light");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(body).toHaveCSS("color-scheme", "dark");
});
