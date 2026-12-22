import { expect } from "@playwright/test";
import { chooseCountry, countrySelector, test } from "./country-selector";

const suggestion = "http://127.0.0.1:3411/country-room/suggestion";

for (const [country, room, name] of [
  ["US", "US", "United States"],
  ["PT", "PT", "Portugal"],
  ["XX", "BR", "Brazil"],
] as const) {
  test(`the form selects ${name} based on the running API's suggestion`, async ({ page }) => {
    await page.route(suggestion, (route) =>
      route.continue({
        headers: { ...route.request().headers(), "cf-ipcountry": country },
      }),
    );
    const request = page.waitForResponse(suggestion);
    await page.goto("/en");

    const response = await request;
    expect(response.status()).toBe(200);
    expect(await response.headerValue("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ countryRoom: room });
    await expect(countrySelector(page)).toContainText(name);
    await expect(countrySelector(page)).toContainText(room);
  });
}

test("a failed suggestion leaves Brazil editable and a saved choice takes precedence", async ({
  page,
}) => {
  await page.route(suggestion, (route) =>
    route.fulfill({
      status: 503,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const request = page.waitForResponse(suggestion);
  await page.goto("/en");
  expect((await request).status()).toBe(503);
  await expect(countrySelector(page)).toContainText("Brazil");
  await chooseCountry(page, "United States");

  await page.unroute(suggestion);
  await page.reload();
  await expect(countrySelector(page)).toContainText("United States");
});

test("confirming the default room takes precedence over a late suggestion", async ({ page }) => {
  const response = Promise.withResolvers<void>();
  await page.route(suggestion, async (route) => {
    await response.promise;
    await route.fulfill({
      json: { countryRoom: "US" },
      headers: { "access-control-allow-origin": "*" },
    });
  });

  const request = page.waitForRequest(suggestion);
  await page.goto("/en");
  await request;
  await chooseCountry(page, "Brazil");
  response.resolve();
  await expect(countrySelector(page)).toContainText("Brazil");
  await page.reload();
  await expect(countrySelector(page)).toContainText("Brazil");
  expect(await page.evaluate(() => localStorage.getItem("ollu.country-room"))).toBe("BR");
});

test("a Mode choice keeps a late room suggestion editable through reconnect", async ({ page, context }) => {
  const release = Promise.withResolvers<void>();
  await page.route(suggestion, async (route) => {
    const response = await route.fetch({
      headers: { ...route.request().headers(), "cf-ipcountry": "US" },
    });
    await release.promise;
    await route.fulfill({ response });
  });
  const request = page.waitForRequest(suggestion);
  await page.goto("/en");
  await request;
  await page.getByRole("radio", { name: "Video" }).click();
  release.resolve();
  const status = page.getByRole("status", { name: "Online now" });
  await expect(status).toHaveText(/^\d+ online/);
  await expect(countrySelector(page)).toContainText("United States");
  await expect(page.getByRole("radio", { name: "Video" })).toBeChecked();
  await page.getByRole("radio", { name: "Voice" }).click();
  await expect(status).toHaveText(/^\d+ online/);
  await context.setOffline(true);
  await expect(status).toContainText("Reconnecting");
  await context.setOffline(false);
  await expect(status).toHaveText(/^\d+ online/, { timeout: 10_000 });
  await expect(countrySelector(page)).toContainText("United States");
  expect(await page.evaluate(() => [
    localStorage.getItem("ollu.country-room"), localStorage.getItem("ollu.mode"),
  ])).toEqual([null, "voice"]);
});
