import { expect, test } from "@playwright/test";

const suggestion = "http://127.0.0.1:3411/country-room/suggestion";

for (const [country, room] of [
  ["US", "US"],
  ["XX", "BR"],
] as const) {
  test(`the browser can read the ${room} suggestion from the running API`, async ({ page }) => {
    await page.route(suggestion, (route) =>
      route.continue({
        headers: { ...route.request().headers(), "cf-ipcountry": country },
      }),
    );
    await page.goto("/");

    const result = await page.evaluate(async (url) => {
      const response = await fetch(url);
      return {
        status: response.status,
        body: await response.json(),
        cacheControl: response.headers.get("cache-control"),
      };
    }, suggestion);

    expect(result).toEqual({
      status: 200,
      body: { countryRoom: room },
      cacheControl: "private, no-store",
    });
  });
}
