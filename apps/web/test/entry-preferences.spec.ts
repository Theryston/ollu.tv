import { expect, test } from "@playwright/test";

test("the root redirects to the preferred supported language", async ({ request }) => {
  const response = await request.get("/", {
    headers: { "accept-language": "fr-FR, en;q=0.4, pt-BR;q=0.8" },
  });

  expect(response.ok()).toBe(true);
  expect(new URL(response.url()).pathname).toBe("/pt-br");
  const html = await response.text();
  expect(html).toContain('<html lang="pt-BR"');
  expect(html).toContain("<h1>Bem-vindo ao Ollu.tv.</h1>");
});

test("a language prefix takes precedence over a previously selected locale", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ollu.interface-language", "pt-BR"));
  await page.goto("/pt-br");
  await page.goto("/en");

  expect(new URL(page.url()).pathname).toBe("/en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading")).toHaveText("Welcome to Ollu.tv.");
});

test("the root remembers the last selected language", async ({ page }) => {
  await page.goto("/pt-br");
  await page.goto("/");

  expect(new URL(page.url()).pathname).toBe("/pt-br");
});
