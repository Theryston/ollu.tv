import { expect } from "@playwright/test";
import { chooseCountry, countrySelector, test } from "./country-selector";

test("the root redirects to the preferred supported language", async ({ request }) => {
  const response = await request.get("/", {
    headers: { "accept-language": "fr-FR, en;q=0.4, pt-BR;q=0.8" },
  });

  expect(response.ok()).toBe(true);
  expect(new URL(response.url()).pathname).toBe("/pt-br");
  const html = await response.text();
  expect(html).toContain('<html lang="pt-BR"');
  expect(html).toContain("Uma sala.");
});

test("a language prefix takes precedence over a previously selected locale", async ({ page }) => {
  await page.goto("/pt-br");
  await page.goto("/en");

  expect(new URL(page.url()).pathname).toBe("/en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("One room.");
});

test("changing Interface Language preserves the Country Room and Mode across visits", async ({
  page,
}) => {
  await page.goto("/en");
  await chooseCountry(page, "United States");
  await page.getByRole("radio", { name: "Voice" }).click();
  await page.getByRole("combobox", { name: "Interface language" }).click();
  await page.getByRole("option", { name: "Português" }).click();

  await expect(page).toHaveURL(/\/pt-br$/);
  await expect(countrySelector(page)).toContainText("Estados Unidos");
  await expect(page.getByRole("radio", { name: "Voz" })).toBeChecked();

  await page.goto("/");
  await expect(page).toHaveURL(/\/pt-br$/);
  await expect(countrySelector(page)).toContainText("Estados Unidos");
  await expect(page.getByRole("radio", { name: "Voz" })).toBeChecked();
});
