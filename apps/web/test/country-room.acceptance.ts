import { expect, test } from "@playwright/test";

const suggestion = "http://127.0.0.1:3411/country-room/suggestion";

for (const [country, code, room] of [
  ["US", "US", "United States"],
  ["XX", "BR", "Brazil"],
] as const) {
  test(`a first visit shows ${room} from the running API`, async ({ page }) => {
    await page.route(suggestion, (route) =>
      route.continue({
        headers: { ...route.request().headers(), "cf-ipcountry": country },
      }),
    );
    const [response] = await Promise.all([
      page.waitForResponse(suggestion),
      page.goto("/"),
    ]);

    expect(response.ok()).toBe(true);
    expect(await response.json()).toEqual({ countryRoom: code });
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    const rooms = page.getByRole("group", { name: "Country Room" });
    await expect(rooms.getByRole("radio", { name: room })).toBeChecked();
  });
}

test("the entry screen credits IPinfo Lite when its public attribution flag is enabled", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Country data by IPinfo" }))
    .toHaveAttribute("href", "https://ipinfo.io/");
});

test("the IPinfo credit follows the selected Interface Language", async ({ page }) => {
  await page.goto("/");
  const languages = page.getByRole("group", { name: "Interface Language" });
  await languages.getByRole("radio", { name: "Brazilian Portuguese" }).click();
  await expect(page.getByRole("link", { name: "Dados de localização fornecidos pela IPinfo" }))
    .toHaveAttribute("href", "https://ipinfo.io/");
});
