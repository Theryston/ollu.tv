import { expect, test } from "@playwright/test";
import { chooseCountry, countrySelector } from "./country-selector";

test("two Guests on localhost see each other in Brazil Video with a 127.0.0.1 API", async ({
  page, browser, baseURL,
}) => {
  const home = new URL("/pt-br", baseURL);
  home.hostname = "localhost";
  const peer = await browser.newPage();
  try {
    for (const [visitor, origin] of [[page, "rio"], [peer, "recife"]] as const) {
      await visitor.context().addCookies([{ name: "ollu.origin", value: origin, url: home.origin }]);
      await visitor.goto(home.href);
      await chooseCountry(visitor, "Brasil");
      await visitor.getByRole("radio", { name: "Vídeo" }).click();
    }
    // Other tests may be in this room. Check the other Guest's city on each globe.
    for (const [visitor, city] of [[page, "Recife"], [peer, "Rio de Janeiro"]] as const) {
      const status = visitor.getByRole("status", { name: "Online agora" });
      await expect(status).toHaveText(/^\d+ online$/, { timeout: 10_000 });
      const globe = visitor.getByRole("application");
      await globe.scrollIntoViewIfNeeded();
      await expect(globe.getByRole("img", { name: `${city}, Brasil ·` })).toBeVisible({ timeout: 15_000 });
    }
  } finally {
    await peer.close();
  }
});

test("a rejected Guest session leaves the form usable without promising a reconnect", async ({
  context, page, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.guest", value: "invalid", url: baseURL! }]);
  await page.goto("/en");
  await expect(page.getByRole("status", { name: "Online now" })).toHaveText("Live count unavailable");
  await expect(countrySelector(page)).toBeDisabled();
  await page.getByRole("radio", { name: "Voice" }).click();
  await expect(page.getByRole("radio", { name: "Voice" })).toBeChecked();
  await page.getByRole("button", { name: "Start chatting" }).click();
  await expect(page.getByRole("dialog", { name: "Before you join" })).toBeVisible();
});

test("a forbidden reconnect clears the last count and the Guest's city marker", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
  await page.goto("/en");
  const status = page.getByRole("status", { name: "Online now" });
  const marker = page.getByRole("img", { name: "You · Salvador, Brazil" });
  await expect(marker).toBeVisible({ timeout: 15_000 });
  await expect(countrySelector(page)).toBeEnabled();
  await context.setOffline(true);
  await expect(status).toContainText("Reconnecting");
  await expect(marker).toBeVisible();
  await context.addCookies([{ name: "ollu.guest", value: "invalid", url: baseURL! }]);
  await context.setOffline(false);
  await expect(status).toHaveText("Live count unavailable", { timeout: 10_000 });
  await expect(countrySelector(page)).toBeDisabled();
  await expect(page.getByRole("application").getByRole("img")).toHaveCount(0);
  await expect(marker).toHaveCount(0);
  await page.getByRole("radio", { name: "Video" }).click();
  await expect(page.getByRole("radio", { name: "Video" })).toBeChecked();
});

test("a selection recovers from malformed or missing acknowledgements and a malformed view", async ({ page }) => {
  test.setTimeout(45_000);
  const faults = ["bad ack", "lost ack", "bad view"];
  let active = false;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (route) => {
    const server = route.connectToServer();
    const fault = faults[0];
    server.onMessage((frame) => {
      // Forward the live protocol, damaging just one server reply per connection.
      if (typeof frame === "string" && active && fault && fault === faults[0]) {
        if (fault === "bad view" && frame.startsWith('42["presence:view",')) {
          faults.shift();
          return route.send('42["presence:view",{"online":0}]');
        }
        if (fault !== "bad view" && /^43\d+\[/.test(frame)) {
          faults.shift();
          if (fault === "bad ack") route.send(frame.replace(/\[.*$/, "[null]"));
          return;
        }
      }
      route.send(frame);
    });
  });
  const status = page.getByRole("status", { name: "Online now" });
  await page.goto("/en");
  await expect(status).toHaveText(/^\d+ online/, { timeout: 10_000 });
  active = true;
  await page.getByRole("radio", { name: "Voice" }).click();
  await expect(status).toHaveText(/^\d+ online/, { timeout: 20_000 });
  expect(faults).toEqual([]);
  await expect(page.locator("figcaption")).toContainText("BR · Voice");
});
