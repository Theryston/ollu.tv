import { expect, test } from "@playwright/test";

for (const [path, locale, welcome] of [
  ["/en", "en", "Welcome to Ollu.tv."],
  ["/pt-br", "pt-BR", "Bem-vindo ao Ollu.tv."],
] as const) {
  test(`${path} displays the welcome message in ${locale}`, async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.getByRole("main")).toHaveText(welcome);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
