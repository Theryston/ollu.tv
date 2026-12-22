import { expect, type Page } from "@playwright/test";
import { chooseCountry, test } from "./country-selector";

test("globe arcs require both guests to target each other's country", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(60_000);
  const newYork = await browser.newPage();
  const rio = await browser.newPage();
  async function visit(client: Page, city: string, target: "BR" | "US") {
    await client.context().addCookies([{ name: "ollu.origin", value: city, url: baseURL! }]);
    await client.addInitScript((country) => {
      localStorage.setItem("ollu.country-room", country);
      localStorage.setItem("ollu.mode", "video");
    }, target);
    await client.goto("/en");
    const globe = client.getByRole("application");
    await expect(globe.getByRole("img", { name: /^You ·/ })).toBeVisible({ timeout: 15_000 });
    return globe;
  }

  try {
    const [recifeGlobe, newYorkGlobe] = await Promise.all([
      visit(page, "recife", "US"),
      visit(newYork, "new-york", "BR"),
    ]);
    const recifeArc = recifeGlobe.getByRole("img", { name: /Illustrative arc/ });
    const newYorkArc = newYorkGlobe.getByRole("img", { name: /Illustrative arc/ });
    await expect(recifeArc).toHaveAccessibleName("Illustrative arc · United States");
    await expect(recifeGlobe.getByText("New York · 1", { exact: true })).toBeVisible();
    await expect(newYorkArc).toHaveAccessibleName("Illustrative arc · Brazil");
    await expect(newYorkGlobe.getByText("Recife · 1", { exact: true })).toBeVisible();

    await chooseCountry(page, "Brazil");
    await expect(newYorkGlobe.getByText("BR · 0", { exact: true })).toBeVisible();
    await expect(newYorkArc).toHaveCount(0);
    await expect(recifeArc).toHaveCount(0);

    const rioGlobe = await visit(rio, "rio", "BR");
    await expect(recifeArc).toHaveAccessibleName("Illustrative arc · Brazil");
    await expect(recifeGlobe.getByText("Rio de Janeiro · 1", { exact: true })).toBeVisible();
    await expect(rioGlobe.getByText("Recife · 1", { exact: true })).toBeVisible();
    await expect(newYorkGlobe.getByText("BR · 0", { exact: true })).toBeVisible();
    await expect(newYorkArc).toHaveCount(0);

    // Keep these Guests out of the next Video test during their reconnect grace period.
    await Promise.all([page, newYork, rio].map(async (client) => {
      await client.getByRole("radio", { name: "Text" }).click();
      await expect(client.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/);
    }));
  } finally {
    await Promise.all([newYork.close(), rio.close()]);
  }
});
