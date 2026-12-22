import { expect, test } from "@playwright/test";

test("the home page uses both Signal palettes and follows live system changes", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");

  const body = page.locator("body");
  await expect(body).toHaveCSS("color-scheme", "dark");
  await expect(body).toHaveCSS("background-color", "rgb(12, 13, 16)");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(body).toHaveCSS("color-scheme", "light");
  await expect(body).toHaveCSS("background-color", "rgb(247, 248, 245)");
});

test("the theme menu saves a manual override and can return to the system theme", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/pt-br");
  const theme = page.getByRole("button", { name: "Tema" });
  await theme.click();
  await page.getByRole("menuitemradio", { name: "Claro" }).click();
  await expect(page.locator("body")).toHaveCSS("color-scheme", "light");

  await page.reload();
  await expect(page.locator("body")).toHaveCSS("color-scheme", "light");
  await theme.click();
  await page.getByRole("menuitemradio", { name: "Sistema" }).click();
  await expect(page.locator("body")).toHaveCSS("color-scheme", "dark");
});
